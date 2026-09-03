# SERVICIA | Gestão de Outsourcing de TI

Aplicação corporativa para inventário, medição e faturamento auditável de ativos de TI locados.

## Estado atual

Sprints 0 a 6 implementadas no nível da aplicação, incluindo geração transacional e snapshots financeiros. A homologação real depende de um projeto Supabase conectado.

O protótipo Prisma/SQLite anterior permanece temporariamente no repositório apenas para preservar comportamento legado durante a migração. Ele não é a arquitetura de produção e será removido quando os módulos correspondentes forem substituídos e validados.

## Requisitos

- Node.js 20.9 ou superior
- pnpm 11
- Docker Desktop para Supabase local
- Supabase CLI

## Configuração local

```powershell
Copy-Item .env.example .env.local
pnpm install
pnpm db:start
pnpm db:reset
pnpm dev
```

Copie a URL e a chave publicável exibidas pelo Supabase local para `.env.local`. Nunca use a Secret Key em variável `NEXT_PUBLIC_*`.

O primeiro usuário deve ser criado pelo Auth e receber `ADMIN` por operação controlada conforme `supabase/seed.sql`. Signup público está desativado.

Para a API Milldesk, `MILLDESK_API_URL` pode conter o marcador `{token}`. Nesse caso o token é inserido somente no backend. Sem o marcador, o provider usa o header `Authorization: Bearer`. Confirme o contrato real antes de produção.

## Verificação

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Estrutura

- `app/`: páginas, layouts, Server Actions e Route Handlers.
- `components/`: componentes compartilhados e shell corporativo.
- `features/`: módulos de negócio por domínio.
- `services/`: casos de uso e orquestração.
- `repositories/`: acesso a dados por contratos explícitos.
- `lib/`: infraestrutura comum e clientes Supabase.
- `types/`: contratos TypeScript.
- `validations/`: schemas de entrada.
- `database/`: funções e consultas SQL auxiliares.
- `supabase/migrations/`: schema, constraints e RLS versionados.
- `tests/`: testes unitários, integração e E2E.

## Segurança

- A credencial presente no script legado não foi copiada. Ela deve ser revogada e rotacionada.
- Conteúdo vindo de APIs, arquivos, PDFs e e-mails é tratado como dado não confiável.
- Autorização é aplicada no servidor e no PostgreSQL; ocultar controles na UI não concede segurança.
- Audit logs são append-only para os papéis da aplicação.

## Documentação

- [Blueprint de arquitetura](docs/ARCHITECTURE_BLUEPRINT.md)
- [ADR do monólito modular](docs/adr/0001-modular-monolith-supabase.md)
- [Matriz de permissões](docs/PERMISSION_MATRIX.md)
- [Threat model](docs/THREAT_MODEL.md)
- [Análise do legado](docs/LEGACY_ANALYSIS.md)
- [Sprint 1 — Inventário](docs/SPRINT_1_INVENTORY.md)
- [Sprint 2 — Cadastros comerciais](docs/SPRINT_2_COMMERCIAL.md)
- [Sprint 3 — Precificação](docs/SPRINT_3_PRICING.md)
- [Sprint 4 — Ajustes](docs/SPRINT_4_ADJUSTMENTS.md)
- [Sprint 5 — BillingEngine](docs/SPRINT_5_BILLING_ENGINE.md)
- [Sprint 6 — Cobranças](docs/SPRINT_6_BILLINGS.md)
