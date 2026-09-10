"use client";

import { useState } from "react";

type Props = {
  action: (formData: FormData) => Promise<void>;
  id: string;
  idempotencyKey: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
};

export function ScheduleBillingEmailForm({ action, id, idempotencyKey, to, cc, bcc, subject, body }: Props) {
  const [pending, setPending] = useState(false);
  const [scheduledFor, setScheduledFor] = useState("");
  return <form action={async formData => { setPending(true); try { await action(formData); } finally { setPending(false); } }} className="mt-4 space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
    <div><p className="text-xs font-bold uppercase tracking-wider text-[#0b334f]">Agendamento automático</p><p className="mt-1 text-xs text-slate-600">O PDF atual e esta mensagem serão enviados automaticamente no horário escolhido (horário de Brasília).</p></div>
    <input type="hidden" name="id" value={id}/><input type="hidden" name="idempotencyKey" value={idempotencyKey}/>
    <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-bold">Data e hora do envio<input className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-normal" name="scheduledFor" type="datetime-local" required value={scheduledFor} onChange={event => setScheduledFor(event.target.value)}/></label><label className="block text-xs font-bold">Para<input className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-normal" name="to" required defaultValue={to}/></label></div>
    <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-bold">CC<input className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-normal" name="cc" defaultValue={cc}/></label><label className="block text-xs font-bold">BCC<input className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-normal" name="bcc" defaultValue={bcc}/></label></div>
    <label className="block text-xs font-bold">Assunto<input className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-normal" name="subject" required defaultValue={subject}/></label>
    <label className="block text-xs font-bold">Mensagem<textarea className="mt-1 min-h-32 w-full rounded-lg border bg-white px-3 py-2 font-normal" name="body" required defaultValue={body}/></label>
    <button disabled={pending} className="rounded-lg bg-[#0c2c3d] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">{pending ? "Agendando..." : "Agendar envio do BM"}</button>
  </form>;
}
