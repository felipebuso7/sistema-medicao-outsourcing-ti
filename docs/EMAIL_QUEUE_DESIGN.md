# Fila avançada de envio de BMs — especificação

## Objetivo

Processar cada BM como um trabalho independente, com progresso observável, retentativa segura e sem duplicidade de e-mail ou planilha.

## Estados

- `PENDING`: aguardando processamento.
- `PROCESSING`: trabalho reservado por um worker.
- `RETRYING`: falha transitória com próxima tentativa agendada.
- `SENT`: envio confirmado e evidência registrada.
- `DELIVERY_UNCONFIRMED`: provedor aceitou, mas a evidência local não foi registrada; não reenviar automaticamente.
- `DEAD_LETTER`: limite de tentativas atingido ou falha que exige intervenção.
- `CANCELLED`: cancelado por encerramento ou decisão operacional.

## Regras de segurança

1. A reserva do trabalho deve ser atômica e condicionada ao estado `PENDING`/`RETRYING`.
2. Cada trabalho mantém uma chave idempotente por BM e versão do PDF.
3. A criação da planilha, envio do e-mail e registro da evidência devem ser etapas separadas.
4. Falha após aceite do provedor nunca deve retornar automaticamente para `PENDING`.
5. Uma retentativa só pode ocorrer depois de confirmar que não existe `email_log` de sucesso para a mesma chave.
6. `DEAD_LETTER` exige ação explícita de usuário autorizado e motivo auditável.

## Backoff inicial

Tentativas transitórias: 1, 5, 15 e 60 minutos, com limite configurável. O limite deve ser validado antes de qualquer mudança em produção.

## Observabilidade

Cada trabalho deve expor BM, competência, tentativa, próxima tentativa, duração, provedor, `provider_message_id`, erro resumido e `X-Request-Id`.

## Rollout

1. Criar migração e testes sem alterar trabalhos existentes.
2. Executar em modo somente leitura para comparar a fila atual.
3. Ativar para uma competência controlada.
4. Comparar contagem de BMs, e-mails, planilhas e evidências.
5. Expandir somente após aprovação operacional.
