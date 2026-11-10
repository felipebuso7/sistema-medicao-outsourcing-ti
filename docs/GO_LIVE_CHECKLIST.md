# OneFlow — Checklist de Go-Live

## Critérios de entrada

- [x] Código versionado e sincronizado com o repositório principal.
- [x] Deploy de produção concluído com status `Ready`.
- [x] TypeScript e testes críticos aprovados.
- [x] Auditoria de dependências sem vulnerabilidades conhecidas.
- [x] Cabeçalhos de segurança verificados no domínio oficial.
- [x] Reconciliação fiscal entre ativos, ajustes e total do lote ativa.
- [x] Entregas de e-mail inconclusivas bloqueadas contra reenvio automático.
- [ ] Variáveis de produção e credenciais de integração confirmadas pelo responsável técnico.
- [ ] Destinatários fiscais confirmados pelo responsável do processo.

## Execução controlada

1. Selecionar uma competência de teste ou operação autorizada.
2. Confirmar sincronização do inventário antes da prévia.
3. Gerar a prévia e conferir quantidade de ativos, ajustes e total.
4. Gerar os BMs por departamento.
5. Validar PDF, planilha e destinatários antes do envio.
6. Enviar os BMs e acompanhar o painel de entregas.
7. Gerar a prévia fiscal e conferir a reconciliação.
8. Encerrar o faturamento somente após a conferência do Fiscal.

## Critérios de abortar

- Divergência entre a soma dos BMs e a prévia fiscal.
- Ajuste ausente ou alocado em empresa/departamento incorreto.
- PDF ou planilha não gerados.
- E-mail sem destinatário, anexo ou link esperado.
- Entrega inconclusiva sem evidência de tratamento.
- Falha de sincronização do inventário.

## Rollback operacional

- Não reabrir competência encerrada sem decisão formal.
- Preservar snapshots e eventos de auditoria.
- Suspender novos envios enquanto o incidente é analisado.
- Registrar BM, competência, horário, erro e evidência observada.
- Reprocessar somente após confirmar idempotência e ausência de entrega anterior.

## Critério de sucesso

Uma competência é considerada concluída quando todos os BMs previstos foram reconciliados, enviados ou explicitamente tratados, o lote fiscal fecha com os ajustes incluídos e o encerramento possui rastreabilidade.
