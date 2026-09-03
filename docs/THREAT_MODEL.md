# Threat model inicial

## Ativos protegidos

- Tokens da API Milldesk e chaves Supabase server-side.
- Dados pessoais corporativos de colaboradores.
- Preços, ajustes, snapshots, PDFs e planilhas fiscais.
- Identidade do responsável por cálculo, aprovação e envio.

## Fronteiras de confiança

Browser → Next.js → Supabase; Next.js → Milldesk; Next.js → provedor de e-mail; PostgreSQL → Storage. Payloads externos são não confiáveis e devem ser validados antes de persistir ou renderizar.

## Ameaças prioritárias

| Ameaça | Controle inicial |
|---|---|
| IDOR/acesso horizontal | Auth no servidor, RLS e testes negativos |
| Escalada de papel | Papéis em tabela protegida; metadata do usuário não autoriza |
| Segredo no browser/log | Variáveis server-side, redaction e revisão de bundle |
| SQL/object shadowing | Queries parametrizadas; `search_path` vazio em funções privilegiadas |
| Cobrança ou envio duplicado | Constraint, lock e idempotency key |
| Alteração silenciosa | Snapshots imutáveis, eventos de estado e auditoria append-only |
| Arquivo acessível publicamente | Bucket privado, URL assinada curta e hash |
| CSV/XLSX injection | Escapar células iniciadas por `=`, `+`, `-` ou `@` |
| Prompt injection em conteúdo externo | Dados externos nunca controlam ferramentas, permissões ou regras |

## Pendências de hardening

- MFA para perfis privilegiados.
- CSP, rate limits e headers de segurança.
- Retenção e anonimização LGPD.
- Testes automatizados completos das políticas RLS.
- Plano de rotação de segredos e resposta a incidentes.
