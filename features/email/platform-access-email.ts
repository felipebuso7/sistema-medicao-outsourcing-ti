import { SERVICIA_EMAIL_SIGNATURE } from "./email-provider";

type AccessEmailInput={name:string;actionUrl:string;kind:"invite"|"recovery"};
export function buildPlatformAccessEmail({name,actionUrl,kind}:AccessEmailInput){
 const invite=kind==="invite";
 const subject=invite?"Convite de acesso — OneFlow Gestão de Outsourcing | Servicia":"Redefinição de senha — OneFlow Gestão de Outsourcing | Servicia";
 const text=`Olá, ${name},

${invite?"Você foi convidado(a) para acessar a OneFlow Gestão de Outsourcing, plataforma da Servicia.":"Recebemos uma solicitação para redefinir sua senha de acesso à OneFlow Gestão de Outsourcing, plataforma da Servicia."}

Para ${invite?"ativar seu acesso e definir sua senha":"criar uma nova senha"}, acesse o link seguro abaixo:

${actionUrl}

${invite?"Após definir a senha, você poderá acessar a plataforma conforme o perfil liberado para seu usuário.":"Se você não solicitou esta alteração, ignore esta mensagem."}

Atenciosamente,
${SERVICIA_EMAIL_SIGNATURE}`;
 const escape=(value:string)=>value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;");
 const action=escape(actionUrl), recipient=escape(name);
 const intro=invite?"Você foi convidado(a) para acessar a <strong>OneFlow Gestão de Outsourcing</strong>, plataforma da Servicia.":"Recebemos uma solicitação para redefinir sua senha de acesso à <strong>OneFlow Gestão de Outsourcing</strong>, plataforma da Servicia.";
 const instruction=invite?"Ativar meu acesso e definir senha":"Criar nova senha";
 const notice=invite?"Após definir a senha, você poderá acessar a plataforma conforme o perfil liberado para seu usuário.":"Se você não solicitou esta alteração, ignore esta mensagem.";
 const logoUrl=`${new URL(actionUrl).origin}/images/oneflow-logo-color.png`;
 const html=`<div style="font-family:Arial,Helvetica,sans-serif;color:#0c2c3d;font-size:14px;line-height:1.55;max-width:560px"><p>Olá, ${recipient},</p><p>${intro}</p><p>Para ${instruction.toLocaleLowerCase("pt-BR")}, use o botão seguro abaixo:</p><p style="margin:24px 0"><a href="${action}" style="display:inline-block;background:#0c2c3d;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:7px">${instruction}</a></p><p style="word-break:break-all;color:#475569;font-size:12px">Se o botão não abrir, copie este link no navegador:<br><a href="${action}" style="color:#0c2c3d">${action}</a></p><p>${notice}</p><p>Atenciosamente,<br><strong>OneFlow Gestão de Outsourcing</strong><br><span style="font-size:12px">Servicia Facilities Services</span></p><div style="margin-top:24px;padding-top:14px;border-top:2px solid #ef762f"><img src="${logoUrl}" width="132" alt="OneFlow" style="display:block;width:132px;height:auto;border:0"/></div></div>`;
 return {subject,text,html};
}
