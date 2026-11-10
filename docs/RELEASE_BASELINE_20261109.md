# OneFlow — Baseline de release

Data: 09/11/2026  
Branch: `main`  
Commit de referência: `f961fde`

## Escopo do baseline

Este registro representa o estado versionado após a reconciliação do Plano Mestre e das melhorias recentes de UX. Não confirma, por si só, que o mesmo commit esteja implantado em produção.

## Componentes incluídos

- Fluxo de BMs, Central de fechamento e Fiscal com snapshots e reconciliação.
- Integração Google Sheets com retries idempotentes, timeout e cleanup compensatório.
- Fila de e-mail com cron, claim, retries e estado `DELIVERY_UNCONFIRMED`.
- Sincronização Milldesk agendada em `vercel.json`.
- Tokens, cabeçalho contextual, chips de status, estados vazios e melhorias de acessibilidade.
- Documentação de operação, readiness, UX e reconciliação do Plano Mestre.

## Migrations presentes no repositório

O repositório contém migrations numeradas até `059`, incluindo índices de performance, atualização atômica de roles e entrega inconclusiva de e-mail. A aplicação no projeto Supabase de produção precisa ser confirmada separadamente.

## Verificações realizadas

- TypeScript: aprovado.
- ESLint direcionado nos arquivos alterados: aprovado.
- `git diff --check`: aprovado.
- Readiness direto: bloqueado com segurança por `NEXT_PUBLIC_SUPABASE_URL` ausente.
- SMTP direto: bloqueado com diagnóstico `CONFIG_MISSING` por `SMTP_HOST` ausente.
- Smoke autenticado E2E: ainda não executado por ausência de ambiente/credenciais QA.
- `pnpm qa:env`: disponível para validar pré-condições sem executar integrações; na sessão atual identificou sete variáveis ausentes.
- `pnpm qa:migrations`: 58 arquivos locais até `059`, sem duplicidades; lacunas históricas não equivalem a migrations ausentes no banco.
- Auditoria npm: sem resultado novo por indisponibilidade do registry.

## Rollback

O rollback de código pode apontar para o commit anterior ao baseline após confirmar compatibilidade com migrations já aplicadas. Não executar rollback de banco destrutivo; preservar snapshots, eventos e documentos fiscais.

## Aprovação necessária antes do go-live

- Confirmar commit implantado na Vercel.
- Confirmar migrations no Supabase real.
- Carregar variáveis em ambiente seguro.
- Executar smoke com conta QA.
- Confirmar destinatários fiscais e política de reprocessamento.
