# Sprint 3 — Precificação versionada

## Entregue

- Regras por tipo descoberto automaticamente no inventário.
- Estado faturável ou não faturável versionado no mesmo histórico.
- Preço mensal `numeric(14,2)`; valores intermediários não usam `float` no banco.
- Vigência inclusiva com `effective_from` e `effective_to`.
- Exclusion constraint GiST impedindo qualquer sobreposição por tipo.
- Função transacional que encerra a regra aberta no dia anterior ao início da nova versão.
- Auditoria automática e RLS somente leitura direta; mutações passam pela função controlada.
- Tela com regra vigente, tipos sem preço e histórico completo.

## Invariantes

- Regra faturável exige preço positivo.
- Regra não faturável não armazena preço.
- Atualizações diretas e exclusões são revogadas dos papéis da aplicação.
- Alterar preço futuro não modifica cobranças nem regras históricas.

## Pendências externas

- Aplicar a migration em PostgreSQL para validar a extensão `btree_gist` e a exclusion constraint.
- Confirmar se o arredondamento financeiro definitivo ocorrerá por item; a proposta arquitetural continua sendo por item.
