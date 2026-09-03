# Governança de serviços e ativos

## Posição do produto

O sistema adota controles inspirados e rastreáveis às referências abaixo. Isso não significa que a Servicia ou o produto estejam certificados. Certificação exige definir o escopo do sistema de gestão, implementar também controles organizacionais, produzir evidências operacionais e passar por auditoria independente.

Referências adotadas:

- ISO/IEC 20000-1:2018, incluindo a Emenda 1:2024, para requisitos do sistema de gestão de serviços;
- ISO 55000:2024 para vocabulário, visão geral e princípios de gestão de ativos;
- ISO 55001:2024 para requisitos do sistema de gestão de ativos;
- ISO 55002:2018 como orientação de aplicação, observando que uma revisão está em desenvolvimento;
- ITIL 4 como conjunto de práticas, especialmente IT asset management, service configuration management, change enablement, supplier management, service level management e continual improvement.

## Matriz de controles implementados

| Objetivo de governança | Controle no produto | Evidência gerada |
| --- | --- | --- |
| Conhecer o ciclo de vida | Estado formal e transições permitidas do ativo | `assets.lifecycle_state` e eventos cronológicos |
| Definir responsabilidade | Custódia única ativa por ativo | termo/evidência de entrega e devolução |
| Garantir rastreabilidade | Eventos append-only, ator, data, origem e correlação | `asset_governance_events`, `change_events` e `audit_logs` |
| Controlar mudanças | Avaliação de impacto/risco, autorização, plano, teste, rollback e revisão | solicitação e histórico de mudança |
| Segregar decisões críticas | Mudança HIGH/CRITICAL não pode ser autorizada pelo solicitante | restrição de banco e regra de domínio |
| Balancear valor, risco, custo e desempenho | criticidade, risco, custo, valor residual e aposentadoria esperada | atributos versionados e revisões registradas |
| Melhorar continuamente | oportunidade, baseline, meta, responsável e resultado | registro de melhoria contínua |
| Proteger evidência | RLS, revogação de UPDATE/DELETE e gatilhos append-only | tentativa de adulteração recusada pelo banco |

## Ciclo de vida padrão

`DISCOVERED -> RECEIVED -> IN_STOCK -> ASSIGNED -> IN_USE -> RETURN_PENDING -> RETURNED`

A partir de estoque, uso ou retorno, o ativo pode entrar em `MAINTENANCE`. A aposentadoria deve ocorrer antes de `DISPOSED`. `LOST` registra exceção e permite recuperação controlada. `DISPOSED` é terminal.

O campo Milldesk `expiration_date` continua sendo interpretado como data de entrega (`delivered_at`) para o proporcional comercial. A custódia adiciona a evidência operacional e não muda essa decisão de integração.

## Regras de evidência

1. Nenhuma mudança de estado ocorre sem motivo, ator e horário.
2. Ativos atribuídos ou em uso precisam de custódia ativa.
3. Entrega e devolução devem aceitar documento, hash, URL privada ou metadados de assinatura como evidência.
4. Mudanças relevantes precisam registrar impacto, plano de implementação, testes e rollback antes da autorização.
5. Mudanças de alto risco exigem autorizador diferente do solicitante.
6. Eventos históricos não são corrigidos: uma correção cria novo evento ligado pela correlação.
7. Melhoria só termina quando há resultado mensurado contra a linha de base e a meta.

## Próximas entregas até produção

1. Tela de detalhe do ativo com timeline, custódia e evidências.
2. Fluxo de mudança com aprovação e calendário de implantação.
3. Catálogo de serviços, contratos, fornecedores, SLA/OLA e penalidades.
4. Incidentes, requisições e vínculo com ativo/configuração quando os endpoints do Milldesk forem confirmados.
5. Indicadores: acurácia do inventário, ativos sem custódia, devoluções vencidas, mudanças bem-sucedidas, indisponibilidade, SLA e custo por ativo/cliente.
6. Política de retenção, exportação de evidências e testes de restauração.
7. Definição formal do escopo do SMS/AMS, responsáveis, políticas, objetivos, riscos, auditoria interna e análise crítica da direção.

## Limites e decisões pendentes

- Inventário de ativos não é automaticamente uma CMDB. Relações entre serviços, componentes e dependências exigem um modelo de configuração próprio.
- ITIL é uma referência de práticas; não substitui requisitos auditáveis de uma norma de sistema de gestão.
- A trilha append-only no banco aumenta a resistência à alteração pela aplicação, mas imutabilidade forte exige também backup protegido, retenção e, se necessário, armazenamento WORM ou assinatura encadeada.
- O texto integral das normas é licenciado. A validação de conformidade deve usar cópias oficiais e apoio de profissional/auditor qualificado.
