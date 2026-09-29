"use client";

import { useActionState, useEffect, useState } from "react";
import { LoaderCircle, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { forceBillingPeriodToFiscal, type ForceFiscalState } from "@/app/(protected)/cobrancas/force-fiscal-actions";

export function ForceFiscalButton({ periodId, count }: { periodId: string; count: number }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(forceBillingPeriodToFiscal, {} as ForceFiscalState);
  const router = useRouter();
  useEffect(() => { if (state.success) { setOpen(false); router.refresh(); } }, [router, state.success]);
  return <><button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100"><ShieldAlert className="h-4 w-4"/>Forçar Fiscal ({count})</button>{open ? <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-5"><form action={action} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><input type="hidden" name="periodId" value={periodId}/><h3 className="text-lg font-bold">Forçar envio para o Fiscal?</h3><p className="mt-3 text-sm leading-6 text-slate-600">Esta ação libera os {count} BM(s) enviados sem aguardar as 72 horas. Use somente após confirmar que não há contestação pendente. A dispensa do prazo ficará registrada no histórico de cada BM.</p><label className="mt-5 flex gap-2 text-sm font-semibold text-slate-800"><input required type="checkbox" name="confirmation" value="FORCE_FISCAL"/>Confirmo a revisão de todos os BMs e autorizo a liberação fiscal antecipada.</label>{state.error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-800">{state.error}</p> : null}<div className="mt-6 flex justify-end gap-3"><button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded-lg border px-4 py-2 text-sm font-bold">Cancelar</button><button disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : null}{pending ? "Liberando..." : "Forçar Fiscal"}</button></div></form></div> : null}</>;
}
