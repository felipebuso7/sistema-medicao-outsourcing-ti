"use client";

import { useActionState } from "react";
import { revertBillingFromFiscal, type RevertFiscalState } from "@/app/(protected)/cobrancas/[id]/revert-fiscal-actions";

export function RevertFiscalBillingForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(revertBillingFromFiscal, {} as RevertFiscalState);
  return <form action={action} className="rounded-xl border border-amber-200 bg-amber-50 p-5">
    <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Revisão antes do faturamento</p>
    <h3 className="mt-1 font-bold">Reverter para Boletim de Medição</h3>
    <p className="mt-1 text-sm text-amber-950">Use somente antes de gerar o faturamento consolidado. O BM volta para correção; o lote fiscal ainda não será alterado porque ainda não existe.</p>
    <input type="hidden" name="id" value={id}/>
    <label className="mt-3 block text-xs font-bold">Motivo<textarea required name="reason" minLength={10} maxLength={2000} className="mt-1 min-h-24 w-full rounded-lg border bg-white p-3 text-sm font-normal" placeholder="Ex.: divergência identificada antes da consolidação fiscal"/></label>
    <button disabled={pending || Boolean(state.success)} className="mt-3 rounded-lg bg-amber-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{pending ? "Revertendo..." : "Reverter para correção"}</button>
    {state.error ? <p role="alert" className="mt-2 text-sm font-bold text-red-800">{state.error}</p> : null}
    {state.success ? <p role="status" className="mt-2 text-sm font-bold text-emerald-800">{state.success}</p> : null}
  </form>;
}
