# Runbook — entrega de e-mail inconclusiva

## Quando usar

Use este procedimento quando um agendamento aparecer em Administração com o estado `DELIVERY_UNCONFIRMED`.

Esse estado significa que o provedor aceitou a operação, mas o OneFlow não conseguiu registrar a evidência local. Portanto, o sistema não deve reenviar automaticamente: pode haver uma mensagem já entregue.

## Procedimento seguro

1. Abra Administração → Reconciliação de entregas de e-mail.
2. Confira o BM, destinatários, horário, quantidade de tentativas e motivo registrado.
3. Consulte a caixa de saída do provedor/SMTP e a caixa de entrada do destinatário, incluindo spam e quarentena corporativa.
4. Confirme se o PDF e o link da planilha existem e se a planilha pertence à conta Google correta.
5. Registre a decisão no canal operacional da Servicia, mantendo o identificador do BM e o horário da verificação.

## Não fazer

- Não disparar novamente pelo cron ou por alteração manual direta no banco.
- Não marcar a entrega como confirmada apenas porque o provedor respondeu sem erro.
- Não alterar o status do BM ou da competência para contornar a pendência.

## Escalonamento

Se não houver evidência de entrega, preserve o estado inconclusivo e encaminhe o caso para reconciliação técnica. Qualquer reenvio deve ser uma decisão explícita, idempotente e auditável, depois de confirmar que a mensagem original não foi entregue.
