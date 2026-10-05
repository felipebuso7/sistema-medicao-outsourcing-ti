"use client";

import { useActionState, useEffect, useState } from "react";
import { CalendarClock, LoaderCircle, Pencil, ShieldCheck, X } from "lucide-react";
import { saveCompanyBillingCycle, type RegistryActionState } from "@/app/(protected)/cadastros/actions";
import { companyCycleLabel, resolveCompanyBillingCycle } from "@/features/billing/domain/company-billing-cycle";

type Cycle = {
  cycle_start_day: number;
  scheduled_send_day: number;
  scheduled_send_month_offset: number;
  contestation_hours: number;
  effective_from: string | null;
  enabled: boolean;
} | null;

const initial: RegistryActionState = {};
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export function CompanyBillingCycleSettings({ companyId, companyName, cycle }: { companyId: string; companyName: string; cycle: Cycle }) {
  const [open, setOpen] = useState(false);
  const summary = cycle
    ? `${companyCycleLabel({ cycleStartDay: cycle.cycle_start_day })} · envio dia ${String(cycle.scheduled_send_day).padStart(2, "0")} ${cycle.scheduled_send_month_offset ? "do mês seguinte" : "no mês de encerramento"}`
    : "Ainda usa o fechamento global atual";
  return <article className="rounded-xl border bg-white p-4"><div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-[#ef762f]"/><strong className="text-sm text-[#0c2c3d]">{companyName}</strong></div><p className="mt-2 text-xs text-slate-600">{summary}</p><span className={`mt-2 inline-block rounded-full px-2 py-1 text-[10px] font-bold uppercase ${cycle?.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{cycle?.enabled ? "Novo ciclo habilitado" : cycle ? "Em planejamento" : "Não configurado"}</span></div><button onClick={() => setOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold text-[#0c2c3d]"><Pencil className="h-3.5 w-3.5"/>Configurar</button></div>{open ? <CycleDialog companyId={companyId} companyName={companyName} cycle={cycle} onClose={() => setOpen(false)}/> : null}</article>;
}

function CycleDialog({ companyId, companyName, cycle, onClose }: { companyId: string; companyName: string; cycle: Cycle; onClose: () => void }) {
  const [state, action, pending] = useActionState(saveCompanyBillingCycle, initial);
  const [cycleStartDay, setCycleStartDay] = useState(cycle?.cycle_start_day ?? 1);
  const [sendDay, setSendDay] = useState(cycle?.scheduled_send_day ?? 1);
  const [sendOffset, setSendOffset] = useState<0 | 1>((cycle?.scheduled_send_month_offset ?? 1) === 0 ? 0 : 1);
  const [enabled, setEnabled] = useState(cycle?.enabled ?? false);
  const preview = resolveCompanyBillingCycle(today, { cycleStartDay, scheduledSendDay: sendDay, scheduledSendMonthOffset: sendOffset, contestationHours: cycle?.contestation_hours ?? 72 });
  useEffect(() => { if (state.success) onClose(); }, [state.success, onClose]);
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-5"><form action={action} className="w-full max-w-xl space-y-5 rounded-2xl bg-white p-6 shadow-2xl"><input type="hidden" name="companyId" value={companyId}/><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-wider text-[#ef762f]">Política de faturamento</p><h2 className="mt-1 text-xl font-bold">{companyName}</h2><p className="mt-1 text-xs text-slate-500">A configuração não recalcula nem altera BMs, prévias fiscais ou faturamentos já existentes.</p></div><button type="button" aria-label="Fechar" onClick={onClose} className="p-2 text-slate-400"><X className="h-5 w-5"/></button></div>
    <div className="grid gap-4 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Início do ciclo<select name="cycleStartDay" value={cycleStartDay} onChange={event => setCycleStartDay(Number(event.target.value))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="1">Dia 01 (mês-calendário)</option>{Array.from({ length: 27 }, (_, index) => index + 2).map(day => <option key={day} value={day}>Dia {String(day).padStart(2, "0")}</option>)}</select></label><label className="text-xs font-semibold text-slate-600">Prazo de contestação<select name="contestationHours" defaultValue={cycle?.contestation_hours ?? 72} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="0">Sem prazo</option><option value="24">24 horas</option><option value="48">48 horas</option><option value="72">72 horas</option><option value="120">5 dias</option></select></label><label className="text-xs font-semibold text-slate-600">Dia programado de envio<select name="scheduledSendDay" value={sendDay} onChange={event => setSendDay(Number(event.target.value))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm">{Array.from({ length: 31 }, (_, index) => index + 1).map(day => <option key={day} value={day}>Dia {String(day).padStart(2, "0")}</option>)}</select></label><label className="text-xs font-semibold text-slate-600">Mês do envio<select name="scheduledSendMonthOffset" value={sendOffset} onChange={event => setSendOffset(Number(event.target.value) as 0 | 1)} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="0">No mês de encerramento</option><option value="1">No mês seguinte</option></select></label></div>
    <label className="block text-xs font-semibold text-slate-600">Vigência a partir de<input name="effectiveFrom" type="date" defaultValue={cycle?.effective_from ?? ""} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm"/></label>
    <section className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950"><strong>Simulação do próximo ciclo</strong><p className="mt-1">{preview.startDate.split("-").reverse().join("/")} a {preview.endDate.split("-").reverse().join("/")} · {preview.totalDays} dias · envio previsto em {preview.scheduledSendDate.split("-").reverse().join("/")}.</p></section>
    <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><input name="enabled" type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} className="mt-0.5"/><span><strong className="flex items-center gap-1"><ShieldCheck className="h-4 w-4"/>Habilitar novo ciclo por empresa</strong><span className="mt-1 block text-xs">Só habilite após concluir o fechamento fiscal global atual. Enquanto desmarcado, a empresa fica apenas em planejamento.</span></span></label>
    {state.error ? <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p> : null}<div className="flex justify-end gap-3"><button type="button" onClick={onClose} className="rounded-lg border px-4 py-2.5 text-sm font-semibold">Cancelar</button><button disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-[#ef762f] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : null}{enabled ? "Salvar e habilitar" : "Salvar planejamento"}</button></div>
  </form></div>;
}
