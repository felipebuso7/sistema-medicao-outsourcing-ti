# Análise do legado

## Materiais confirmados

- Especificação funcional "Sistema de Medição de Outsourcing de TI", 24 páginas.
- Exemplo `B.M_Planejamento (Projeto 72)_20260730.pdf`, 2 páginas.
- Apps Script de importação do inventário Milldesk.
- Apps Script de geração de cobranças, PDF e e-mail.
- Apps Script do consolidado do fiscal.

Não foram fornecidas exportações das planilhas, resposta JSON real da API nem imagem do e-mail. A aplicação usa dados de demonstração até que esses artefatos sejam disponibilizados.

## Fluxo confirmado

1. `listAssets` devolve um array de ativos.
2. O importador substitui o conteúdo da aba `Inventario` e mapeia 17 campos.
3. Somente ativos com status verdadeiro e tipos permitidos são faturados.
4. A cobrança é agrupada por empresa + obra.
5. O preço é resolvido pelo texto exato do tipo na aba `ValoresUnitarios`.
6. Ajustes são associados ao serial e à competência corrente.
7. Uma medição gera resumo por tipo e relatório individual dos ativos.
8. O envio depende de e-mail cadastrado para empresa + obra.
9. Empresa + obra já emitida no mês é bloqueada.
10. O consolidado do fiscal agrupa projeto, centro de custo e item.

## Regras migradas

| Legado | MVP |
|---|---|
| Status booleano | `Asset.status = ACTIVE` |
| Lista fixa de tipos | catálogo com regra de correspondência |
| Preço por texto exato | preço vigente com escopo e prioridade |
| `SUBSTITUICAO` | `REPLACEMENT`: substitui o valor recorrente |
| `DEBITO` | `DEBIT`: soma ao valor recorrente |
| `CREDITO` | `CREDIT`: subtrai, sem resultado negativo |
| Empresa + obra + mês | índice único por competência, empresa e unidade |
| PDF no Drive | PDF sob demanda; armazenamento externo fica desacoplado |
| Gmail imediato | registro `dry-run`; envio real desativado |

## Divergências e decisões

- O script usa o mês corrente para cobrança e geração; a especificação exige competência selecionável. O MVP usa `AAAA-MM` explícito.
- O consolidado usa o mês anterior, enquanto o gerador individual usa o mês atual. O MVP usa a mesma competência explícita nos dois fluxos.
- O legado possui índices inconsistentes para o serial: o importador grava serial na coluna 13, mas o gerador lê a coluna 3 (descrição). O MVP usa o campo `serial` tipado.
- O resumo legado calcula o recorrente sem ajustes, mas exibe o total ajustado em outros pontos. O MVP armazena recorrente, ajustes e total separadamente.
- O script contém uma credencial/API key embutida no URL. Ela não foi copiada para o projeto. Toda integração deve usar variáveis de ambiente e leitura somente.
- O Apps Script envia e-mail durante a geração. O MVP separa gerar e enviar para permitir revisão e idempotência.

## Riscos conhecidos

- A semântica real de `enabled`, datas e tipos da API deve ser validada com uma resposta JSON anonimizada.
- Não há regra legada comprovada de proporcionalidade por dias; o MVP cobra o mês cheio quando há interseção com a competência.
- O consolidado legado contém nomes de tipos com erros tipográficos. A lista não deve ser tratada como fonte canônica.
