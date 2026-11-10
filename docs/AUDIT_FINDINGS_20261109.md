# Auditoria técnica — achados e ações

Data: 09/11/2026  
Escopo: código, migrations, scripts, documentação e histórico Git local.

## Achados confirmados

| Severidade | Achado | Evidência | Impacto | Ação recomendada |
|---|---|---|---|---|
| P0 | Smoke E2E não foi executado nesta sessão | `qa:production` exige Supabase, chave publicável, chave secreta e conta QA | Fluxo BM/Sheets/e-mail/Fiscal ainda não possui evidência recente ponta a ponta | Executar em ambiente QA controlado |
| P0 | Aplicação das migrations no Supabase real não foi confirmada | Apenas arquivos locais e histórico Git estão disponíveis | Código pode divergir do schema remoto | Consultar histórico remoto e registrar snapshot |
| P0 | SMTP não está configurado no ambiente atual | `qa:env` reportou `SMTP_HOST`, `SMTP_USER` e `SMTP_PASSWORD` ausentes | Entrega de e-mail não pode ser validada | Configurar segredo em ambiente seguro e rodar `qa:email` |
| P1 | Cron Milldesk está configurado, mas não há evidência de execução | `vercel.json` contém `0 9 * * *`; logs não foram acessados | Sincronização diária pode estar desativada ou falhando silenciosamente | Conferir logs Vercel e `inventory_imports` |
| P1 | Fila assíncrona avançada está parcialmente documentada/ativada | Código possui claim/retry/quarentena; Plano Mestre ainda marca fila completa como futura | Risco de declarar maturidade sem teste de lote | Atualizar contrato da fila e testar lote de 100 BMs |
| P1 | Auditoria npm não pôde ser repetida | registry respondeu `ENOTFOUND` | Estado atual de vulnerabilidades externas não foi revalidado | Reexecutar em ambiente com acesso ao registry |
| P1 | Tabelas e páginas extensas permanecem condensadas em JSX | Inventário, Fiscal e Cadastros têm grandes blocos inline | Maior custo de manutenção e risco de regressão visual | Decompor por jornada após fechar gates financeiros |

### Correção aplicada durante a auditoria

- O conector Milldesk rejeitava registros legados quando campos opcionais eram omitidos pelo payload. A causa foi confirmada no schema Zod: campos que aceitavam `undefined` não estavam configurados como opcionais/default.
- A correção normaliza os campos ausentes para `null` e preserva a data convencional `2000-01-01` para datas vazias ou inválidas.
- Evidência: teste específico do provider passou 4/4; suíte completa passou 48/48 arquivos e 229/229 testes.
- Commits: `803fede` e `082eaba`.

## Hipóteses que exigem teste antes de correção

- O vínculo Milldesk → empresa/departamento pode ser sensível a diferenças de caixa/espaços em alguns caminhos de atualização; validar com fixture de nomes equivalentes antes de alterar a sincronização.
- As lacunas numéricas entre migrations podem ser históricas e intencionais; não criar migrations “preenchendo” números sem confirmar o histórico remoto.
- A configuração do cron em UTC equivale a 06:00 em Brasília apenas sob o fuso atual; confirmar política de horário de verão e timezone operacional da Vercel.

## Itens auditados sem evidência de defeito

- Não foram encontrados `TODO`, `FIXME` ou `HACK` críticos em rotas de negócio; ocorrências localizadas são comentários/documentação ou `console` de scripts operacionais.
- O código possui proteção de idempotência, snapshots, reconciliação fiscal e cleanup compensatório conforme commits recentes.
- O branch `main` está limpo e sincronizado com `origin/main` ao final da auditoria.
- Foram executados 30 testes de domínio relacionados a Ajustes, motor de cobrança e prévia (`4 + 15 + 11`), todos aprovados. O Vitest exibiu apenas um timeout ao encerrar o processo interno após os testes, sem falha nos casos executados.
- O build de produção do Next.js compilou com sucesso em duas tentativas após limpeza do `.next`; a etapa final de geração/resumo de rotas não foi observada porque o ambiente encerrou a execução durante a validação TypeScript. Não há erro de compilação confirmado.

## Ordem recomendada

1. P0: migrations remotas, readiness e smoke autenticado.
2. P0: validar reconciliação incluindo ajustes e link do Google Sheets nos e-mails.
3. P1: confirmar cron Milldesk e SMTP.
4. P1: teste de lote da fila assíncrona.
5. P1/P2: decomposição de páginas e expansão do design system.

## Bloqueio de fechamento identificado em 10/11/2026

- A prévia de BM exibiu `INVALID_PRICE_PERIOD` para 129 ocorrências.
- A regra atual bloqueia corretamente quando há mais de uma política de preço válida na competência ou quando uma política não cobre todo o período.
- A tela de Precificação passou a listar os tipos com múltiplas políticas válidas hoje, tornando o saneamento operacional possível sem liberar cálculo ambíguo (`a06766d`).
- O alerta não prova, sozinho, se todas as 129 ocorrências são sobreposição ou vigência parcial; a confirmação depende da consulta dos dados comerciais na competência específica.
