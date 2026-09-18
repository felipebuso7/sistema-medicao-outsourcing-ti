"use client";

import { useActionState } from "react";
import { scheduleBillingEmail, sendBillingEmail } from "@/app/(protected)/cobrancas/[id]/actions";

type State = { error?: string; success?: string };
type Props = { id: string; sendIdempotencyKey: string; scheduleIdempotencyKey: string; billingNumber: string; documentVersion: number; to: string; cc: string; bcc: string; subject: string; body: string; emailReady: boolean };

const message = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";

export function BillingEmailForms(props: Props) {
  const [sendState, sendAction, sending] = useActionState(async (_: State, data: FormData): Promise<State> => {
    try { await sendBillingEmail(data); return { success: "BM enviado e registrado no histórico." }; } catch (error) { return { error: message(error) }; }
  }, {});
  const [scheduleState, scheduleAction, scheduling] = useActionState(async (_: State, data: FormData): Promise<State> => {
    try { await scheduleBillingEmail(data); return { success: "Envio do BM agendado com sucesso." }; } catch (error) { return { error: message(error) }; }
  }, {});

  return <>
    <form action={sendAction} className="space-y-3"><input type="hidden" name="id" value={props.id}/><input type="hidden" name="idempotencyKey" value={props.sendIdempotencyKey}/>
      <label className="block text-xs font-bold">Para<input className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" name="to" type="text" required defaultValue={props.to}/></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-bold">CC<input className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" name="cc" type="text" defaultValue={props.cc}/></label><label className="block text-xs font-bold">BCC<input className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" name="bcc" type="text" defaultValue={props.bcc}/></label></div>
      <label className="block text-xs font-bold">Assunto<input className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" name="subject" required defaultValue={props.subject}/></label><label className="block text-xs font-bold">Mensagem<textarea className="mt-1 min-h-56 w-full rounded-lg border px-3 py-2 font-normal" name="body" required defaultValue={props.body}/></label>
      {sendState.error?<p role="alert" className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-800">{sendState.error}</p>:null}{sendState.success?<p className="rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-800">{sendState.success}</p>:null}
      <div className="flex items-center justify-between gap-4 rounded-lg bg-slate-50 px-4 py-3 text-xs"><span>📎 {props.billingNumber}.pdf · PDF v{props.documentVersion}</span><button disabled={sending} className="rounded-lg bg-[#ef762f] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">{sending?"Enviando…":props.emailReady?"Enviar BM":"Simular envio"}</button></div>
    </form>
    <form action={scheduleAction} className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4"><input type="hidden" name="id" value={props.id}/><input type="hidden" name="idempotencyKey" value={props.scheduleIdempotencyKey}/><input type="hidden" name="to" value={props.to}/><input type="hidden" name="cc" value={props.cc}/><input type="hidden" name="bcc" value={props.bcc}/><input type="hidden" name="subject" value={props.subject}/><input type="hidden" name="body" value={props.body}/><div><p className="text-xs font-bold uppercase tracking-wider text-blue-900">Agendar envio automático</p><p className="mt-1 text-xs text-blue-950">O plano atual processa os agendamentos às 09h (Brasília), com possível atraso de até 59 minutos.</p></div><label className="ml-auto block text-xs font-bold">Data do envio<input className="mt-1 block rounded-lg border bg-white px-3 py-2 font-normal" name="scheduledDate" type="date" required/></label><button disabled={scheduling} className="rounded-lg bg-[#0b334f] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">{scheduling?"Agendando…":"Agendar BM"}</button>{scheduleState.error?<p role="alert" className="basis-full rounded-lg bg-red-50 p-3 text-xs font-medium text-red-800">{scheduleState.error}</p>:null}{scheduleState.success?<p className="basis-full rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-800">{scheduleState.success}</p>:null}</form>
  </>;
}
