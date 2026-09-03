# Controle de liberação

## Evidências locais — 03/09/2026

- Compilação de produção (`npm run build`) concluída.
- Verificação TypeScript (`npm run typecheck`) concluída.
- 168 testes automatizados aprovados, incluindo Administração, SMTP, proporcionalidade, ajustes por serial, prazo fiscal, revisão e segunda via.
- 32 verificações SQL aprovadas em PostgreSQL isolado (PGlite), incluindo versionamento, idempotência, rollback da revisão, permissões da segunda via e fechamento fiscal. Não comprovam concorrência nem aplicação das migrações no Supabase hospedado.
- Administração implementada com listagem paginada de usuários, convite restrito a ADMIN e editor/prévia de template. Persistência do template depende da migração 017; nenhum convite real enviado nesta etapa. A conferência visual autenticada permanece pendente: o navegador abriu a tela de login.
- Template PDF v4: detalhamento com linhas de altura variável e nomes/identificadores completos. Conferidas visualmente sete páginas de amostra sintética com 45 itens, 25 tipos e nomes/seriais longos. Nenhum envio ou registro de boletim real.
- Servidor local iniciado para avaliação em http://localhost:3000/login. Login e saúde responderam HTTP 200; conexão com banco confirmada. Esse acesso depende do computador e do processo local ativos e não representa publicação em produção.
- Carregamento do boletim aceita relações como objetos ou listas, pagina os itens com desempate por ID e bloqueia consultas incompletas ou dados essenciais ausentes. Testes cobrem 1.001 itens e falha na segunda página; não substituem conferência visual do PDF.
- Consulta paginada de ativos da prévia ordenada por ID. Isso estabiliza a ordem, mas não constitui snapshot transacional durante sincronizações concorrentes.
- Histórico de boletins restaurado com status em português e aviso de erro de consulta.
- `/api/health` consulta o banco com limite de cinco segundos, sem retornar dados ou detalhes internos de erro. Responde 200 quando disponível e 503 quando indisponível.

Essas evidências não comprovam homologação de ponta a ponta, disponibilidade da hospedagem nem prontidão para envio real. Nenhum boletim real foi enviado nesta etapa.

## Critérios pendentes para liberação

1. **Fechamento mensal:** homologar competência, empresas/departamentos faturáveis, preços e vigências. Conferir proporcional pela data de entrega (`expiration_date` no Milldesk), ajustes, exclusões e totais.
2. **Documento:** conferir PDF com dados completos, muitas linhas e tipos; garantir que empresa, departamento e competência estejam corretos. Validar versões e prevenção de duplicidade.
3. **E-mail:** configurar o provedor SMTP já implementado, validar remetente e destinatários, testar entrega controlada, falhas e reenvio sem duplicidade. Simulação não conta como entrega.
4. **Segurança:** validar permissões por perfil e isolamento de dados, inclusive acesso direto às APIs, documentos e funções do banco. Garantir que segredos permaneçam apenas no servidor.
5. **Operação:** definir hospedagem, domínio HTTPS e URLs de autenticação/recuperação; testar backup e restauração; configurar monitoramento, responsáveis e procedimento de reversão.

## Sequência de publicação

- Publicar primeiro em homologação com configuração equivalente à produção.
- Executar login, sincronização, prévia, geração, PDF e envio controlado com conferência dos resultados.
- Registrar aprovação comercial e técnica, versão publicada e configuração validada sem incluir segredos.
- Liberar produção com monitoramento ativo e acompanhar o primeiro fechamento.
- Em falha: suspender novos envios e geração, preservar logs/documentos e avaliar reversão da aplicação. Não apagar boletins emitidos nem restaurar banco indiscriminadamente.
