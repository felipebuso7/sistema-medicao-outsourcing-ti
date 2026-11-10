# Auditoria de UX/UI — GINTEGRAL / OneFlow

## Escopo e evidência

Auditoria estática do repositório, componentes e rotas protegidas, complementada por pareceres independentes de arquitetura de informação, UI/Material e frontend/QA. A abertura visual da rota autenticada publicada não foi concluída nesta sessão por timeout do Chrome/CDP; portanto, achados visuais de runtime são hipóteses apoiadas no código, não observações de usuário.

## Matriz priorizada

| Rota / jornada | Perfis | Problema confirmado ou hipótese | Gravidade | Proposta | Critério de aceite |
|---|---|---|---|---|---|
| `/cobrancas` → central → detalhe → envio | TI_BILLING, ADMIN | Jornada crítica concentra tabela, filtros, ações e erros; padrões variam por componente | P0 | Tabela corporativa, contexto de competência, estados e ações agrupadas | Operador identifica competência, status e próxima ação sem rolagem exploratória |
| `/fiscal` | FISCAL, ADMIN | Reconciliação existe, mas densidade e ações críticas exigem hierarquia uniforme | P0 | Resumo fixo, divergência destacada, ação primária única | Lote só é enviado após leitura clara da reconciliação |
| `/inventario` | TI_VIEWER, TI_BILLING | Tabelas densas e navegação móvel dependente de overflow | P1 | Filtros persistentes, colunas prioritárias e estados vazios | Busca por serial/departamento funciona em desktop e tablet |
| `/ajustes` | TI_BILLING, ADMIN | Formulário extenso e alto risco de destino incorreto | P1 | Seções progressivas, destino financeiro destacado e resumo antes de salvar | Usuário confirma empresa/obra antes do lançamento |
| `/administracao` | ADMIN, OWNER | Muitas configurações heterogêneas na mesma página | P1 | Abas/seções por tarefa e alertas operacionais no topo | Admin encontra Google, e-mail, usuários e suspensão sem percorrer página inteira |
| `/cadastros`, `/precificacao` | ADMIN, TI_BILLING | Estruturas comerciais e contratos com densidade elevada | P1 | Subnavegação por contexto e formulários reutilizáveis | Alterar ciclo, contrato ou preço preserva contexto da empresa |
| `/rescisao` | ADMIN, TI_BILLING | Fluxo temporal ainda separado da futura regra financeira | P2 | Linha do tempo, seleção em lote e aviso explícito de prévia | Nenhuma simulação altera cobrança ou inventário |
| `/dashboard` | Todos | Ações frequentes e pendências precisam de prioridade por perfil | P1 | Cards de tarefa, não apenas métricas | Usuário chega ao próximo trabalho em até um clique |

## Direção visual

- Superfície clara, navegação em `surface-container`, texto em `on-surface` e ações em papéis semânticos; evitar hexadecimais espalhados.
- Tipografia baseada nos papéis M3: display/headline/title/label/body, com números tabulares em métricas financeiras.
- Foco visível global, alvos de interação mínimos de 44px em touch e estados de loading/error/empty consistentes.
- Oneflow/Servicia preservados como identidade; Material 3 usado como sistema de composição, não como troca de marca.
- Não introduzir segunda biblioteca: manter Tailwind e criar componentes/token layer compatível.

## Componentes a consolidar

`Button`, `IconButton`, `Field`, `Select`, `Alert`, `StatusChip`, `DataTable`, `FilterBar`, `EmptyState`, `LoadingState`, `ConfirmDialog`, `PageHeader`, `Breadcrumbs` e `MetricCard`.

## Primeira implementação entregue

- Menu móvel no shell protegido.
- Tokens semânticos de superfície, outline, foco e estados.
- `:focus-visible` global para teclado.
- Atualização do teste administrativo para validar o novo teste real de escrita Google.
- Cabeçalho contextual reutilizável aplicado à prévia de BM, Central de fechamento e Fiscal.
- Chips semânticos de status aplicados à Central, detalhe do BM e prévia Fiscal.

### Atualização 2026-11-09 — jornada Ajustes

- Cabeçalho compartilhado aplicado à rota `/ajustes`, alinhado à hierarquia usada em BMs e Fiscal.
- Formulário reorganizado em grupos semânticos: identificação do ativo, destino financeiro e tratamento financeiro.
- Destino financeiro destacado para reforçar que o ajuste segue a empresa/obra selecionada, não o vínculo atual do inventário.
- Adicionados `fieldset`/`legend`, descrição associada ao seletor e rótulo acessível do formulário, sem alterar actions ou regras de contabilização.
- Verificação: TypeScript, ESLint da rota/componente e `git diff --check` aprovados; commit `8495104` publicado em `origin/main`.

### Verificação da primeira jornada

- [x] TypeScript.
- [x] Lint dos arquivos alterados sem erros.
- [x] Testes críticos de Fiscal, elegibilidade e health.
- [x] `git diff --check`.
- [ ] Inspeção visual autenticada em desktop/tablet/celular; a sessão Chrome/CDP disponível apresentou timeout.

## Próxima sequência

1. Componentes compartilhados de tabela/filtros e cabeçalho de página.
2. Jornada de BMs, começando por `/cobrancas`.
3. Fiscal e Ajustes.
4. Inventário, Cadastros e Administração.
5. Revisão responsiva autenticada e QA visual por breakpoint.

## Decisões que exigem teste com usuários

- Permanência da barra lateral expandida em telas grandes.
- Agrupamento “Comercial”, “Contratos” e “Cadastros”.
- Densidade ideal das tabelas de BM e Fiscal.
- Nome “GINTEGRAL” versus “OneFlow” na navegação e cabeçalho.

## Atualizações transversais posteriores

- `PageHeader` recebeu `aria-label` contextual (`5dad73f`).
- `BillingStatusChip` passou a expor o estado via `aria-label`, sem depender apenas de cor (`c3ff239`).
- `EmptyState` passou a anunciar mudanças com `role="status"` e `aria-live="polite"` (`8fac5c7`).
