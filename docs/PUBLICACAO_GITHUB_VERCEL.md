# Entrega web: GitHub, Vercel e e-mails

Requisito confirmado: ao concluir o fluxo mensal, versionar no GitHub e publicar na Vercel. O ambiente online deverá enviar BMs, reenvios/segunda via e autorização de faturamento com anexos. Nenhum desses envios pode ser considerado entregue apenas por simulação.

## Estado atual

- O código está preparado para versionamento local; nenhum repositório remoto foi criado nesta etapa.
- Não há publicação Vercel confirmada.
- Os provedores SMTP e Resend API estão implementados com anexos e identificador idempotente. `EMAIL_MODE=dry-run` permanece como padrão até a homologação de uma credencial e de um domínio remetente.
- As migrações de revisão, segunda via e fechamento fiscal estão preparadas e cobertas pelos testes locais, mas a aplicação delas no Supabase hospedado ainda precisa ser confirmada.

## 1. Preparar GitHub

- Preferir repositório privado da organização; confirmar proprietário e nome antes de criar.
- Revisar arquivos antes do primeiro commit, inclusive scripts antigos e URLs Milldesk que podem conter credenciais no caminho.
- Não adicionar `.env`, variantes de ambiente, `.vercel`, logs, backups, PDFs reais/de teste ou exportações de inventário. O `.gitignore` reduz o risco, mas não substitui a revisão de segredos dentro do código.
- Versionar `.env.example` apenas com exemplos sem credenciais e manter `pnpm-lock.yaml`.
- Executar instalação limpa, testes, lint e build antes de publicar a versão. Homologar também as migrações em banco de teste.
- Se algum segredo já tiver sido publicado, removê-lo do arquivo não basta: revogar/rotacionar e tratar o histórico.

## 2. Homologar na Vercel

- Importar o repositório GitHub como projeto Next.js, usando a pasta que contém `package.json` como raiz.
- Manter execução com servidor: não usar exportação estática, pois autenticação, geração e envio dependem do backend.
- Usar `pnpm-lock.yaml` e validar instalação com lockfile congelado no ambiente da Vercel; não presumir que o build local comprova isso.
- Configurar separadamente Preview e Production. Preview deve usar banco de homologação e envio simulado, sem destinatários reais.
- Definir `APP_URL` com o endereço HTTPS definitivo e revisar URLs de redirecionamento, convite e recuperação no Supabase Auth. O endereço de produção não deve apontar para localhost.
- Configurar `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` como valores públicos. `SUPABASE_SECRET_KEY` e as credenciais/URL Milldesk devem permanecer exclusivamente no servidor, sem prefixo `NEXT_PUBLIC_`.
- Testar autenticação, inventário completo, geração, PDF, download e `/api/health` no ambiente publicado. Validar limites de execução e tamanho para sincronizações e lotes grandes.
- Manter PDFs no armazenamento persistente privado; não depender do disco local da função para arquivos definitivos.

## 3. Habilitar e-mails reais

- Definir serviço e remetente; configurar segredo no ambiente do servidor, nunca no GitHub nem em mensagens.
- Opção SMTP: configurar `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` e `SMTP_FROM` somente na Vercel; validar uma entrega controlada antes de mudar `EMAIL_MODE` para `smtp`.
- Opção Resend API: verificar um domínio próprio, configurar `RESEND_API_KEY` com permissão apenas de envio e `RESEND_FROM`; depois mudar `EMAIL_MODE` para `resend` e executar o teste administrativo.
- Para rastrear entrega e devoluções no Resend, cadastrar o endpoint `https://sistema-medicao-outsourcing-ti.vercel.app/api/webhooks/resend` para os eventos de e-mail e salvar o segredo de assinatura como `RESEND_WEBHOOK_SECRET` na Vercel. O endpoint valida a assinatura sobre o corpo bruto e rejeita replays pelo `svix-id`.
- Validar domínio/remetente e configurações de autenticação de e-mail exigidas pelo serviço escolhido.
- Homologar envio controlado com PDF, destinatários, CC/BCC, falhas, repetição de requisição, idempotência e falha de registro após aceitação pelo provedor.
- Diferenciar aceitação pelo provedor de entrega efetiva; registrar rejeições/retornos conforme os recursos do serviço.
- Envio inicial: BM revisado e documento atual. Segunda via: mesmo documento, nova evidência de envio, sem recálculo. Correção: nova versão aprovada para envio, com vínculo à anterior.
- Fiscal: consolidado por empresa e obra/departamento, anexo e autorização explícita; encerrar competência somente após a operação registrada, sem confundir autorização com emissão de nota.
- Não disparar e-mails automaticamente no build, deploy ou abertura de página.

## Critério de liberação

Somente considerar concluído após o ciclo completo homologado: inventário → BM gravado → PDF → envio → contestação → revisão → reenvio → liberação fiscal → anexo enviado → competência encerrada. Confirmar regra dos três dias, permissões, backup/restauração, monitoramento e reversão.

Referências oficiais consultadas:
- https://vercel.com/docs/git
- https://vercel.com/docs/environment-variables
