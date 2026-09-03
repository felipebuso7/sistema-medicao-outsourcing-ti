# Sprint 4 — Extras e descontos

Implementa competências formais e ajustes com escopo de ativo, unidade ou cobrança. Valores são positivos e a natureza determina o efeito: débito/dano/perda/outro somam; crédito/desconto subtraem; substituição e override substituem a base e exigem ativo.

Estados: `DRAFT → APPROVED → CONSUMED`; rascunho ou aprovado pode ser cancelado com motivo. Itens consumidos não podem ser alterados ou cancelados. Update/delete direto foi revogado; transições passam por função PostgreSQL com lock, autorização e auditoria.

Pendente: aplicar migrations no Supabase real e homologar RLS/transições concorrentes.
