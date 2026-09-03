# Sprint 6 — Cobranças e snapshots

## Entregue

- Numeração mensal transacional `BM-AAAA-MM-NNNN`.
- Uma versão ativa por competência, empresa e unidade, garantida por índice parcial.
- Versões sucessoras referenciam a cobrança cancelada anterior.
- Geração exclusiva do backend com Secret Key; o browser nunca envia valores financeiros.
- Recalculo server-side, hash SHA-256, idempotência e advisory lock por escopo.
- Snapshots tipados de ativo, preço, datas, dias, empresa, unidade e memória do engine.
- Snapshot de destinatários e ajustes consumidos.
- State machine, eventos de transição, cancelamento auditado e liberação controlada de ajustes pré-envio.
- Histórico e detalhe da cobrança.

## Segurança

`generate_billing_transaction` não é executável por `authenticated`; somente `service_role`/Postgres. Server Actions autenticam, autorizam e recalculam toda a entrada. A Secret Key permanece exclusivamente server-side.

## Pendências externas

- Aplicar todas as migrations em Supabase e testar a função sob concorrência real.
- Configurar `SUPABASE_SECRET_KEY` no ambiente server-side.
- Homologar a política de crédito limitado a zero.
