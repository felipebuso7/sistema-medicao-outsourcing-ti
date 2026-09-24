import { SERVICIA_EMAIL_SIGNATURE } from "./email-provider";

type AccessEmailInput={name:string;actionUrl:string;kind:"invite"|"recovery"};
export function buildPlatformAccessEmail({name,actionUrl,kind}:AccessEmailInput){
 const invite=kind==="invite";
 return {subject:invite?"Convite de acesso — Sistema de Medição de Locações | Servicia":"Redefinição de senha — Sistema de Medição de Locações | Servicia",text:`Olá, ${name},

${invite?"Você foi convidado(a) para acessar o Sistema de Medição de Locações da Servicia.":"Recebemos uma solicitação para redefinir sua senha de acesso ao Sistema de Medição de Locações da Servicia."}

Para ${invite?"ativar seu acesso e definir sua senha":"criar uma nova senha"}, acesse o link seguro abaixo:

${actionUrl}

${invite?"Após definir a senha, você poderá acessar a plataforma conforme o perfil liberado para seu usuário.":"Se você não solicitou esta alteração, ignore esta mensagem."}

Atenciosamente,
${SERVICIA_EMAIL_SIGNATURE}`};
}
