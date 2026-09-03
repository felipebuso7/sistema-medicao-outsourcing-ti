# Sprint 2 — Cadastros e vínculos comerciais

## Entregue

- Empresas com código único, documento normalizado, status e habilitação de cobrança.
- Obras, departamentos, projetos e outras unidades vinculadas obrigatoriamente a uma empresa.
- Constraint composta que impede associar um ativo ou mapeamento a uma unidade de outra empresa.
- Responsáveis TO/CC/BCC com e-mail normalizado e preferências separadas para medição e fatura.
- Regras de mapeamento para empresa e unidade, mantendo `source_company_name` e `source_department_name` intactos.
- Aplicação server-side do mapeamento aos ativos correspondentes.
- Descoberta no banco dos textos de origem ainda não mapeados.
- Auditoria automática de insert/update nas quatro entidades comerciais.
- RLS de leitura por papel e mutação restrita a `ADMIN`/`TI_BILLING`.

## Invariantes

- Cadastros que participam do histórico não possuem exclusão física para papéis da aplicação.
- `created_by` das regras de mapeamento é imutável.
- Um texto normalizado possui no máximo um mapeamento ativo/cadastrado por campo.
- Mapeamento de empresa limpa unidade anterior; mapeamento de unidade grava empresa e unidade de forma coerente.
- Os textos originais importados nunca são sobrescritos.

## Pendências externas

- Aplicar migrations e executar testes reais de RLS.
- Homologar os nomes de empresa/departamento vindos de uma amostra Milldesk.
- Definir política operacional para fusão de cadastros duplicados; nenhuma fusão automática foi implementada.
