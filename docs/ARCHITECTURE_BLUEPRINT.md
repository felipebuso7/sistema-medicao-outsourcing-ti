# SERVICIA — Blueprint de Arquitetura e Plano de Entrega

Status: proposta para aprovação antes da Sprint 0  
Escopo: arquitetura, modelo lógico, segurança, integrações, riscos, plano e critérios de aceite  
Fora de escopo nesta etapa: implementação, migrations executáveis, conexão com Supabase, envio de e-mail e publicação

## 1. Resumo executivo

O SERVICIA será um monólito modular em Next.js, implantado na Vercel, com PostgreSQL, Auth e Storage do Supabase. O sistema separa rigorosamente três domínios:

1. **Inventário operacional:** espelho rastreável do sistema externo, mutável e sincronizado por upsert.
2. **Configuração comercial:** empresas, unidades, contatos, tipos, preços versionados e ajustes.
3. **Faturamento:** snapshots financeiros imutáveis por competência, usados para PDF, envio e consolidado fiscal.

A regra estrutural central é: depois de gerada definitivamente, uma cobrança nunca depende do estado atual do inventário ou da precificação. Correções posteriores geram nova versão ou cancelamento auditado; não reescrevem silenciosamente a história.

## 2. Fatos confirmados, decisões propostas e pendências

### Fatos confirmados

- Stack obrigatória: Next.js App Router, TypeScript strict, Tailwind, shadcn/ui, Supabase/PostgreSQL/Auth/Storage, Vercel e GitHub.
- Moeda BRL, interface pt-BR, timezone de negócio `America/Sao_Paulo` e datas exibidas em `DD/MM/YYYY`.
- `expiration_date` da API deve ser preservado e interpretado internamente como `delivered_at`.
- Cobranças precisam de snapshot, memória de cálculo, auditoria, idempotência e proteção de concorrência no banco.
- O script legado recebido limpa a planilha antes da carga e contém uma credencial na URL.

### Decisões arquiteturais propostas

- Monólito modular, sem microserviços na primeira versão. Isso mantém transações e rastreabilidade simples sem impedir extração futura de workers.
- Supabase JS para autenticação e consultas sob RLS; funções PostgreSQL `security definer` mínimas e rigorosamente validadas para operações transacionais complexas.
- Dinheiro em `numeric(18,6)` durante cálculo e `numeric(14,2)` nos valores finais persistidos. Arredondamento comercial `ROUND_HALF_UP` apenas no limite definido pela regra.
- Datas de competência e entrega como `date`; instantes operacionais como `timestamptz` em UTC, convertidos para São Paulo na apresentação.
- Cobrança definitiva criada por função transacional no banco, com constraint exclusiva parcial para a versão ativa.
- Jobs longos serão iniciados pelo backend e acompanhados por registro de execução. Na Sprint 0 não será introduzida fila externa; essa necessidade será reavaliada com volume e limites reais da Vercel.

### Pendências que exigem validação antes de produção

- Contrato e amostra anonimizada da API Milldesk, incluindo identificador estável, paginação, limites, autenticação e semântica de `enabled`.
- Regra de desligamento/devolução do ativo. A especificação só define início da cobrança; sem uma data final confiável não é possível calcular proporcionalidade de saída.
- Política de arredondamento: por item ou apenas no total da cobrança. A proposta é arredondar cada item final para centavos e somar os itens, evitando divergência entre PDF e razão.
- Regra de feriados para “3 dias úteis”. A proposta inicial considera segunda a sexta; feriados exigem calendário configurável.
- Provedor de e-mail definitivo, limites, domínio remetente e requisitos de OAuth/conta de serviço.
- Modelo visual oficial do PDF, logo e dados legais do emitente.

## A. Arquitetura do sistema

### Estilo

Monólito modular com camadas e fronteiras explícitas:

- **UI:** Server Components para leitura; Client Components apenas onde houver interação.
- **Application:** casos de uso, autorização, idempotência e orquestração.
- **Domain:** BillingEngine, regras de datas, dinheiro, estados e invariantes, sem dependência de React/Supabase.
- **Infrastructure:** repositórios Supabase, MilldeskInventoryProvider, EmailProvider, PDF renderer e Storage.
- **Database:** constraints, RLS, funções transacionais, triggers restritas e trilha de auditoria.

Estrutura-alvo:

```text
app/
components/
features/
  inventory/
  commercial/
  pricing/
  adjustments/
  billing/
  fiscal/
  audit/
lib/
services/
repositories/
types/
validations/
database/
  functions/
  policies/
supabase/
  migrations/
  seed.sql
tests/
  unit/
  integration/
  e2e/
```

Dependências apontam para dentro: UI → casos de uso → domínio. Infraestrutura implementa portas definidas pela aplicação/domínio.

## B. Diagrama de componentes

```mermaid
flowchart LR
    user["Usuário corporativo"] --> web["Next.js App Router"]
    web --> auth["Supabase Auth"]
    web --> actions["Server Actions e Route Handlers"]
    actions --> application["Casos de uso"]
    application --> billingEngine["BillingEngine"]
    application --> repositories["Repositórios"]
    repositories --> postgres[("PostgreSQL com RLS")]
    application --> inventoryPort["InventoryProvider"]
    inventoryPort --> milldesk["API Milldesk"]
    application --> pdfService["PDF Service"]
    pdfService --> storage["Supabase Storage"]
    application --> emailPort["EmailProvider"]
    emailPort --> emailProvider["Provedor de e-mail"]
    application --> audit["Audit Service"]
    audit --> postgres
    application --> observability["Logs estruturados e Sentry futuro"]
```

## C. ERD completo

O ERD abaixo apresenta as entidades e cardinalidades principais. Colunas detalhadas aparecem no schema lógico.

```mermaid
erDiagram
    PROFILES ||--o{ AUDIT_LOGS : performs
    PROFILES ||--o{ INVENTORY_IMPORTS : starts
    INVENTORY_IMPORTS ||--o{ INVENTORY_IMPORT_ERRORS : records
    INVENTORY_IMPORTS ||--o{ ASSET_SYNC_EVENTS : produces
    ASSET_TYPES ||--o{ ASSETS : classifies
    COMPANIES ||--o{ BILLING_UNITS : owns
    COMPANIES ||--o{ ASSETS : maps
    BILLING_UNITS ||--o{ ASSETS : allocates
    ASSETS ||--o{ ASSET_SYNC_EVENTS : tracks
    ASSETS ||--o{ ASSET_ALLOCATION_HISTORY : histories
    ASSET_TYPES ||--o{ PRICING_RULES : prices
    BILLING_UNITS ||--o{ BILLING_CONTACTS : contacts
    BILLING_PERIODS ||--o{ BILLING_ADJUSTMENTS : scopes
    ASSETS o|--o{ BILLING_ADJUSTMENTS : adjusts
    BILLING_UNITS o|--o{ BILLING_ADJUSTMENTS : scopes
    BILLING_PERIODS ||--o{ BILLINGS : contains
    COMPANIES ||--o{ BILLINGS : billed
    BILLING_UNITS ||--o{ BILLINGS : billed
    BILLINGS ||--o{ BILLING_ITEMS : snapshots
    ASSETS o|--o{ BILLING_ITEMS : originates
    BILLING_ITEMS ||--o{ BILLING_ITEM_ADJUSTMENTS : applies
    BILLING_ADJUSTMENTS ||--o{ BILLING_ITEM_ADJUSTMENTS : consumed
    BILLINGS ||--o{ BILLING_RECIPIENTS : snapshots
    BILLINGS ||--o{ BILLING_DOCUMENTS : owns
    BILLINGS ||--o{ EMAIL_LOGS : sends
    BILLINGS ||--o{ BILLING_STATUS_EVENTS : transitions
    BILLING_PERIODS ||--o{ FISCAL_BATCHES : consolidates
    FISCAL_BATCHES ||--o{ FISCAL_BATCH_ITEMS : includes
    BILLINGS ||--o{ FISCAL_BATCH_ITEMS : included
    FISCAL_BATCHES ||--o{ FISCAL_DOCUMENTS : owns
    FISCAL_BATCHES ||--o{ FISCAL_EMAIL_LOGS : sends
    IDEMPOTENCY_KEYS }o--|| PROFILES : requested_by
```

## D. Schema lógico

Convenções globais: PK `uuid`; `created_at`/`updated_at` como `timestamptz`; nomes em `snake_case`; FKs com comportamento de exclusão explícito; sem exclusão física para entidades que participam do histórico financeiro.

### Identidade e autorização

- `profiles`: `id` FK `auth.users`, `full_name`, `active`, timestamps.
- `user_roles`: `user_id`, `role` (`ADMIN`, `TI_BILLING`, `TI_VIEWER`, `FISCAL`, `AUDITOR`), PK composta.
- `audit_logs`: `id`, `user_id`, `action`, `entity_type`, `entity_id`, `before_data`, `after_data`, `metadata`, `ip_address`, `created_at`. Somente append por backend autorizado; sem update/delete para usuários comuns.

### Inventário

- `inventory_imports`: `id`, `idempotency_key`, `status`, `started_at`, `finished_at`, `requested_by`, contadores, `duration_ms`, `source_fingerprint`, `error_summary`.
- `inventory_import_errors`: `id`, `inventory_import_id`, `external_key`, `row_index`, `error_code`, `message`, `payload_redacted`, `created_at`.
- `asset_types`: `id`, `source_name`, `normalized_source_name`, `display_name`, `active`, timestamps; unique em nome normalizado.
- `assets`: `id`, `external_asset_id`, `external_key_strategy`, `enabled`, `hostname`, `description`, `purchase_cost`, `purchased_at`, `manufacturer`, `model`, `employee_name`, `invoice`, `patrimony`, `guarantee`, `source_expiration_date`, `delivered_at`, `serial`, `source_company_name`, `source_department_name`, `supplier`, `asset_type_id`, `company_id`, `billing_unit_id`, `source_payload`, `first_seen_at`, `last_seen_at`, `last_import_id`, timestamps.
- `asset_sync_events`: `id`, `asset_id`, `inventory_import_id`, `change_type`, `changed_fields`, `before_data`, `after_data`, `created_at`.
- `asset_allocation_history`: `id`, `asset_id`, `company_id`, `billing_unit_id`, `employee_name`, `valid_from`, `valid_to`, `source`, `created_at`; intervalos não sobrepostos por ativo.

`source_payload` é evidência complementar e deve ser redigido para remover segredos. Campos consultados e relacionais permanecem tipados.

### Configuração comercial

- `companies`: campos solicitados, documento normalizado e unique quando informado.
- `billing_units`: campos solicitados, mais `cost_center`; unique `(company_id, code)` quando houver código.
- `billing_contacts`: campos solicitados; e-mail normalizado; check de tipo e flags.
- `inventory_mapping_rules`: `id`, `field` (`COMPANY`, `BILLING_UNIT`), `source_value_normalized`, `company_id`, `billing_unit_id`, `active`, `priority`, timestamps. Evita sobrescrever o texto original importado.
- `pricing_rules`: campos solicitados, `monthly_price numeric(14,2)`, intervalo de vigência `[effective_from, effective_to]`, `created_by`; exclusion constraint por `asset_type_id` para impedir sobreposição de períodos ativos.

### Competências e ajustes

- `billing_periods`: campos solicitados; unique `(reference_year, reference_month)`; checks de mês e correspondência das datas.
- `billing_adjustments`: campos solicitados, mais `company_id`, `scope` (`ASSET`, `BILLING_UNIT`, `BILLING`), `currency='BRL'`, `cancelled_at`, `cancelled_by`, `cancellation_reason`; checks garantem vínculo coerente com o escopo e sinal derivado do tipo.

### Cobranças imutáveis

- `billings`: campos solicitados, mais `version`, `is_active_version`, `calculation_hash`, `supersedes_billing_id`, `cancelled_at`, `cancelled_by`, `cancellation_reason`, `lock_version`. Unique parcial para `(billing_period_id, company_id, billing_unit_id)` onde `is_active_version` e status não cancelado.
- `billing_items`: campos solicitados, mais `source_asset_external_id_snapshot`, `manufacturer_snapshot`, `model_snapshot`, `patrimony_snapshot`, `pricing_rule_id`, `billable_start_date`, `billable_end_date`, `rounding_delta`, `calculation_version`. FK do ativo é anulável para preservar snapshot mesmo se políticas futuras permitirem anonimização.
- `billing_item_adjustments`: liga ajuste consumido ao item/à cobrança e congela `type_snapshot`, `description_snapshot`, `amount_snapshot`, `quantity_snapshot`, `total_snapshot`.
- `billing_recipients`: snapshot de `recipient_type`, `name`, `email`, `source_contact_id`.
- `billing_documents`: `id`, `billing_id`, `document_type`, `storage_path`, `sha256`, `size_bytes`, `template_version`, `created_at`, `created_by`; paths privados.
- `billing_status_events`: `id`, `billing_id`, `from_status`, `to_status`, `reason`, `actor_id`, `metadata`, `created_at`.
- `email_logs`: campos solicitados, mais `idempotency_key`, `attempt_number`, `request_fingerprint`, `attachment_hashes`, `provider_response_redacted`, timestamps.

### Fiscal

- `fiscal_batches`: campos solicitados, mais `version`, `is_active_version`, `calculation_hash`, `created_by`, `cancelled_at`; unique parcial por competência para lote ativo.
- `fiscal_batch_items`: campos solicitados, mais `company_snapshot`, `billing_unit_snapshot`, `cost_center_snapshot`, `billing_number_snapshot`; unique `(fiscal_batch_id, billing_id)`.
- `fiscal_documents`: metadados de XLSX/PDF equivalentes a `billing_documents`.
- `fiscal_email_logs`: evidência de envio equivalente a `email_logs`.
- `fiscal_contacts`: destinatários configuráveis do setor fiscal, com tipo TO/CC/BCC e vigência.

### Operação e idempotência

- `idempotency_keys`: `id`, `scope`, `key`, `request_hash`, `status`, `resource_type`, `resource_id`, `response_code`, `response_body_redacted`, `locked_until`, `expires_at`, `requested_by`, timestamps; unique `(scope, key)`.
- `system_settings`: configurações não secretas versionadas, com chave, valor JSON validado e auditoria. Segredos ficam no ambiente, nunca nesta tabela.

## E. Tabelas, funções e constraints críticas

### Funções PostgreSQL propostas

- `generate_billing_transaction(period_id, company_id, billing_unit_id, idempotency_key)`: valida, trava o escopo, numera e persiste billing, itens, ajustes, destinatários e eventos atomicamente.
- `next_billing_number(year, month)`: usa tabela/sequence mensal com `INSERT ... ON CONFLICT ... DO UPDATE RETURNING` dentro da transação.
- `transition_billing_status(billing_id, target_status, reason)`: aplica a state machine e registra evento.
- `cancel_billing(...)`: cancela sem apagar e libera criação de versão sucessora conforme autorização.
- `create_fiscal_batch_transaction(period_id, idempotency_key)`: inclui somente billings elegíveis e congela totais.
- `claim_idempotency_key(scope, key, request_hash)`: rejeita mesma chave com payload diferente e devolve resultado anterior quando concluído.
- `set_updated_at()`: trigger mecânica apenas em tabelas mutáveis.

### Constraints essenciais

- Preços sem intervalos sobrepostos por tipo.
- Uma competência por ano/mês.
- Uma versão ativa de cobrança por competência/empresa/unidade.
- Um billing em no máximo um lote fiscal ativo por competência.
- Valores monetários finais consistentes: `final_amount = base_amount + debits_amount - credits_amount - discount_amount`, com checks e reconciliação transacional.
- `billable_days` entre zero e `period_days`; intervalo faturável contido na competência.
- Estados e tipos como enums PostgreSQL ou checks versionados.
- Documentos com hash SHA-256 obrigatório antes de envio.

## F. Fluxo ponta a ponta

```mermaid
flowchart TD
    importStart["Solicitar importação"] --> fetch["Buscar e validar API"]
    fetch --> upsert["Upsert de ativos"]
    upsert --> reconcile["Mapear empresa, unidade e tipo"]
    reconcile --> prevalidate["Pré-validar competência"]
    prevalidate --> preview["Calcular preview sem persistir cobrança"]
    preview --> confirm["Confirmar geração"]
    confirm --> snapshot["Transação de billing e snapshots"]
    snapshot --> pdf["Gerar e armazenar PDF"]
    pdf --> ready["Marcar READY"]
    ready --> send["Enviar ao cliente com idempotência"]
    send --> review["Aprovação ou contestação"]
    review --> approved["Cobrança aprovada"]
    approved --> fiscal["Gerar lote fiscal de snapshots"]
    fiscal --> xlsx["Gerar XLSX e eventual PDF"]
    xlsx --> fiscalSend["Enviar ao Fiscal e registrar evidência"]
```

### Importação

1. Backend autentica e autoriza o solicitante.
2. Registra `inventory_imports` e reivindica chave idempotente.
3. Provider chama a API com timeout, retry somente para falhas transitórias e limite total.
4. JSON é validado com Zod e convertido em DTO interno.
5. Identificador: preferir ID externo. Fallback somente após análise de dados; combinação serial/patrimônio não será adotada sem comprovação de unicidade.
6. Lote é aplicado por upsert; diferenças geram eventos; ausentes permanecem no banco e são detectáveis por `last_seen_at`.
7. Contadores e erros individuais são persistidos. Nenhuma cobrança histórica é tocada.

### Medição e cobrança

1. Pré-validação classifica pendências em bloqueantes ou avisos.
2. Preview usa o mesmo BillingEngine e a mesma versão de algoritmo da geração definitiva.
3. Confirmação recalcula dentro de contexto consistente, compara hash do preview e trava o escopo.
4. A transação grava cabeçalho, itens, ajustes consumidos, destinatários e evento inicial.
5. PDF é gerado exclusivamente dos snapshots. Falha no PDF não perde a cobrança; ela permanece em estado calculado e pode ser retomada idempotentemente.
6. Envio só muda para `SENT` após confirmação do provedor e persistência do log.

### Consolidado fiscal

1. Seleciona somente cobranças aprovadas/elegíveis da competência.
2. Congela referências e valores em `fiscal_batch_items`.
3. Gera XLSX a partir do lote, nunca do inventário.
4. Armazena hash e arquivo; envia com chave idempotente; registra evidências.

## G. State machines

### Cobrança

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> CALCULATED
    CALCULATED --> READY
    READY --> SENT
    SENT --> APPROVED
    SENT --> CONTESTED
    CONTESTED --> READY
    APPROVED --> INVOICED
    DRAFT --> CANCELLED
    CALCULATED --> CANCELLED
    READY --> CANCELLED
    SENT --> CANCELLED
    CONTESTED --> CANCELLED
    APPROVED --> CANCELLED
```

`INVOICED` é terminal, salvo processo administrativo explícito de estorno fora do escopo inicial. Cancelamento exige motivo, papel autorizado e evento de auditoria. Uma contestação corrigida gera nova versão quando a alteração afeta valores/snapshot.

### Competência

`OPEN → CALCULATED → UNDER_REVIEW → SENT → CLOSED`; `OPEN`, `CALCULATED` e `UNDER_REVIEW` podem ir a `CANCELLED`. Reabertura de `CLOSED` não é permitida na primeira versão; correções seguem processo de competência/versão extraordinária definido pela governança.

### Ajuste

`DRAFT → APPROVED → CONSUMED`; `DRAFT` ou `APPROVED → CANCELLED`. Ajuste `CONSUMED` não é editado ou excluído.

## H. Autenticação e RLS

- Supabase Auth com sessão por cookies SSR e MFA recomendada para `ADMIN` e `TI_BILLING`.
- `profiles` espelha o usuário; papéis ficam em `user_roles`, não em metadata editável pelo usuário.
- Todas as mutações validam sessão e permissão no servidor, além de RLS.
- RLS por capacidade:
  - `ADMIN`: gestão total, exceto alterações destrutivas de auditoria.
  - `TI_BILLING`: inventário, cadastros comerciais, preço, ajustes e cobrança.
  - `TI_VIEWER`: select operacional sem segredos.
  - `FISCAL`: select de cobranças aprovadas e gestão de lotes fiscais.
  - `AUDITOR`: select de histórico, documentos e logs; sem mutações financeiras.
- Tabelas de snapshot não aceitam update/delete direto pelos papéis de aplicação. Alterações passam por funções específicas.
- Storage usa buckets privados e políticas por papel; download por URL assinada curta.
- Service Role somente em ambiente server-side estritamente necessário, nunca no browser. Preferência por JWT do usuário e RLS.
- Testes de RLS cobrem acesso horizontal, papel insuficiente, usuário desativado e chamadas diretas ao banco.

## I. Integração com a API de inventário

Porta:

```ts
interface InventoryProvider {
  fetchAssets(context: ImportContext): Promise<InventoryFetchResult>
}
```

`MilldeskInventoryProvider` usa URL e token em segredos do ambiente, `AbortSignal.timeout`, validação Zod, retry exponencial com jitter apenas para 429/5xx/timeouts e logs redigidos. Não faz retry para 4xx de autenticação/validação.

O endpoint legado deve ser considerado comprometido porque foi compartilhado com credencial embutida. A credencial precisa ser revogada/rotacionada antes de qualquer uso. O valor não será copiado para código, documentação ou `.env.example`.

Importações grandes devem ser processadas em lotes. Se a duração real exceder limites confiáveis da Vercel, a evolução recomendada é Supabase Edge Function/queue ou worker dedicado; isso é uma decisão baseada em medição, não premissa inicial.

## J. Estratégia de PDF

- Template versionado (`template_version`) e entrada somente por DTO de snapshot.
- Renderização server-side com fonte incorporada, cabeçalho repetido, `keepTogether` por linha/grupo e paginação calculada.
- Resumo na primeira página; detalhes agrupados por tipo nas seguintes.
- Rodapé `Página X de Y`, datas/valores pt-BR e timezone explícito.
- Persistência em bucket privado com path não previsível, SHA-256, tamanho, autor e timestamp.
- Testes de conteúdo e regressão visual para 0/poucas/muitas linhas, nomes longos e múltiplas páginas.
- PDF enviado é identificado pelo hash no `email_log`, provando qual versão foi anexada.

## K. Estratégia de e-mail

- `EmailProvider` desacoplado com `send(message, idempotencyKey)`.
- Destinatários vêm do snapshot, mas podem ser revisados antes do envio; alterações devem ser auditadas e congeladas na tentativa efetiva.
- Fluxo: reivindicar idempotência → registrar tentativa → enviar → persistir confirmação do provedor → transicionar para `SENT`.
- Em timeout ambíguo, consultar o provedor pela chave/message ID antes de reenviar.
- Logs não guardam tokens nem corpo sensível desnecessário; guardam assunto, destinatários, hashes dos anexos, status e ID do provedor.
- Webhooks futuros devem validar assinatura e ser idempotentes.

## L. Riscos técnicos e mitigação

| Risco | Impacto | Mitigação |
|---|---|---|
| Credencial exposta no script legado | Crítico | Revogar/rotacionar; usar segredo server-side; revisar logs e histórico |
| Ausência de ID externo estável | Alto | Perfil de dados; tabela de reconciliação; bloquear merge ambíguo |
| Dados/datas inconsistentes da API | Alto | DTO validado, quarentena por registro, erros visíveis e importação parcial controlada |
| Cobrança duplicada por concorrência | Crítico | Unique parcial, lock transacional e idempotency key |
| Divergência preview versus geração | Alto | Mesmo engine/versionamento, hash e recálculo consistente |
| Mudança retroativa de preço/cadastro | Crítico | Vigência sem sobreposição e snapshot imutável |
| Arredondamento divergente | Alto | Política formal, Decimal/numeric e testes de reconciliação |
| Timeout de importação/PDF na Vercel | Médio/alto | Lotes, retomada idempotente, métricas e worker quando necessário |
| RLS incompleta | Crítico | Matriz de acesso, testes negativos e revisão específica |
| E-mail duplicado após timeout | Alto | Idempotência, consulta ao provedor e log de tentativas |
| LGPD e PII em logs/snapshots | Alto | Minimização, retenção, redaction e acesso por papel |
| Base atual incompatível | Alto | Sprint 0 decide migração/recriação; remover Prisma/SQLite apenas com aprovação |

## M. Plano das 12 sprints

Cada sprint começa com plano de arquivos/tabelas/endpoints/componentes e termina com lint, typecheck, testes, README e pendências explícitas.

### Sprint 0 — Discovery e fundação

- Validar contrato da API, regra de arredondamento, saída de ativos, feriados, provedor de e-mail e volume.
- Decidir migração da base Prisma/SQLite existente para Supabase.
- Criar estrutura modular, Supabase local/remoto, Auth SSR, layout, variáveis, migrations-base, papéis e RLS inicial.
- Entregar ADRs, matriz de permissões, threat model, README e `.env.example` sem segredos.

### Sprint 1 — Inventário

- Provider, DTO, timeout/retry, logs, upsert, `last_seen_at`, eventos, tela de importação, DataTable server-side e detalhes.

### Sprint 2 — Cadastros

- Empresas, unidades, contatos, regras de mapeamento e reconciliação assistida.

### Sprint 3 — Precificação

- Catálogo derivado do inventário, preços versionados, constraint de não sobreposição e histórico.

### Sprint 4 — Extras e descontos

- Ajustes, aprovação/cancelamento, escopos, trilha de auditoria e memória financeira.

### Sprint 5 — Billing Engine

- Competências, calendário, proporcionalidade, ajustes, arredondamento, pré-validação, preview e suíte unitária extensiva.

### Sprint 6 — Cobranças e snapshots

- Função transacional, número BM, versões, itens, destinatários, state machine, concorrência e histórico.

### Sprint 7 — PDF

- Template profissional, Storage privado, hash, paginação e regressão visual.

### Sprint 8 — E-mail

- Provider, preview, anexos, logs, retry seguro, idempotência e evidência.

### Sprint 9 — Fiscal

- Lote transacional, XLSX com resumo/total, documentos, envio e histórico.

### Sprint 10 — Dashboard e governança

- Indicadores, pendências, administração de usuários, auditoria e configurações.

### Sprint 11 — Hardening

- Revisões de segurança/RLS/performance, índices, concorrência, acessibilidade, responsividade, observabilidade, backup e recuperação.

### Sprint 12 — Homologação e cutover

- Execução paralela em competência histórica, reconciliação por obra/item, diferença esperada zero, evidências, runbook e entrada em produção sem apagar legado.

## N. Critérios de aceite

### Arquitetura/Sprint 0

- Migrations reproduzem o ambiente do zero.
- Nenhum segredo está no Git, bundle do browser ou logs.
- Auth SSR e matriz RLS possuem testes positivos e negativos.
- Decisões críticas estão registradas em ADRs e pendências têm responsável/critério de resolução.

### Inventário

- Importar duas vezes o mesmo payload não duplica ativos.
- Alterações geram histórico; ausências não apagam ativos.
- Registros inválidos são isolados e contados sem esconder falhas.
- Filtros, ordenação e paginação ocorrem no servidor.

### Comercial e preço

- É possível mapear fonte → empresa/unidade sem perder o texto original.
- Não existem vigências de preço sobrepostas.
- Mudança futura de preço não altera cobrança passada.

### Billing Engine e cobrança

- Casos de 28/29/30/31 dias e limites de entrega passam com valores esperados.
- Débito, crédito, desconto e substituição têm semântica e arredondamento testados.
- Falta de preço/empresa/unidade/data válida bloqueia geração conforme severidade definida.
- Cliques simultâneos não criam duas cobranças ativas.
- Snapshot explica ativo, cliente, preço, dias, regra, ajustes, autor e versão do algoritmo.

### PDF e e-mail

- PDF não corta linhas, repete cabeçalhos, numera páginas e reconcilia exatamente com o billing.
- O hash identifica o arquivo enviado.
- Falha de envio mantém `READY`; confirmação do provedor precede `SENT`.
- Retry/double click não envia duplicado nos cenários suportados pelo provedor.

### Fiscal

- XLSX usa apenas billings elegíveis congelados e reconcilia resumo, linhas e total geral.
- Lote e envio são idempotentes e auditáveis.

### Homologação

- Para a competência histórica escolhida, quantidade, dias, preço, proporcionalidade, ajustes e total reconciliam por obra com diferença de `R$ 0,00`.
- Evidências e planilhas legadas permanecem preservadas.

## 3. Política de cálculo proposta

Para uma competência inclusiva `[period_start, period_end]` e ativo sem data de saída:

```text
billable_start = max(delivered_at, period_start)
billable_end   = period_end
period_days    = period_end - period_start + 1
billable_days  = max(0, billable_end - billable_start + 1)
raw_amount     = monthly_price / period_days * billable_days
```

O cálculo usa decimal exato. A data é de calendário, sem conversão por diferença de horas. `delivered_at` ausente ou inválida é pendência bloqueante. Ativo entregue depois do fim possui zero dias e não gera item, salvo ajuste explícito. A regra de data final/devolução permanece pendente.

## 4. Estratégia de auditoria e reprodutibilidade

Cada billing guarda:

- identidade e versão da competência;
- snapshots legíveis e FKs de origem quando disponíveis;
- regra de preço e valores intermediários;
- período e dias faturáveis;
- ajustes congelados;
- versão do algoritmo e detalhes complementares;
- hash determinístico do cálculo;
- autor, transições, documento, hash do PDF, destinatários e evidência do provedor.

Com isso, a cobrança pode ser explicada sem consultar inventário ou preço atuais. O JSONB complementa a memória, mas os campos necessários para busca, constraint e reconciliação permanecem relacionais.

## 5. Gate para iniciar a Sprint 0

Antes de implementar, precisam ser aprovados:

1. este blueprint e o estilo monólito modular;
2. migração/substituição da base Prisma/SQLite existente;
3. política provisória de arredondamento por item;
4. tratamento de ativos sem data de devolução;
5. rotação da credencial exposta no legado;
6. ambiente Supabase e responsáveis pelos segredos.

