"use client";
import { useActionState, useState } from "react";
import { invitePlatformUser, saveBmTemplate, type AdminState } from "@/app/(protected)/administracao/actions";
import { renderEmailTemplate, type EmailTemplate } from "@/features/email/template";
import { APP_ROLES } from "@/types/auth";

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
    <label className="block text-sm">Perfil<select name="role" defaultValue="TI_VIEWER" className={field}>{APP_ROLES.map(role => <option key={role}>{role}</option>)}</select></label>
    <p className="text-xs text-slate-500">TI_VIEWER: consulta · TI_BILLING: operação de BMs · FISCAL: faturamento · AUDITOR: auditoria · ADMIN: administração completa.</p>
    <button className={button} disabled={pending || Boolean(state.success)}>{pending ? "Enviando convite..." : "Enviar convite de acesso"}</button><Feedback state={state}/>
  </form>;
}
export function BmTemplateForm({ template, version, available }: { template: EmailTemplate; version: number; available: boolean }) {
  const [state, action, pending] = useActionState(saveBmTemplate, {} as AdminState);
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  let preview: EmailTemplate | null = null;
  try { preview = renderEmailTemplate({ subject, body }, { departamento: "Obra exemplo", competencia: "08/2026", total: "R$ 1.790,00", ajustes: "Não há ajustes para o período." }); } catch { /* Invalid drafts remain editable. */ }
  return <form action={action} className="space-y-3 rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Template do e-mail do BM</h2>
    <p className="text-sm text-slate-600">Texto simples. Variáveis: {"{{departamento}}, {{competencia}}, {{total}}, {{ajustes}}"}. Salvar não dispara e-mails.</p>
    {!available && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Editor em demonstração: aplique a migração de templates no Supabase para habilitar o salvamento. O padrão atual continua em uso.</p>}
    <input type="hidden" name="version" value={state.version ?? version}/>
    <label className="block text-sm">Assunto<input name="subject" value={subject} onChange={e => setSubject(e.target.value)} required maxLength={240} className={field}/></label>
    <label className="block text-sm">Mensagem<textarea name="body" value={body} onChange={e => setBody(e.target.value)} required maxLength={10000} className={`${field} min-h-60`}/></label>
    <button className={button} disabled={pending || !available || !preview}>{pending ? "Salvando..." : "Salvar template"}</button><Feedback state={state}/>
    <details open className="rounded-lg bg-slate-50 p-4"><summary className="cursor-pointer text-sm font-bold">Prévia com dados fictícios</summary>{preview ? <><p className="mt-3 text-sm font-bold">{preview.subject}</p><p className="mt-3 whitespace-pre-wrap text-sm">{preview.body}</p></> : <p className="mt-3 text-sm text-amber-800">Revise o texto e as variáveis para visualizar a mensagem.</p>}</details>
  </form>;
}
