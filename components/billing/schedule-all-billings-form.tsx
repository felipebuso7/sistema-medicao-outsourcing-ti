"use client";

import { useActionState } from "react";
import { CalendarClock, LoaderCircle } from "lucide-react";
import { scheduleAllBillingsForPeriod, type BillingEmailActionState } from "@/app/(protected)/cobrancas/[id]/actions";

export function ScheduleAllBillingsForm({ periodId, count, suggestedDate }: { periodId: string; count: number; suggestedDate: string }) {
  const [state, action, pending] = useActionState(scheduleAllBillingsForPeriod, {} as BillingEmailActionState);
  return <form action={action} className="flex flex-wrap items-end justify-end gap-2"><input type="hidden" name="periodId" value={periodId}/><label className="text-xs font-bold text-slate-600">Enviar em<input name="scheduledDate" type="date" defaultValue={suggestedDate} required className="mt-1 block rounded-lg border bg-white px-2 py-2 font-normal"/></label><button disabled={pending} className="inline-flex items-center gap-2 rounded-lg border border-[#0b334f] bg-white px-4 py-2.5 text-xs font-bold text-[#0b334f] disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : <CalendarClock className="h-4 w-4"/>}{pending ? "Agendando..." : `Agendar todos (${count})`}</button>{state.success ? <p role="status" className="basis-full text-right text-xs font-medium text-emerald-700">{state.success}</p> : null}{state.error ? <p role="alert" className="basis-full text-right text-xs font-medium text-red-700">{state.error}</p> : null}</form>;
}
