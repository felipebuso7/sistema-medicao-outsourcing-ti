"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { cancelBilling } from "@/app/(protected)/cobrancas/[id]/actions";

export function CancelBillingForm({ id, enabled, compact = false, defaultReason }: { id: string; enabled: boolean; compact?: boolean; defaultReason?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!enabled) return null;
  return <>
    <button type="button" title="Excluir BM" aria-label="Excluir BM" onClick={() => setOpen(true)} className={compact ? "rounded-lg border border-red-200 p-2 text-red-700 hover:bg-red-50" : "rounded-lg border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700"}>{compact ? <Trash2 className="h-4 w-4"/> : "Excluir BM"}</button>
    {open ? <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4"><form action={async form => { setPending(true);setError(null);try{await cancelBilling(form);setOpen(false)}catch(cause){setError(cause instanceof Error?cause.message:"Não foi possível excluir o BM.")}finally{setPending(false)}}} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"><h3 className="text-lg font-bold">Excluir este Boletim de Medição?</h3><p className="mt-2 text-sm text-slate-600">O BM será cancelado, preservando a rastreabilidade. A competência poderá ser recalculada e gerará uma nova versão.</p>{error?<p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</p>:null}<input type="hidden" name="id" value={id}/>{defaultReason ? <input type="hidden" name="reason" value={defaultReason}/> : <label className="mt-4 block text-xs font-bold">Motivo<input name="reason" required minLength={3} maxLength={500} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" placeholder="Ex.: emissão cancelada para correção"/></label>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded-lg border px-4 py-2 text-sm font-bold">Voltar</button><button disabled={pending} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-bold"><Trash2 className="mr-1 inline h-4 w-4"/>{pending ? "Excluindo..." : "Confirmar exclusão"}</button></div></form></div> : null}
  </>;
}
