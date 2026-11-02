"use client";
import { useActionState, useState } from "react";
import { Pencil, ShieldAlert, Trash2, UserRoundCheck, UserRoundX } from "lucide-react";
import { deletePlatformUser, invitePlatformUser, reviewAccessRequest, saveBmTemplate, saveFiscalEmailRecipients, sendEmailConfigurationTest, sendUserPasswordReset, setPlatformSuspension, testGoogleSheetsConnection, togglePlatformUser, updatePlatformUser, uploadDocumentLogo, type AdminState } from "@/app/(protected)/administracao/actions";
import { renderEmailTemplate, type EmailTemplate } from "@/features/email/template";
import { APP_ROLES, roleLabel } from "@/types/auth";
import type { EmailConfiguration } from "@/features/email/email-provider";

function Feedback({ state }: { state: AdminState }) {
  return <>{state.error && <p role="alert" className="text-sm text-red-800">{state.error}</p>}{state.success && <p role="status" className="text-sm text-emerald-800">{state.success}</p>}</>;
}
const field = "mt-1 block w-full rounded-lg border bg-white p-2 text-sm";
const button = "rounded-lg bg-[#0c2c3d] px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
export function InviteUserForm() {
  const [state, action, pending] = useActionState(invitePlatformUser, {} as AdminState);
  return <form action={action} className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Convidar usuário</h2>
    <p className="text-sm text-slate-600">Envia um convite real pelo Supabase Auth. Não utiliza o provedor de envio dos BMs e não define senha padrão.</p>
    <label className="block text-sm">Nome<input name="name" required minLength={2} maxLength={160} className={field}/></label>
    <label className="block text-sm">E-mail<input name="email" type="email" required className={field}/></label>
    <label className="block text-sm">Perfil<select name="role" defaultValue="TI_VIEWER" className={field}>{APP_ROLES.map(role => <option key={role} value={role}>{roleLabel(role)}</option>)}</select></label>
    <p className="text-xs text-slate-500">TI_VIEWER: consulta · TI_BILLING: operação de BMs · FISCAL: faturamento · AUDITOR: auditoria · ADMIN: administração completa.</p>
    <button className={button} disabled={pending || Boolean(state.success)}>{pending ? "Enviando convite..." : "Enviar convite de acesso"}</button><Feedback state={state}/>
  </form>;
}
export function UserPasswordResetButton({ userId, email }: { userId: string; email: string }) {
  const [state, action, pending] = useActionState(sendUserPasswordReset, {} as AdminState);
  return <form action={action} className="min-w-44 space-y-1"><input type="hidden" name="userId" value={userId}/><input type="hidden" name="email" value={email}/><button className="text-xs font-bold text-[#0c2c3d] underline disabled:opacity-50" disabled={pending}>{pending ? "Enviando..." : "Redefinir senha"}</button><Feedback state={state}/></form>;
}
export function PlatformUserActions({userId,name,email,role,active,isOwner}:{userId:string;name:string;email:string;role:string;active:boolean;isOwner:boolean}){const[editState,editAction,editing]=useActionState(updatePlatformUser,{} as AdminState);const[blockState,blockAction,blocking]=useActionState(togglePlatformUser,{} as AdminState);const[deleteState,deleteAction,deleting]=useActionState(deletePlatformUser,{} as AdminState);if(isOwner)return <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800"><ShieldAlert className="h-4 w-4"/>Conta OWNER protegida</span>;return <div className="flex flex-wrap items-center gap-2"><UserPasswordResetButton userId={userId} email={email}/><details><summary className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-[#0c2c3d] underline"><Pencil className="h-3.5 w-3.5"/>Editar</summary><form action={editAction} className="mt-2 w-64 space-y-2 rounded border bg-white p-3 shadow"><input type="hidden" name="userId" value={userId}/><input name="name" defaultValue={name} className={field}/><input name="email" type="email" defaultValue={email} className={field}/><select name="role" defaultValue={role} className={field}>{APP_ROLES.map(item=><option key={item} value={item}>{roleLabel(item)}</option>)}</select><button disabled={editing} className={button}>{editing?"Salvando...":"Salvar"}</button><Feedback state={editState}/></form></details><form action={blockAction}><input type="hidden" name="userId" value={userId}/><input type="hidden" name="active" value={String(!active)}/><button title={active?"Bloquear usuário":"Desbloquear usuário"} disabled={blocking} className="rounded border p-1.5 text-[#0c2c3d] disabled:opacity-50">{active?<UserRoundX className="h-4 w-4"/>:<UserRoundCheck className="h-4 w-4"/>}</button><Feedback state={blockState}/></form><form action={deleteAction} onSubmit={event=>{if(!window.confirm(`Excluir definitivamente o usuário ${name}? Esta ação não pode ser desfeita.`))event.preventDefault();}}><input type="hidden" name="userId" value={userId}/><button title="Excluir usuário" disabled={deleting} className="rounded border border-red-200 p-1.5 text-red-700 disabled:opacity-50"><Trash2 className="h-4 w-4"/></button><Feedback state={deleteState}/></form></div>}
export function PlatformSuspensionForm({ suspended, reason }: { suspended: boolean; reason: string | null }) { const [state, action, pending] = useActionState(setPlatformSuspension, {} as AdminState); return <form action={action} className={`space-y-3 rounded-xl border p-5 ${suspended ? "border-red-300 bg-red-50" : "bg-white"}`}><h2 className="flex items-center gap-2 text-lg font-bold"><ShieldAlert className="h-5 w-5"/>Controle global da plataforma</h2><p className="text-sm text-slate-600">Exclusivo do OWNER. Ao suspender, todas as contas exceto a OWNER perdem o acesso imediatamente na próxima navegação.</p>{suspended ? <p className="rounded-lg bg-red-100 p-3 text-sm font-semibold text-red-900">Plataforma suspensa{reason ? `: ${reason}` : "."}</p> : <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Plataforma ativa para os usuários autorizados.</p>}<label className="block text-sm">Motivo (opcional)<input name="reason" maxLength={500} defaultValue={reason ?? ""} disabled={!suspended && pending} className={field}/></label><input type="hidden" name="suspended" value={String(!suspended)}/><button onClick={(event)=>{if(!window.confirm(suspended ? "Reativar o acesso de todos os usuários?" : "Suspender agora o acesso de todos os usuários, exceto o OWNER?"))event.preventDefault();}} className={suspended ? "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" : "rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"} disabled={pending}>{pending ? "Salvando..." : suspended ? "Reativar plataforma" : "Suspender plataforma"}</button><Feedback state={state}/></form>; }
export function AccessRequestReview({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(reviewAccessRequest, {} as AdminState);
  return <form action={action} className="space-y-2"><input type="hidden" name="requestId" value={requestId}/><select name="role" defaultValue="TI_VIEWER" className={field}>{APP_ROLES.map(role => <option key={role}>{role}</option>)}</select><div className="flex gap-2"><button name="decision" value="APPROVE" disabled={pending} className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">Aprovar e convidar</button><button name="decision" value="REJECT" disabled={pending} className="rounded border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700 disabled:opacity-50">Rejeitar</button></div><Feedback state={state}/></form>;
}
export function EmailConfigurationTest({ configuration }: { configuration: EmailConfiguration }) {
  const [state, action, pending] = useActionState(sendEmailConfigurationTest, {} as AdminState);
  const { ready, provider, mode, missing } = configuration;
  const requirement = mode === "resend" ? "RESEND_API_KEY, RESEND_FROM e ADMIN_NOTIFICATION_EMAIL" : "SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM e ADMIN_NOTIFICATION_EMAIL";
  return <form action={action} className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Envio real dos BMs</h2><p className="text-sm text-slate-600">As credenciais ficam somente nas variáveis criptografadas da Vercel; elas não são digitadas nem exibidas dentro do sistema.</p><p className={`rounded-lg p-3 text-sm ${ready ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{ready ? `${provider} configurado. Execute o teste antes do primeiro fechamento.` : mode === "dry-run" ? "Modo atual: simulação. Para ativar o envio real, defina EMAIL_MODE como smtp ou resend e publique novamente." : `Faltam: ${missing.join(", ")}.`}</p>{!ready ? <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600"><strong>Configuração exigida:</strong> {requirement}. Depois de salvar na Vercel, faça um novo deploy e volte aqui para testar. O botão só é habilitado quando o ambiente está pronto para um envio real.</div> : null}<button className={button} disabled={pending || !ready}>{pending ? "Testando..." : "Enviar e-mail de teste"}</button><Feedback state={state}/></form>;
}
export function GoogleSheetsConnectionTest() {
  const [state, action, pending] = useActionState(testGoogleSheetsConnection, {} as AdminState);
  return <form action={action} className="flex max-w-md flex-col items-end gap-1"><button className="rounded-lg border border-[#0b334f] px-4 py-2.5 text-sm font-bold text-[#0b334f] disabled:opacity-50" disabled={pending}>{pending ? "Testando..." : "Testar conexão"}</button><Feedback state={state}/></form>;
}
export function FiscalRecipientsForm({ to, cc }: { to: string[]; cc: string[] }) {
  const [state, action, pending] = useActionState(saveFiscalEmailRecipients, {} as AdminState);
  return <form action={action} className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Destinatários do faturamento fiscal</h2><p className="text-sm text-slate-600">Estes e-mails preenchem automaticamente o envio consolidado mensal. Separe vários endereços por vírgula.</p><label className="block text-sm">Para<input name="to" defaultValue={to.join(", ")} required className={field} placeholder="fiscal@empresa.com.br"/></label><label className="block text-sm">Cc (opcional)<input name="cc" defaultValue={cc.join(", ")} className={field} placeholder="gestor@empresa.com.br"/></label><button className={button} disabled={pending}>{pending ? "Salvando..." : "Salvar destinatários fiscais"}</button><Feedback state={state}/></form>;
}
export function DocumentLogoForm({ customized }: { customized: boolean }) {
  const [state, action, pending] = useActionState(uploadDocumentLogo, {} as AdminState);
  return <form action={action} className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Logo dos documentos</h2><p className="text-sm text-slate-600">Este logo aparece somente nos próximos PDFs do Boletim de Medição e do faturamento fiscal. O logo Oneflow do menu não é alterado.</p><p className={`rounded-lg p-3 text-sm ${customized ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-700"}`}>{customized ? "Logo personalizado ativo para documentos." : "Usando o logo institucional padrão da Servicia."}</p><label className="block text-sm">Novo logo institucional (PNG, até 2 MB)<input name="logo" type="file" accept="image/png" required className={field}/></label><p className="text-xs text-slate-500">Recomendado: PNG horizontal com fundo transparente.</p><button className={button} disabled={pending}>{pending ? "Enviando..." : "Atualizar logo dos documentos"}</button><Feedback state={state}/></form>;
}
export function BmTemplateForm({ template, version, available }: { template: EmailTemplate; version: number; available: boolean }) {
  const [state, action, pending] = useActionState(saveBmTemplate, {} as AdminState);
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  let preview: EmailTemplate | null = null;
  let previewError: string | null = null;
  try {
    preview = renderEmailTemplate({ subject, body }, {
      empresa: "Servicia Facilities Services",
      departamento: "Obra exemplo",
      competencia: "08/2026",
      periodo_medicao: "01/08/2026 a 31/08/2026",
      total: "R$ 1.790,00",
      ajustes: "Não há ajustes para o período.",
      quantidade_ativos: "12",
    });
  } catch (error) { previewError = error instanceof Error ? error.message : "Template inválido."; }
  return <form action={action} className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Template do e-mail do BM</h2>
    <p className="text-sm text-slate-600">Texto simples. Variáveis: {"{{empresa}}, {{departamento}}, {{competencia}}, {{periodo_medicao}}, {{total}}, {{quantidade_ativos}}, {{ajustes}}"}. Salvar não dispara e-mails.</p>
    {!available && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Editor em demonstração: aplique a migração de templates no Supabase para habilitar o salvamento. O padrão atual continua em uso.</p>}
    <input type="hidden" name="version" value={state.version ?? version}/>
    <label className="block text-sm">Assunto<input name="subject" value={subject} onChange={e => setSubject(e.target.value)} required maxLength={240} className={field}/></label>
    <label className="block text-sm">Mensagem<textarea name="body" value={body} onChange={e => setBody(e.target.value)} required maxLength={10000} className={`${field} min-h-60`}/></label>
    <button className={button} disabled={pending || !available}>{pending ? "Salvando..." : "Salvar template"}</button><Feedback state={state}/>
    <details open className="rounded-lg bg-slate-50 p-4"><summary className="cursor-pointer text-sm font-bold">Prévia com dados fictícios</summary>{preview ? <><p className="mt-3 text-sm font-bold">{preview.subject}</p><p className="mt-3 whitespace-pre-wrap text-sm">{preview.body}</p></> : <p className="mt-3 text-sm text-amber-800">{previewError ?? "Revise o texto e as variáveis para visualizar a mensagem."}</p>}</details>
  </form>;
}
