# Sprint 1 — Inventário

## Entregue

- `InventoryProvider` e `MilldeskInventoryProvider` executados exclusivamente no backend.
- Suporte a token em URL com marcador `{token}` ou header Bearer, pendente confirmação do contrato real.
- Timeout de 15 segundos, até três tentativas para timeout, 429 e 5xx; 4xx definitivo não é repetido.
- Validação e mapeamento dos 17 campos do script legado.
- Estratégia de chave: ID externo, depois serial, depois patrimônio. Registro sem chave estável é rejeitado.
- Upsert PostgreSQL em lote, histórico de novos/alterados, `first_seen_at` e `last_seen_at`.
- Importação idempotente e bloqueio de duas execuções concorrentes do mesmo provider.
- Histórico de execuções, contadores e erros individuais.
- Listagem de ativos com busca, status, ordenação e paginação server-side.

## Decisões e limites confirmados

- Hostname não é usado como chave única.
- Ativo ausente de uma resposta não é excluído nem desativado automaticamente.
- `expiration_date` permanece preservado e sua interpretação válida é copiada para `delivered_at`.
- Payload de erro não é persistido nesta versão para evitar duplicação desnecessária de dados pessoais.
- O payload de origem do ativo é privado e protegido por RLS.

## Pendências externas

- Rotacionar a credencial exposta no Apps Script.
- Aplicar as migrations em Supabase real/local e executar testes de RLS.
- Confirmar autenticação, paginação, rate limits e identificador estável oferecido pela Milldesk.
- Validar uma amostra anonimizada para formatos de datas, custo e valores de `enabled`.

## Critério de aceite técnico

Com migrations aplicadas e secrets válidos, um usuário `ADMIN` ou `TI_BILLING` pode confirmar a importação, visualizar contadores e consultar os ativos. Repetir o mesmo payload atualiza apenas `last_seen_at`; não duplica ativos nem apaga histórico.
