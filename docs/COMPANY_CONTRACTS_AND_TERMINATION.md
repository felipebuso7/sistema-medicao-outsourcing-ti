# Contratos por empresa e rescisão antecipada

## Escopo desta fundação

Esta etapa cria somente o modelo de dados e a trilha de auditoria. Não envia e-mails, não altera preços, não cria ajustes, não muda BMs e não recalcula o faturamento.

## Regra confirmada

O término do contrato da empresa é o limite de cobrança para todos os seus ativos. Um ativo entregue no mês 10 de um contrato de 30 meses poderá ter, no máximo, 20 meses de cobrança antes do término do contrato.

## Dados armazenados por contrato

- Vigência, prazo contratado e situação;
- índice e data-base de reajuste;
- antecedência do alerta de renovação;
- política de rescisão selecionada;
- percentual ou valor fixo, quando aplicável;
- histórico de eventos de notificação, com idempotência;
- simulações e itens com snapshots financeiros.

## Linha do tempo da rescisão

O motor de simulação já separa fatos temporais da política financeira: dias totais do contrato, dias antes da entrega do ativo, dias efetivos de uso e saldo de dias no momento da devolução. Isso impede que um ativo entregue tardiamente seja tratado como se tivesse utilizado toda a vigência. Nenhum valor de multa é calculado enquanto a fórmula e a regra de mês parcial não forem aprovadas.

## Decisões pendentes antes do cálculo entrar em operação

1. Fórmula padrão da multa por rescisão e suas exceções contratuais.
2. Tratamento de mês parcial: pró-rata diário, arredondamento para cima ou para baixo.
3. Tratamento de crédito maior que o próximo BM: saldo credor, documento próprio ou compensação futura.
4. Processo de aprovação que transforma uma simulação em cobrança.

## Destinatários de alertas

Cada contrato pode guardar uma lista própria de e-mails, validada pelo sistema. A lista ainda não dispara nada: ela será usada somente depois da homologação do modelo de mensagem e da rotina diária de alertas. A ausência de destinatários bloqueia o futuro envio, em vez de enviar para alguém presumido.

## Próxima fase

Após as regras acima serem aprovadas: cadastro operacional do contrato, agenda diária de alertas, histórico de reajustes, simulador por ativo, relatório PDF/Sheets e testes de ponta a ponta sem tocar em competências fechadas.
