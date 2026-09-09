# Arquitetura objetiva

A aplicação usa Next.js com TypeScript e Supabase/PostgreSQL como fonte única de dados.

```text
Interface web
    -> Server Components e Server Actions
    -> Route Handlers autenticados
        -> serviços de inventário, boletim e fiscal
        -> geradores PDF/XLSX
        -> adaptadores de e-mail SMTP/Resend/dry-run
    -> Supabase Auth + PostgreSQL + Storage
```

O inventário deve entrar por uma interface `InventoryProvider`. Provedores futuros convertem a resposta externa em um DTO comum; nenhum deles deve alterar o sistema de origem.

Decisões:

- O cálculo usa inteiros em centavos; snapshots financeiros são persistidos em `numeric(14,2)`.
- Competência é identificada por ano e mês, com datas de início e término validadas no banco.
- Datas e eventos são persistidos com regras explícitas de UTC/fuso.
- Cada boletim preserva itens, preços, ajustes, destinatários e hash do cálculo.
- Chaves de idempotência e índices parciais impedem duplicidade de operações ativas.
- PDF e XLSX são derivados de snapshots, não do cadastro atual.
- Autorização é aplicada no servidor e por RLS no PostgreSQL.
