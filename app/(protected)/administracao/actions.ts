"use server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { APP_ROLES, type UserContext } from "@/types/auth";
import { templateSchema } from "@/features/email/template";
import { getEmailConfiguration, getEmailProvider } from "@/features/email/email-provider";
import { buildPlatformAccessEmail } from "@/features/email/platform-access-email";
import { googleAccessToken, googleSheetDeliveryMessage } from "@/lib/google/sheets";

export type AdminState = { error?: string; success?: string; version?: number };
const userSchema=z.object({userId:z.string().uuid(),name:z.string().trim().min(2).max(160),email:z.string().trim().email(),role:z.enum(APP_ROLES)});
const recipientList = z.string().trim().max(4000).transform(value => [...new Set(value.split(/[,;\n]/).map(item => item.trim().toLowerCase()).filter(Boolean))]).refine(values => values.every(value => z.string().email().safeParse(value).success), "Informe somente e-mails válidos.");
const canAdminister = (actor: UserContext | null): actor is UserContext => Boolean(actor?.roles.some((role) => role === "ADMIN" || role === "OWNER"));
async function ownerTargetError(userId: string) {
  const result = await createAdminClient().from("user_roles").select("role").eq("user_id", userId);
  if (result.error) return "Não foi possível verificar a proteção do usuário. Atualize a página e tente novamente.";
  return result.data?.some((row) => row.role === "OWNER") ? "A conta OWNER é protegida e não pode ser alterada, bloqueada, excluída nem ter a senha redefinida pela administração." : null;
}
export async function updatePlatformUser(_:AdminState,data:FormData):Promise<AdminState>{const actor=await getCurrentUser();const parsed=userSchema.safeParse({userId:data.get("userId"),name:data.get("name"),email:data.get("email"),role:data.get("role")});if(!canAdminister(actor))return{error:"Acesso exclusivo de administradores."};if(!parsed.success)return{error:"Revise nome, e-mail e perfil."};const protectedTarget=await ownerTargetError(parsed.data.userId);if(protectedTarget)return{error:protectedTarget};const admin=createAdminClient();const updated=await admin.auth.admin.updateUserById(parsed.data.userId,{email:parsed.data.email,user_metadata:{full_name:parsed.data.name}});if(updated.error)return{error:"Não foi possível atualizar o usuário."};const profile=await admin.from("profiles").update({full_name:parsed.data.name}).eq("id",parsed.data.userId);const roles=await admin.from("user_roles").delete().eq("user_id",parsed.data.userId);const grant=await admin.from("user_roles").insert({user_id:parsed.data.userId,role:parsed.data.role,granted_by:actor.id});if(profile.error||roles.error||grant.error)return{error:"Usuário atualizado parcialmente. Revise o perfil e as permissões."};await admin.from("audit_logs").insert({user_id:actor.id,action:"USER_UPDATED",entity_type:"profiles",entity_id:parsed.data.userId,metadata:{email:parsed.data.email,role:parsed.data.role}});revalidatePath("/administracao");return{success:"Usuário atualizado."};}
export async function togglePlatformUser(_:AdminState,data:FormData):Promise<AdminState>{const actor=await getCurrentUser();const parsed=z.object({userId:z.string().uuid(),active:z.enum(["true","false"])}).safeParse({userId:data.get("userId"),active:data.get("active")});if(!canAdminister(actor))return{error:"Acesso exclusivo de administradores."};if(!parsed.success||parsed.data.userId===actor.id)return{error:"Não é permitido bloquear a própria conta."};const protectedTarget=await ownerTargetError(parsed.data.userId);if(protectedTarget)return{error:protectedTarget};const active=parsed.data.active==="true";const result=await createAdminClient().from("profiles").update({active}).eq("id",parsed.data.userId);if(result.error)return{error:"Não foi possível alterar o bloqueio."};revalidatePath("/administracao");return{success:active?"Usuário desbloqueado.":"Usuário bloqueado."};}
export async function deletePlatformUser(_:AdminState,data:FormData):Promise<AdminState>{const actor=await getCurrentUser();const id=z.string().uuid().safeParse(data.get("userId"));if(!canAdminister(actor))return{error:"Acesso exclusivo de administradores."};if(!id.success||id.data===actor.id)return{error:"Não é permitido excluir a própria conta."};const protectedTarget=await ownerTargetError(id.data);if(protectedTarget)return{error:protectedTarget};const admin=createAdminClient();const deleted=await admin.auth.admin.deleteUser(id.data);if(deleted.error)return{error:"Não foi possível excluir o usuário."};await admin.from("audit_logs").insert({user_id:actor.id,action:"USER_DELETED",entity_type:"profiles",entity_id:id.data});revalidatePath("/administracao");return{success:"Usuário excluído."};}
export async function uploadDocumentLogo(_: AdminState, data: FormData): Promise<AdminState> {
  const actor = await getCurrentUser();
  if (!canAdminister(actor)) return { error: "Acesso exclusivo de administradores." };
  const file = data.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Selecione o arquivo PNG do logo." };
  if (file.type !== "image/png") return { error: "Use um arquivo PNG, de preferência com fundo transparente." };
  if (file.size > 2 * 1024 * 1024) return { error: "O logo deve ter no máximo 2 MB." };
  const admin = createAdminClient();
  const uploaded = await admin.storage.from("branding-assets").upload("document-logo.png", new Uint8Array(await file.arrayBuffer()), { contentType: "image/png", upsert: true });
  if (uploaded.error) return { error: "Não foi possível salvar o logo. Confirme se a configuração de branding está aplicada." };
  await admin.from("audit_logs").insert({ user_id: actor.id, action: "DOCUMENT_LOGO_UPDATED", entity_type: "document_branding", metadata: { filename: file.name, size: file.size } });
  revalidatePath("/administracao");
  return { success: "Logo institucional atualizado. Ele será aplicado aos próximos PDFs de BM e faturamento fiscal; documentos já emitidos permanecem inalterados." };
}
export async function saveBmTemplate(_: AdminState, data: FormData): Promise<AdminState> {
  const actor = await getCurrentUser();
  if (!canAdminister(actor)) return { error: "Acesso exclusivo de administradores." };
  const parsed = templateSchema.safeParse({ subject: data.get("subject"), body: data.get("body") });
  const version = z.coerce.number().int().min(0).safeParse(data.get("version"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (!version.success) return { error: "Versão inválida. Atualize a página." };
  // BM exposes only values available in the BM builder.
  if (/\{\{quantidade_boletins\}\}/.test(parsed.data.subject + parsed.data.body)) return { error: "A variável {{quantidade_boletins}} não está disponível no template do BM." };
  const client = await createClient();
  const result = await client.rpc("save_bm_email_template", { p_subject: parsed.data.subject, p_body: parsed.data.body, p_expected_version: version.data });
  if (result.error) return { error: result.error.code === "40001" ? "Outro administrador alterou o template. Atualize a página antes de salvar." : "Não foi possível salvar. Verifique se a migração de templates está aplicada." };
  revalidatePath("/administracao");
  return { success: "Template salvo. Será usado nas próximas prévias de e-mail; mensagens já enviadas não foram alteradas.", version: result.data };
}

export async function saveFiscalEmailRecipients(_: AdminState, data: FormData): Promise<AdminState> {
  const actor = await getCurrentUser();
  if (!canAdminister(actor)) return { error: "Acesso exclusivo de administradores." };
  const parsed = z.object({ to: recipientList.refine(value => value.length > 0, "Informe ao menos um destinatário principal."), cc: recipientList }).safeParse({ to: data.get("to") ?? "", cc: data.get("cc") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revise os e-mails fiscais." };
  const result = await createAdminClient().from("fiscal_email_settings").upsert({ singleton: true, to_addresses: parsed.data.to, cc_addresses: parsed.data.cc, updated_by: actor.id, updated_at: new Date().toISOString() }, { onConflict: "singleton" });
  if (result.error) return { error: "Não foi possível salvar os destinatários fiscais. Confirme se a migração de configuração está aplicada." };
  await createAdminClient().from("audit_logs").insert({ user_id: actor.id, action: "FISCAL_EMAIL_RECIPIENTS_UPDATED", entity_type: "fiscal_email_settings", metadata: { to: parsed.data.to, cc: parsed.data.cc } });
  revalidatePath("/administracao"); revalidatePath("/fiscal");
  return { success: "Destinatários fiscais salvos. Eles preencherão automaticamente o próximo faturamento consolidado." };
}

export async function invitePlatformUser(_: AdminState, data: FormData): Promise<AdminState> {
  const actor = await getCurrentUser();
  if (!canAdminister(actor)) return { error: "Acesso exclusivo de administradores." };
  const parsed = z.object({ email: z.string().trim().email(), name: z.string().trim().min(2).max(160), role: z.enum(APP_ROLES) }).safeParse({ email: data.get("email"), name: data.get("name"), role: data.get("role") });
  if (!parsed.success) return { error: "Revise nome, e-mail e perfil de acesso." };
  let origin: URL;
  try { origin = new URL(process.env.APP_URL ?? ""); } catch { return { error: "Configure APP_URL antes de enviar convites." }; }
  if (origin.username || origin.password || (origin.protocol !== "https:" && !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)))) return { error: "APP_URL precisa ser HTTPS (ou localhost para teste local)." };
  if (process.env.VERCEL_ENV === "production" && ["localhost", "127.0.0.1"].includes(origin.hostname)) return { error: "Produção não pode enviar convites para localhost." };
  const configuration=getEmailConfiguration();if(!configuration.ready)return { error: "Configure e teste o e-mail corporativo antes de enviar convites com a identidade da Servicia." };
  const admin = createAdminClient();
  const requested = await admin.from("audit_logs").insert({ user_id: actor.id, action: "USER_INVITE_REQUESTED", entity_type: "profiles", metadata: { email: parsed.data.email, role: parsed.data.role } });
  if (requested.error) return { error: "Não foi possível registrar a solicitação. Nenhum convite foi enviado." };
  const invited = await admin.auth.admin.generateLink({ type:"invite", email:parsed.data.email, options:{ data:{full_name:parsed.data.name}, redirectTo:`${origin.origin}/auth/recovery` } });
  if (invited.error || !invited.data.user || !invited.data.properties.action_link) return { error: "Convite não confirmado. O endereço pode já estar cadastrado ou o serviço de autenticação pode ter recusado o envio. Consulte a lista antes de repetir." };
  const id = invited.data.user.id;
  const roles = await admin.from("user_roles").select("role").eq("user_id", id);
  if (roles.error || roles.data?.length) return { error: "Convite aceito pelo serviço, mas o perfil não foi alterado. Revise o usuário existente antes de repetir." };
  const assigned = await admin.from("user_roles").insert({ user_id: id, role: parsed.data.role, granted_by: actor.id });
  revalidatePath("/administracao");
  if (assigned.error) return { error: "Convite aceito pelo serviço, mas o perfil não pôde ser atribuído. O usuário precisa de revisão administrativa antes de usar a plataforma." };
  try { const email=buildPlatformAccessEmail({name:parsed.data.name,actionUrl:invited.data.properties.action_link,brandOrigin:origin.origin,kind:"invite"});const sent=await getEmailProvider().send({to:[parsed.data.email],cc:[],bcc:[],attachments:[],idempotencyKey:randomUUID(),subject:email.subject,text:email.text,html:email.html});await admin.from("audit_logs").insert({user_id:actor.id,action:"USER_INVITE_EMAIL_SENT",entity_type:"profiles",entity_id:id,metadata:{provider:sent.provider,message_id:sent.messageId}}); }
  catch { return { error: "Usuário e perfil foram criados, mas o e-mail corporativo não foi aceito pelo provedor. Use a redefinição de senha na lista de usuários para reenviar o acesso." }; }
  const logged = await admin.from("audit_logs").insert({ user_id: actor.id, action: "USER_INVITED", entity_type: "profiles", entity_id: id, after_data: { role: parsed.data.role } });
  if (logged.error) return { error: "Usuário convidado e perfil atribuído, mas o registro final de auditoria falhou. Não repita o convite; revise a auditoria." };
  return { success: "Convite aceito pelo serviço de autenticação. O usuário definirá a própria senha pelo link recebido. Confira também a pasta de spam." };
}

export async function sendUserPasswordReset(_: AdminState, data: FormData): Promise<AdminState> {
  const actor = await getCurrentUser();
  if (!canAdminister(actor)) return { error: "Acesso exclusivo de administradores." };
  const parsed = z.object({ userId: z.string().uuid(), email: z.string().trim().email() }).safeParse({ userId: data.get("userId"), email: data.get("email") });
  if (!parsed.success) return { error: "Usuário inválido. Atualize a página." };
  const protectedTarget = await ownerTargetError(parsed.data.userId);
  if (protectedTarget) return { error: protectedTarget };
  const origin = process.env.APP_URL;
  if (!origin?.startsWith("https://") && !origin?.startsWith("http://localhost")) return { error: "APP_URL inválida para recuperação." };
  const admin = createAdminClient();
  const target = await admin.auth.admin.getUserById(parsed.data.userId);
  if (target.error || target.data.user.email?.toLowerCase() !== parsed.data.email.toLowerCase()) return { error: "Usuário não encontrado ou e-mail divergente." };
  const requested = await admin.from("audit_logs").insert({ user_id: actor.id, action: "PASSWORD_RESET_REQUESTED_BY_ADMIN", entity_type: "profiles", entity_id: parsed.data.userId });
  if (requested.error) return { error: "Não foi possível auditar a solicitação. Nenhum e-mail foi enviado." };
  const configuration=getEmailConfiguration();if(!configuration.ready)return { error: "Configure e teste o e-mail corporativo antes de enviar a redefinição com a identidade da Servicia." };
  const generated=await admin.auth.admin.generateLink({type:"recovery",email:parsed.data.email,options:{redirectTo:`${new URL(origin).origin}/auth/recovery`}});
  if(generated.error||!generated.data.properties.action_link)return { error: "O Supabase recusou a geração do link de redefinição. Aguarde alguns minutos e tente novamente." };
  try { const email=buildPlatformAccessEmail({name:target.data.user.user_metadata?.full_name??parsed.data.email,actionUrl:generated.data.properties.action_link,brandOrigin:new URL(origin).origin,kind:"recovery"});const sent=await getEmailProvider().send({to:[parsed.data.email],cc:[],bcc:[],attachments:[],idempotencyKey:randomUUID(),subject:email.subject,text:email.text,html:email.html});await admin.from("audit_logs").insert({user_id:actor.id,action:"PASSWORD_RESET_EMAIL_SENT",entity_type:"profiles",entity_id:parsed.data.userId,metadata:{provider:sent.provider,message_id:sent.messageId}}); }
  catch { return { error: "O link foi gerado, mas o e-mail corporativo não foi aceito pelo provedor. Revise a configuração de envio." }; }
  return { success: "E-mail Servicia de redefinição enviado. O link abrirá a tela para criar uma nova senha." };
}

export async function reviewAccessRequest(_: AdminState, data: FormData): Promise<AdminState> {
  const actor = await getCurrentUser();
  if (!canAdminister(actor)) return { error: "Acesso exclusivo de administradores." };
  const parsed = z.object({ requestId: z.string().uuid(), decision: z.enum(["APPROVE", "REJECT"]), role: z.enum(APP_ROLES) }).safeParse({ requestId: data.get("requestId"), decision: data.get("decision"), role: data.get("role") });
  if (!parsed.success) return { error: "Solicitação inválida. Atualize a página." };
  const admin = createAdminClient();
  const request = await admin.from("access_requests").select("id,full_name,email,status").eq("id", parsed.data.requestId).maybeSingle();
  if (request.error || !request.data || request.data.status !== "PENDING") return { error: "Solicitação já analisada ou não encontrada." };
  if (parsed.data.decision === "REJECT") {
    const rejected = await admin.from("access_requests").update({ status: "REJECTED", reviewed_at: new Date().toISOString(), reviewed_by: actor.id }).eq("id", request.data.id).eq("status", "PENDING");
    if (rejected.error) return { error: "Não foi possível rejeitar a solicitação." };
    await admin.from("audit_logs").insert({ user_id: actor.id, action: "ACCESS_REQUEST_REJECTED", entity_type: "access_requests", entity_id: request.data.id });
    revalidatePath("/administracao");
    return { success: "Solicitação rejeitada. Nenhum usuário foi criado." };
  }
  const inviteData = new FormData();
  inviteData.set("name", request.data.full_name); inviteData.set("email", request.data.email); inviteData.set("role", parsed.data.role);
  const invited = await invitePlatformUser({}, inviteData);
  if (!invited.success) return invited;
  const approved = await admin.from("access_requests").update({ status: "APPROVED", requested_role: parsed.data.role, reviewed_at: new Date().toISOString(), reviewed_by: actor.id }).eq("id", request.data.id).eq("status", "PENDING");
  if (approved.error) return { error: "Convite enviado, mas a solicitação não pôde ser encerrada. Não repita; revise os usuários." };
  await admin.from("audit_logs").insert({ user_id: actor.id, action: "ACCESS_REQUEST_APPROVED", entity_type: "access_requests", entity_id: request.data.id, after_data: { role: parsed.data.role } });
  revalidatePath("/administracao");
  return { success: "Solicitação aprovada e convite enviado para definição da senha." };
}

export async function sendEmailConfigurationTest(_: AdminState): Promise<AdminState> {
  void _;
  const actor = await getCurrentUser();
  if (!canAdminister(actor)) return { error: "Acesso exclusivo de administradores." };
  const configuration = getEmailConfiguration();
  if (!configuration.ready) return { error: "O envio real ainda está desativado ou incompleto. Configure o provedor de e-mail na Vercel." };
  const recipient = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
  if (!recipient) return { error: "Configure ADMIN_NOTIFICATION_EMAIL na Vercel." };
  try {
    const result = await getEmailProvider().send({ to: [recipient], cc: [], bcc: [], attachments: [], idempotencyKey: randomUUID(), subject: "Teste de e-mail — Gestão de Outsourcing", text: `O envio por ${configuration.provider} da Gestão de Outsourcing está funcionando. Este teste não gera nem altera Boletins de Medição.` });
    const admin = createAdminClient();
    await admin.from("audit_logs").insert({ user_id: actor.id, action: "EMAIL_CONFIGURATION_TESTED", entity_type: "email_configuration", metadata: { provider: result.provider, message_id: result.messageId } });
    return { success: `E-mail de teste aceito por ${configuration.provider}. Confirme o recebimento na caixa de entrada.` };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    if (/auth|eauth|535|5\.7\./i.test(detail)) return { error: "O Outlook recusou a autenticação SMTP. A senha da conta funciona para entrar no Outlook, mas o envio SMTP exige uma senha de aplicativo ou a liberação de SMTP autenticado pela Microsoft." };
    if (/timeout|etimedout|econn/i.test(detail)) return { error: "Não foi possível conectar ao servidor SMTP. Revise SMTP_HOST, SMTP_PORT e as regras de acesso do provedor." };
    return { error: `O teste por ${configuration.provider} falhou. Revise as credenciais e o remetente configurados.` };
  }
}

export async function testGoogleSheetsConnection(_: AdminState): Promise<AdminState> {
  void _;
  const actor = await getCurrentUser();
  if (!canAdminister(actor)) return { error: "Acesso exclusivo de administradores." };
  try {
    await googleAccessToken();
    await createAdminClient().from("audit_logs").insert({ user_id: actor.id, action: "GOOGLE_WORKSPACE_CONNECTION_TESTED", entity_type: "google_oauth_connections" });
    return { success: "Conexão Google ativa: o token foi renovado com sucesso. O próximo envio criará e compartilhará a planilha com os destinatários do BM." };
  } catch (error) {
    return { error: googleSheetDeliveryMessage(error) };
  }
}

export async function setPlatformSuspension(_: AdminState, data: FormData): Promise<AdminState> {
  const actor = await getCurrentUser();
  if (!actor?.roles.includes("OWNER")) return { error: "A suspensão global é exclusiva da conta OWNER." };
  const parsed = z.object({ suspended: z.enum(["true", "false"]), reason: z.string().trim().max(500) }).safeParse({
    suspended: data.get("suspended"),
    reason: data.get("reason") ?? "",
  });
  if (!parsed.success) return { error: "Revise a solicitação de suspensão." };
  const client = await createClient();
  const result = await client.rpc("set_platform_suspension", {
    p_suspended: parsed.data.suspended === "true",
    p_reason: parsed.data.reason || null,
  });
  if (result.error) return { error: "Não foi possível alterar a suspensão global. Confirme se a migração OWNER foi aplicada." };
  await createAdminClient().from("audit_logs").insert({
    user_id: actor.id,
    action: parsed.data.suspended === "true" ? "PLATFORM_SUSPENDED" : "PLATFORM_RESUMED",
    entity_type: "platform_control",
    metadata: { reason: parsed.data.reason || null },
  });
  revalidatePath("/");
  revalidatePath("/administracao");
  return { success: parsed.data.suspended ? "Plataforma suspensa. Apenas a conta OWNER poderá entrar." : "Plataforma reativada para os demais usuários." };
}
