# ADR 0001 — Monólito modular com Supabase

Status: aceito para Sprint 0  
Data: 28/08/2026

## Contexto

O sistema exige transações financeiras, snapshots, RLS e rastreabilidade. A base anterior usa Prisma/SQLite e não atende à stack ou às garantias de concorrência requeridas.

## Decisão

Adotar Next.js App Router como monólito modular e Supabase PostgreSQL/Auth/Storage. Casos de uso ficam separados da UI; regras financeiras serão funções puras de domínio; operações atômicas críticas serão funções PostgreSQL pequenas e versionadas.

## Consequências

- Transações e constraints permanecem próximas dos dados.
- RLS é uma segunda barreira além da autorização no backend.
- Não há custo operacional de microserviços nesta fase.
- A migração do protótipo será gradual até seus módulos serem substituídos e validados.
- Funções `security definer` exigem `search_path` fixo, grants mínimos e testes específicos.
