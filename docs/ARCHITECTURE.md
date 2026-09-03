# Arquitetura objetiva

O MVP usa Next.js com TypeScript, rotas HTTP internas e Prisma. SQLite reduz o tempo de início local; a modelagem não usa recursos exclusivos dele, permitindo trocar o datasource por PostgreSQL.

```text
Interface web
    -> rotas /api
        -> serviço de medição
            -> regras puras de domínio
            -> Prisma
        -> gerador PDF
        -> adaptador de e-mail (dry-run)
    -> SQLite local
```

O inventário deve entrar por uma interface `InventoryProvider`. Provedores futuros convertem a resposta externa em um DTO comum; nenhum deles deve alterar o sistema de origem.

Decisões:

- Valores monetários são inteiros em centavos.
- Competência é uma string `AAAA-MM`.
- Datas são persistidas em UTC.
- A medição armazena itens e snapshot JSON.
- O índice `competence + companyId + orgUnitId` garante idempotência.
- O PDF é derivado do snapshot, não do cadastro atual.
- E-mail real exige um adaptador explícito; mudar apenas uma flag não é suficiente.
