# Fluxo mensal solicitado

## Objetivo operacional

Atualizar inventário Milldesk → calcular prévia mensal por obra/departamento → confirmar e gravar BM → gerar PDF e enviar aos responsáveis cadastrados → tratar contestações com nova versão, recálculo e reenvio → liberar faturamento no Fiscal → consolidar empresas e departamentos, enviar autorização com boletim de faturamento anexo → encerrar competência.

Repetir nas próximas competências. Segunda via deve reutilizar o documento emitido, registrar novo envio e não recalcular nem alterar a versão.

## Confirmado nesta revisão

- Cobertura automatizada ampliada para 107 testes: oito novos testes da ação de geração cobrem centavos, permissão, pendências, destinatário, duplicidade, falhas e atualização do histórico. Usam banco simulado; não comprovam persistência nem rollback no Supabase.

- O banco consultado tinha zero boletins, itens, documentos, registros de e-mail e lotes fiscais. Não foi identificada a causa exata de nenhuma tentativa anterior de geração.
- Adaptador SMTP real implementado com TLS obrigatório quando não usa porta segura, autenticação, PDF anexo e identificador idempotente. Continua em `dry-run` até configurar e homologar remetente/credenciais; nenhum e-mail real foi enviado.
- Menu unificado de boletins com entrada pelo histórico e ação de início do fechamento; Mudanças ocultado, módulo preservado.
- Geração revalida o histórico e oferece link para ele; falha parcial orienta conferir os departamentos já concluídos. Conflito de unicidade só conta como existente se houver BM ativo confirmado para o escopo.
- “Pausar BM para correção” atua somente sobre o BM da obra/departamento contestado, registra o motivo e o retira do fluxo fiscal. Os demais BMs continuam normalmente. A pausa não recalcula valores e não envia e-mails.

## Pendências obrigatórias

### Preparação da revisão — 03/09/2026

- Migração `202609030016_billing_revision.sql` executada em PostgreSQL isolado (PGlite), NÃO aplicada ao Supabase. Corrigida ambiguidade de `billing_id` encontrada na execução. Requer homologação hospedada e de concorrência antes da liberação.
- Função proposta: bloqueio de competência/versão, chave idempotente, retenção dos ajustes anteriores, criação vinculada à versão anterior e evento com motivo. A versão original deixa de ser ativa sem apagar itens, PDFs, destinatários ou evidências de envio.
- Validação `prepareRevisionAdjustments` conectada ao formulário “Criar versão corrigida” do BM contestado. A prévia incorpora ajustes consumidos antes de executar o motor financeiro, preservando limites de crédito/desconto; exige confirmação e não envia e-mail automaticamente.
- Critérios de homologação no banco: sucesso com ajuste previamente consumido; repetição da mesma chave; mesma chave com payload distinto; duas revisões concorrentes; falha ao inserir item deve restaurar versão ativa e consumo dos ajustes; período encerrado; ator não autorizado; ajuste omitido/alterado; bloqueio de aprovação/envio da versão substituída.
- Após homologação: conectar prévia exclusiva do departamento, confirmação pelo operador, retorno ao novo BM e geração/revisão do PDF. Não enviar automaticamente.

### Entrega ainda necessária

- Administração: listagem paginada e convite com definição de senha pelo usuário implementados; editor de template BM com prévia, validação de variáveis e controle de versão implementado. Migração `202609030017_email_templates.sql` testada isoladamente, ainda não aplicada ao Supabase. Editor permanece bloqueado quando a tabela não existe. Convites não foram disparados em testes e o redirecionamento precisa ser validado no Supabase Auth.
- Evidências atualizadas: 137 testes de aplicação e 16 verificações SQL isoladas (`scripts/qa-database.mjs`). SQL cobre preservação de ajuste consumido, idempotência, rollback e versionamento/auditoria do template; não comprova transações concorrentes nem o fluxo hospedado completo.

- Reproduzir e homologar geração transacional em ambiente de testes, incluindo persistência, duplicidade e falha entre departamentos.
- Aplicar a migração 016 ao Supabase e homologar a nova versão recalculada de BM contestado. O código e a transação estão implementados; tentativas de aplicação pelo Prisma não atingiram o PostgreSQL porque a fonte Prisma local é SQLite. Nenhum BM real foi criado nessas tentativas.
- Configurar serviço/remetente e credenciais SMTP no servidor e homologar envio controlado. Segunda via foi implementada reutilizando o PDF atual, com idempotência, novo log e evento sem recalcular; depende da migração 019 no Supabase. Em confirmação do provedor seguida de falha local, bloquear repetição até conferir o log.
- Regra adotada: três dias corridos (72 horas) desde o último envio real confirmado da versão ativa. Segunda via real reinicia o prazo; simulações não contam. Após o prazo, a liberação para o Fiscal é manual, exige confirmação de ausência de contestação e gera evento auditável.
- Fiscal: versões ativas aprovadas são consolidadas em lote imutável; o XLSX é gerado e anexado ao envio. O encerramento preparado na migração 020 impede fechamento com pendências, marca os BMs do lote como faturados e registra evidência sem confundir autorização para faturar com emissão de nota fiscal.
- Validar o ciclo completo, permissões e logs antes de go-live.
