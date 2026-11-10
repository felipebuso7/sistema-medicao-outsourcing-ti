# OneFlow — Plano Mestre Técnico e Operacional

Versão: 1.0  
Data: 09/11/2026  
Escopo: evolução segura do OneFlow sem alterar competências, BMs ou faturamentos já encerrados.

> **Referência de estado atual:** a execução e as evidências posteriores a esta versão são acompanhadas em [`docs/PROJECT_STATUS_20261109.md`](./PROJECT_STATUS_20261109.md). Este Plano Mestre permanece como baseline de escopo e princípios; o documento de status não substitui decisões de negócio nem declara aceites sem verificação.

## 1. Objetivo

Manter o OneFlow como sistema confiável de contabilização de locações, geração de BMs, comunicação com clientes, consolidação fiscal e integração operacional, com rastreabilidade financeira e capacidade de crescimento.

## 2. Estado confirmado

- Banco Supabase em produção com RLS nas tabelas públicas.
- Fluxos de BM e Fiscal usam snapshots, idempotência, auditoria e funções transacionais.
- Ajustes financeiros são vinculados ao destino escolhido e considerados na reconciliação fiscal.
- Google Sheets privados dos BMs e planilha fiscal consolidada estão integrados ao fluxo de e-mail.
- Migrações 047–058 estão registradas no histórico remoto; a migração 056 de rescisão em lote foi aplicada e validada.
- Dependências críticas foram atualizadas; a auditoria restante aponta somente vulnerabilidades moderadas transitivas.
- Alterações de rescisão em lote foram publicadas no commit `95855ea`.

## 3. Princípios não negociáveis

1. Competência fechada é imutável; correção gera versão, nunca sobrescreve histórico.
2. Nenhum envio fiscal ocorre sem reconciliação entre BMs, ajustes e total consolidado.
3. Toda operação repetível precisa de idempotência e evidência de resultado.
4. Segredos ficam apenas no ambiente seguro; nunca em código, documentação ou logs.
5. Migração de banco deve ser aplicada e registrada no mesmo ciclo de mudança.
6. Mudanças de faturamento exigem teste, rollback e validação autenticada antes da produção.

## 4. Fases de execução

### Fase 0 — Controle de mudança e baseline

**Status:** em operação.

- Criar backup lógico e confirmar retenção/PITR do Supabase.
- Registrar commit, migrações, variáveis e versão implantada antes de cada mudança.
- Manter alterações experimentais em branch separada.

**Aceite:** rollback documentado e restauração testada em ambiente não produtivo.

### Fase 1 — Segurança e cadeia de dependências

**Status:** concluída para os controles prioritários; manutenção contínua.

- Manter Next.js, Nodemailer e Zod em versões corrigidas.
- Executar `pnpm audit --prod` em cada release.
- Eliminar gradualmente os alertas moderados transitivos, priorizando pacotes usados para geração de XLSX/PDF.
- Validar cabeçalhos de segurança no domínio oficial: HSTS, nosniff, frame protection, referrer policy e CSP compatível com OAuth/Google.
- Confirmar no painel Supabase as URLs oficiais de Auth/OAuth para `https://oneflow.tec.br`.
- Cabeçalhos HTTP de proteção publicados e verificados no domínio oficial.

**Aceite:** zero vulnerabilidades críticas/altas e login, recuperação e OAuth validados no domínio oficial.

### Fase 2 — Integridade financeira

**Status:** em operação, com reconciliação fiscal ativa.

- Persistir snapshot financeiro por BM: itens, débitos, créditos, descontos, ajustes fora de item e total final.
- Bloquear geração fiscal quando o snapshot não fechar com o lote.
- Criar relatório de reconciliação por competência e por empresa.
- Adicionar testes para roubo/reposição, reparo, devolução antecipada e crédito em departamento diferente do inventário atual.
- A prévia fiscal bloqueia o lote quando a soma dos ativos e dos ajustes não fecha com o total dos BMs.

**Aceite:** nenhum BM aprovado sem reconciliação automática e evidência consultável.

### Fase 3 — Processamento assíncrono

**Status:** proteção de timeout e quarentena de entrega inconclusiva concluídas; fila persistente completa permanece como próxima prioridade.

- Transformar envio em lote em fila persistente, um BM por trabalho.
- Usar estados `PENDING`, `PROCESSING`, `SENT`, `FAILED`, `RETRYING` e `DEAD_LETTER`.
- Aplicar lock/claim atômico, backoff exponencial e limite de tentativas.
- Separar geração de PDF, criação de Sheets, envio SMTP e registro da evidência.
- Exibir progresso e falhas por BM, sem bloquear a tela do operador.
- O cron atual possui margem de segurança de execução e informa trabalhos adiados.
- Quando o provedor aceita a mensagem, mas a evidência local não é registrada, o trabalho entra em `DELIVERY_UNCONFIRMED`, fica visível em Administração e não é reenviado automaticamente.
- A especificação da fila avançada, ainda não ativada, está em `docs/EMAIL_QUEUE_DESIGN.md`.

**Aceite:** lote de 100 BMs processado sem timeout, duplicidade ou perda de evidência.

### Fase 4 — Integração Milldesk e qualidade do inventário

**Status:** funcional; precisa de observabilidade.

- Manter sincronismo diário às 06:00 de Brasília.
- Registrar contagem recebida, inserida, atualizada, desativada e rejeitada.
- Alertar quando a quantidade variar além de limiar configurável.
- Manter ativos ausentes como desativados com histórico, nunca apagados silenciosamente.
- Criar painel de divergências sem empresa/departamento e itens rejeitados.

**Aceite:** toda sincronização possui import ID, resumo, erros e possibilidade de reprocessamento idempotente.

### Fase 5 — Contratos e rescisão

**Status:** prévia temporal em lote publicada; regra financeira pendente de homologação.

- Cadastrar vigência, meses contratados, índice, frequência, data-base, aviso e regra de multa.
- Permitir seleção individual ou em lote de ativos.
- Calcular meses/dias utilizados, saldo contratual e meses não faturáveis.
- Não gerar cobrança enquanto a fórmula comercial não estiver aprovada.
- Após homologação, criar um documento de rescisão separado de BM, com aprovação e auditoria.

**Aceite:** simulação reproduzível, sem alterar inventário, ajuste ou faturamento até aprovação explícita.

### Fase 6 — Observabilidade e operação

**Status:** fundação iniciada; reconciliação de e-mail adicionada e expansão necessária.

- Centralizar logs estruturados com `correlation_id`, competência, BM, lote e provedor.
- Criar alertas para falhas de cron, Milldesk, Google, SMTP, divergência fiscal e fila parada.
- Medir latência de páginas críticas e consultas do banco.
- Criar runbooks para e-mail não recebido, Sheet não criado, BM divergente, sincronismo incompleto e rollback.
- Todas as requisições recebem `X-Request-Id` para correlação de incidentes.
- A Administração lista entregas `DELIVERY_UNCONFIRMED` com BM, destinatários, horário, tentativas e motivo; a revisão ainda é somente informativa para não criar uma falsa confirmação.
- O procedimento operacional desse estado está documentado em `docs/RUNBOOK_EMAIL_DELIVERY_UNCONFIRMED.md`.

**Aceite:** incidente financeiro detectável e rastreável sem consulta manual dispersa em logs.

## 5. Gates antes de cada produção

1. `git diff --check` e revisão dos arquivos alterados.
2. TypeScript, lint e testes automatizados.
3. Auditoria de dependências.
4. Migração aplicada em homologação e registrada.
5. Teste autenticado de geração, envio, fiscal e reconciliação.
6. Verificação de saúde e smoke test sem criar dados financeiros reais.
7. Registro de commit, horário, responsável, resultado e plano de rollback.

## 6. Itens que exigem decisão de negócio

- Fórmula oficial da multa de rescisão.
- Tratamento de arredondamento por item e por dias parciais.
- Política de retenção de PDFs, Sheets e logs.
- Lista oficial de destinatários fiscais e responsáveis por cliente.
- Limite de tentativas e janela de reprocessamento de e-mails.

## 7. Critério de sucesso do plano mestre

O OneFlow será considerado operacionalmente maduro quando uma competência puder ser gerada, revisada, enviada, contestada, liberada ao Fiscal, consolidada e encerrada com reconciliação automática, rastreabilidade completa, recuperação de falhas e nenhuma alteração retroativa silenciosa.
