"use client";

import { useActionState } from "react";
import { LoaderCircle, Send } from "lucide-react";
import { sendAllBillingsForCompetence, type BillingEmailActionState } from "@/app/(protected)/cobrancas/[id]/actions";

export function SendAllBillingsButton({ competence, periodId, count }: { competence?: string; periodId?: string; count: number }) {
  const [state, action, pending] = useActionState(sendAllBillingsForCompetence, {} as BillingEmailActionState);
  return <form action={action} className="space-y-2">{periodId ? <input type="hidden" name="periodId" value={periodId}/> : <input type="hidden" name="competence" value={competence}/>}<button disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-[#ef762f] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : <Send className="h-4 w-4"/>}{pending ? "Preparando e enviando..." : `Enviar todos os BMs (${count})`}</button>{state.success ? <p role="status" className="max-w-md text-xs font-medium text-emerald-700">{state.success}</p> : null}{state.error ? <p role="alert" className="max-w-md text-xs font-medium text-red-700">{state.error}</p> : null}</form>;
}
