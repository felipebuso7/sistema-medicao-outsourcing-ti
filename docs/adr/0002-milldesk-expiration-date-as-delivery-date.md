# ADR 0002 - `expiration_date` do Milldesk como data de entrega

## Status

Aceita em 31/08/2026.

## Contexto

O contrato legado da API Milldesk nomeia o campo como `expiration_date`. Na operação da Servicia, esse campo é preenchido com a data em que notebook, monitor, celular ou outro equipamento é entregue ao colaborador. Não existe outro campo disponível nessa fonte para a data de entrega.

## Decisão

O sistema interpreta `expiration_date` como a data oficial de entrega (`delivered_at`) para os ativos importados do Milldesk.

Essa data determina o início faturável dentro da competência:

- entrega anterior ou no primeiro dia da competência: mês integral;
- entrega durante a competência: cobrança proporcional, incluindo o dia da entrega;
- entrega posterior ao fim da competência: nenhuma cobrança no período.

O valor normalizado também permanece em `source_expiration_date` para rastreabilidade do payload original.

## Consequências

- Um valor ausente ou inválido bloqueia a cobrança do ativo e gera pendência de conciliação.
- Alterações posteriores no Milldesk não modificam boletins já gerados, pois a cobrança conserva um snapshot da data utilizada.
- O nome técnico do campo externo não deve ser reinterpretado como término de garantia sem uma mudança formal desta decisão.
