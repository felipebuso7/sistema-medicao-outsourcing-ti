"use client";
import { useActionState } from "react";
import { contestBilling, type ContestState } from "@/app/(protected)/cobrancas/[id]/contest-actions";

export function ContestBillingForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(contestBilling, {} as ContestState);
  return <form action={action} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5">
    <h3 className="font-bold">Pausar BM para correção</h3>
    <p className="text-sm">Pause somente este BM da obra/departamento contestado. Os demais BMs da competência continuam normalmente. O motivo e o documento já enviado serão preservados na rastreabilidade.</p>
    <input type="hidden" name="id" value={id}/>
    <label className="block text-sm">Motivo da pausa/correção<textarea name="reason" required minLength={10} maxLength={2000} className="mt-1 block min-h-24 w-full rounded-lg border bg-white p-3"/></label>
    <button disabled={pending || Boolean(state.success)} className="rounded-lg bg-[#0c2c3d] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{pending ? "Pausando..." : "Pausar este BM para correção"}</button>
    {state.error && <p role="alert" className="text-sm text-red-800">{state.error}</p>}
    {state.success && <p role="status" className="text-sm text-emerald-800">{state.success}</p>}
  </form>;
}
