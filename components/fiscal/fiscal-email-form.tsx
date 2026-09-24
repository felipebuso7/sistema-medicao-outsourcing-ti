"use client";

import { useActionState } from "react";
import { sendFiscalEmail } from "@/app/(protected)/fiscal/actions";

type State = { error?: string; success?: string };

export function FiscalEmailForm({ batchId, idempotencyKey, subject, body }: { batchId: string; idempotencyKey: string; subject: string; body: string }) {
  const [state, action, pending] = useActionState(async (_: State, data: FormData): Promise<State> => {
    try { await sendFiscalEmail(data); return { success: "Faturamento enviado ao Fiscal e registrado no histórico." }; }
    catch (error) { return { error: error instanceof Error ? error.message : "Não foi possível enviar o faturamento." }; }
  }, {});
  return <form action={action} className="grid gap-4 md:grid-cols-2">
    <input type="hidden" name="batchId" value={batchId}/><input type="hidden" name="idempotencyKey" value={idempotencyKey}/>
    <label className="grid gap-1 text-xs font-bold">Para<input className="rounded-lg border px-3 py-2 text-sm font-normal" name="to" type="text" placeholder="fiscal@empresa.com.br" required/></label>
    <label className="grid gap-1 text-xs font-bold">Cc<input className="rounded-lg border px-3 py-2 text-sm font-normal" name="cc" type="text" placeholder="gestor@empresa.com.br"/></label>
    <label className="grid gap-1 text-xs font-bold md:col-span-2">Assunto<input className="rounded-lg border px-3 py-2 text-sm font-normal" name="subject" defaultValue={subject} required/></label>
    <label className="grid gap-1 text-xs font-bold md:col-span-2">Mensagem<textarea className="min-h-52 rounded-lg border px-3 py-2 text-sm font-normal" name="body" defaultValue={body} required/></label>
    {state.error?<p role="alert" className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-800 md:col-span-2">{state.error}</p>:null}{state.success?<p className="rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-800 md:col-span-2">{state.success}</p>:null}
    <div className="md:col-span-2"><button disabled={pending} className="rounded-lg bg-[#ef762f] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">{pending?"Enviando…":"Enviar ao fiscal com PDF e link do Google Sheets"}</button></div>
  </form>;
}
