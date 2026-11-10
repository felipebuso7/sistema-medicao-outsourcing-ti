# OneFlow — Estado reconciliado do projeto

Data da revisão: 09/11/2026  
Referências: `docs/MASTER_PLAN.md`, `docs/MVP_SCOPE.md`, `docs/GO_LIVE_CHECKLIST.md`, histórico Git até `c7c7817`.

## Fatos verificados

- O branch `main` está sincronizado com `origin/main` no momento desta revisão.
- TypeScript, lint direcionado e `git diff --check` foram aprovados nos últimos ciclos de UX.
- O fluxo BM → Fiscal possui snapshots, idempotência, reconciliação de ativos/ajustes e bloqueio por divergência no código.
- A integração Google possui retry para chamadas idempotentes, timeouts e limpeza compensatória de planilhas órfãs.
- O cron de sincronização Milldesk está em `vercel.json` como `0 9 * * *` UTC, correspondente a 06:00 em Brasília durante o horário atual; a execução real ainda não foi observada nesta sessão.
- A fila de e-mail possui processamento por cron, claim, retry e `DELIVERY_UNCONFIRMED`, mas a especificação da fila avançada permanece marcada como não ativada no Plano Mestre.
- A revisão visual autenticada continua pendente: a sessão Chrome/CDP disponível apresentou timeout.
- O script `scripts/audit-production-readiness.ts` foi executado diretamente e parou de forma segura informando `NEXT_PUBLIC_SUPABASE_URL` ausente; não houve tentativa de mascarar essa ausência nem de executar efeitos externos.

## Matriz única de acompanhamento

| Requisito | Situação real | Evidência | Pendência | Dependência | Prioridade | Critério de aceite | Próxima ação |
|---|---|---|---|---|---|---|---|
| Geração idempotente de BMs | Concluído e verificado em código/testes direcionados | actions de cobrança, snapshots e testes de elegibilidade | Smoke autenticado ponta a ponta | Dados de teste seguros | P0 | Repetir competência não duplica BMs | Executar smoke autenticado sem dados reais |
| Ajustes por destino financeiro | Implementado, verificado estruturalmente | migrations 049/050, actions e formulário | Teste autenticado de crédito em obra diferente do vínculo atual | Competência aberta de teste | P0 | Ajuste aparece somente no destino escolhido e reconcilia no Fiscal | Criar cenário controlado e registrar evidência |
| Reconciliação fiscal incluindo ajustes | Implementado e verificado em código | `buildFiscalPreviewSnapshot`, bloqueio de divergência | Verificação com lote real/simulado controlado | BMs e ajustes de teste | P0 | Total BMs = ativos + ajustes antes do lote | Executar teste de reconciliação |
| Google Sheets dos BMs | Implementado, parcialmente verificado | retry, timeout e cleanup nos commits recentes | Teste autenticado com conta Google atual e link no e-mail | OAuth/credenciais válidas | P0 | Planilha privada criada, formatada, link presente e e-mail entregue | Rodar `qa:email` com modo controlado |
| Envio assíncrono por BM | Parcialmente implementado | cron `dispatch-billing-emails`, estados e retry | Fila avançada/documentação operacional completa e teste de lote 100 | Cron e provedor SMTP | P1 | 100 BMs sem timeout, duplicidade ou perda de evidência | Consolidar contrato da fila e teste de carga controlado |
| Sincronização Milldesk diária | Implementado, não verificado operacionalmente | rota cron e `vercel.json` | Confirmar execução, import ID, métricas e alerta | Token Milldesk e Vercel cron | P1 | Execução 06:00, resumo e reprocessamento idempotente | Verificar logs/última importação em produção |
| Inventário sem sujeira histórica | Parcialmente implementado | desativação por ausência no sync e histórico | Evidência de ativo ausente desativado e painel de divergências | Sync real Milldesk | P1 | Ausente no Milldesk não aparece como ativo cobravel | Validar importação controlada |
| Contratos e rescisão | Prévia temporal implementada; regra financeira não iniciada | migrations 051–056 e tela de simulação | fórmula de multa, arredondamento e homologação | Decisão comercial | P2 | Simulação reproduzível e sem efeito financeiro até aprovação | Obter regra oficial e criar testes de domínio |
| Design system/UI | Parcialmente implementado | tokens, PageHeader, status chips, EmptyState, foco global | Cobertura tela a tela e inspeção visual autenticada | Sessão navegável e componentes de tabela | P1 | Jornadas críticas consistentes, responsivas e acessíveis | Refatorar Inventário em componentes e validar breakpoints |
| Go-live | Parcialmente pronto | checklist e runbooks versionados | Variáveis/destinatários e smoke autenticado | Responsável técnico e dados de teste | P0 | Checklist sem pendências críticas e rollback ensaiado | Fechar gates P0 antes de novas melhorias |

## Divergências e decisões

1. **Fila de e-mail:** o Plano Mestre descreve a fila avançada como futura, mas o código já implementa parte substancial dela. Recomendo atualizar o plano para “fundação implementada; teste de lote e governança pendentes”, sem declarar conclusão.
2. **Cron Milldesk:** a configuração técnica existe, mas não prova execução. Deve permanecer “implementado, não verificado” até evidência de log/importação.
3. **UI/UX:** as mudanças de design são transversais e devem ser incorporadas como camada compartilhada, não como prioridade acima dos gates financeiros P0.
4. **Rescisão:** permanece bloqueada por decisão de negócio sobre fórmula e arredondamento; não gerar cobrança automaticamente.

## Caminho crítico

1. Confirmar credenciais, destinatários e ambiente de teste.
2. Executar smoke autenticado do fluxo BM → Google Sheet/PDF → e-mail → prévia Fiscal → reconciliação.
3. Verificar cron Milldesk e evidência de importação.
4. Corrigir qualquer divergência P0 antes de expandir UI ou contratos.
5. Concluir fila assíncrona avançada e observabilidade operacional.

## Backlog por horizonte

### Agora — próxima entrega utilizável

- Smoke autenticado controlado do fluxo principal.
- Auditoria da criação de Google Sheets e presença dos links nos e-mails.
- Verificação da reconciliação fiscal com ajustes.
- Confirmar execução do cron Milldesk.

## Verificações desta retomada

- TypeScript: aprovado.
- `scripts/audit-production-readiness.ts`: executável, mas bloqueado por variável de ambiente ausente (`NEXT_PUBLIC_SUPABASE_URL`).
- `pnpm qa:readiness` e `pnpm test`: bloqueados pelo ambiente sandbox ao tentar criar symlink no store do pnpm (`EPERM`); isso é limitação de execução local, não falha funcional comprovada.
- Auditoria npm: registry indisponível (`ENOTFOUND`), sem resultado novo de vulnerabilidades.
- Validação SMTP direta: retornou `CONFIG_MISSING` para `SMTP_HOST`; nenhuma variável SMTP estava presente, portanto o servidor não foi contatado.
- O novo comando `pnpm qa:env` foi executado e identificou sete variáveis ausentes sem iniciar integrações.
- O comando `pnpm qa:migrations` encontrou 58 migrations locais até `059`, sem duplicidades e com 36 lacunas históricas de sequência; a aplicação no Supabase de produção continua não verificada.

### Depois — completar o MVP operacional

- Completar governança da fila assíncrona e teste de lote.
- Painel de divergências do inventário e alertas de sincronização.
- Componentização da tabela de Inventário e QA responsivo autenticado.
- Completar gates de Go-Live e rollback ensaiado.

### Futuro — expansão

- Fórmula homologada de rescisão e documento de rescisão auditável.
- Alertas de renovação/reajuste contratual.
- Métricas de latência, alertas e observabilidade avançada.
- Evolução visual completa por perfil e jornada.

## Agentes e coordenação

- `master_reconcile`: reconciliação documental e matriz do Plano Mestre.
- `technical_state`: evidências técnicas, testes, migrações e riscos do fluxo BM/Fiscal.
- Coordenador: consolidar pareceres, escolher a próxima entrega, integrar código e executar gates.

Nenhuma tarefa deve declarar conclusão somente por existência de código; cada item precisa de evidência de execução ou teste compatível com seu critério de aceite.

## Pré-condições para a próxima validação controlada

### Readiness do banco

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SECRET_KEY`

O script é somente leitura e consulta inventário, preços, unidades, contatos, BMs e fila de e-mail.

### Smoke autenticado de produção

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`
- `QA_ADMIN_EMAIL`

O smoke autentica uma conta de QA por magic link e consulta rotas/API; não deve ser executado com uma conta operacional sem aprovação.

### Validação SMTP

- `SMTP_HOST`
- `SMTP_USER`
- `SMTP_PASSWORD`
- opcionalmente `SMTP_PORT` e `SMTP_SECURE`

O script apenas executa `transport.verify()`; ele não envia e-mail.

Nenhum segredo deve ser colocado em arquivos versionados, saída de terminal ou documentação.

## Atualização — devolução antecipada — 10/11/2026

- A tela de Ajustes agora separa a data do lançamento da **Data de devolução**.
- Para `EARLY_RETURN`, o backend valida a data como calendário real, calcula o crédito dos dias não utilizados, grava `effective_date` e mantém o destino financeiro manual (empresa e obra/departamento).
- O carregamento de BM e Fiscal já utiliza o ajuste por ativo e os snapshots de empresa, obra e serial; não foi necessária nova migration nesta alteração porque a coluna e as regras de `effective_date` já existiam.
- Validação local: 26 testes financeiros/BM/Fiscal/PDF aprovados e TypeScript aprovado.
- Não foi realizada publicação remota nesta alteração.
- Build de produção (`npm run build`) concluído com sucesso em 10/11/2026, incluindo as rotas protegidas `/ajustes`, `/cobrancas` e `/fiscal`.
