"use client";

import { useActionState, useEffect, useState } from "react";
import { LoaderCircle, Search } from "lucide-react";
import { createAdjustment, type AdjustmentState } from "@/app/(protected)/ajustes/actions";

export type AdjustmentAsset = {
  id: string;
  serial: string;
  hostname: string | null;
  employeeName: string | null;
  companyName: string;
  billingUnitName: string;
  assetTypeName: string;
  manufacturer: string | null;
  model: string | null;
};
export type AdjustmentTarget = { id: string; companyId: string; companyName: string; billingUnitName: string; active: boolean; billingEnabled: boolean };

const initial: AdjustmentState = {};
const field = "min-h-11 rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#ef762f]";

export function AdjustmentForm({ targets }: { targets: AdjustmentTarget[] }) {
  const [state, action, pending] = useActionState(createAdjustment, initial);
  const [serial, setSerial] = useState("");
  const [selected, setSelected] = useState<AdjustmentAsset | null>(null);
  const [matches, setMatches] = useState<AdjustmentAsset[]>([]);
  const [searching, setSearching] = useState(false);
  const [targetSelection, setTargetSelection] = useState<{ assetId: string; billingUnitId: string } | null>(null);
  const [type, setType] = useState("DEBIT");
  const [effectiveDate, setEffectiveDate] = useState(todayValue());
  useEffect(() => {
    const query = serial.trim();
    if (query.length < 2 || (selected && (selected.serial === query || selected.hostname === query))) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const response = await fetch(`/api/adjustments/assets?q=${encodeURIComponent(query)}`, { cache: "no-store" });
        const payload = await response.json();
        if (!cancelled) setMatches(Array.isArray(payload.assets) ? payload.assets : []);
      } catch { if (!cancelled) setMatches([]); }
      finally { if (!cancelled) setSearching(false); }
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [serial, selected]);
  const canShowMatches = serial.trim().length >= 2 && !(selected && (selected.serial === serial.trim() || selected.hostname === serial.trim()));
  const defaultTargetId = selected ? targets.find((target) => target.companyName === selected.companyName && target.billingUnitName === selected.billingUnitName)?.id ?? "" : "";
  const targetBillingUnitId = targetSelection?.assetId === selected?.id ? targetSelection?.billingUnitId ?? "" : defaultTargetId;
  const selectedTarget = targets.find((target) => target.id === targetBillingUnitId) ?? null;
  const today = todayValue();
  const [todayYear, todayMonth] = today.split("-").map(Number);
  const nextMonth = new Date(Date.UTC(todayYear, todayMonth, 1));
  const suggestedCompetence = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, "0")}`;

  return <form action={action} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Lançar ajuste financeiro">
    <div className="border-b border-slate-200 pb-3"><h3 className="text-base font-bold text-[#0c2c3d]">Novo ajuste</h3><p className="mt-1 text-xs text-slate-500">Informe a competência, local financeiro e tratamento da cobrança.</p></div>
    <fieldset className="grid items-start gap-4 md:grid-cols-3">
      <legend className="sr-only">Identificação do ajuste</legend>
      <label className="grid gap-1 text-xs font-bold text-slate-600">Data do ajuste<input className={field} name="adjustmentDate" type="date" defaultValue={today} required/></label>
      <label className="grid gap-1 text-xs font-bold text-slate-600">Competência do BM<input className={field} name="billingCompetence" type="month" defaultValue={suggestedCompetence} required/></label>
      <label className="relative grid gap-1 text-xs font-bold text-slate-600">Número de série ou hostname do ativo<div className="flex items-center rounded-lg border border-slate-200 px-3 focus-within:border-[#ef762f]"><Search className="h-4 w-4 text-slate-400"/><input className="w-full px-2 py-2.5 text-sm outline-none" value={serial} onChange={(event) => { setSerial(event.target.value); if (selected && event.target.value !== selected.serial && event.target.value !== selected.hostname) setSelected(null); }} placeholder="Digite ao menos 2 caracteres para buscar" autoComplete="off" required/></div>{searching && canShowMatches ? <span className="absolute right-3 top-9 text-[10px] text-slate-400">Buscando...</span> : null}{matches.length && canShowMatches ? <div className="absolute z-20 top-[calc(100%-2px)] max-h-64 w-full overflow-y-auto rounded-b-lg border border-slate-200 bg-white py-1 shadow-lg">{matches.map((asset) => <button type="button" key={asset.id} onClick={() => { setSelected(asset); setSerial(asset.serial); setMatches([]); }} className="block w-full px-3 py-2 text-left text-xs hover:bg-slate-50"><strong className="block text-[#0c2c3d]">{asset.serial} · {asset.hostname ?? "Sem hostname"}</strong><span className="text-slate-500">{asset.companyName} · {asset.billingUnitName}</span></button>)}</div> : null}</label>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-500 md:col-span-3">A competência vem sugerida para o próximo fechamento. Você pode escolher o mês atual ou um futuro; competências fechadas, enviadas ou com BM iniciado são bloqueadas.</p>
      <input type="hidden" name="assetId" value={selected?.id ?? ""}/>
    </fieldset>

    {selected ? <section className="grid gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
      <Data label="Equipamento" value={`${selected.assetTypeName} · ${[selected.manufacturer, selected.model].filter(Boolean).join(" ") || selected.hostname || "—"}`}/>
      <Data label="Responsável" value={selected.employeeName ?? "Sem responsável"}/>
      <Data label="Vínculo atual" value={`${selected.companyName} · ${selected.billingUnitName}`}/>
    </section> : serial ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Selecione um número de série válido da lista para carregar o ativo.</p> : null}

    {selected ? <fieldset className="rounded-lg border border-slate-200 bg-slate-50 p-4"><legend className="px-1 text-xs font-bold text-slate-700">Destino financeiro</legend><label className="grid gap-1 text-xs font-bold text-slate-600">Empresa e obra/departamento que receberão o ajuste<select className={field} name="targetBillingUnitId" value={targetBillingUnitId} onChange={(event) => setTargetSelection({ assetId: selected.id, billingUnitId: event.target.value })} required aria-describedby="adjustment-target-help"><option value="">Selecione o destino financeiro</option>{targets.map((target) => <option key={target.id} value={target.id}>{target.companyName} · {target.billingUnitName}{!target.active ? " · obra encerrada" : !target.billingEnabled ? " · sem cobrança recorrente" : ""}</option>)}</select><span id="adjustment-target-help" className="font-normal text-slate-500">Destino selecionado: {selectedTarget ? `${selectedTarget.companyName} · ${selectedTarget.billingUnitName}` : "selecione uma obra/departamento"}. O ajuste será contabilizado neste local, independentemente do vínculo atual do ativo.</span></label></fieldset> : null}

    <fieldset className="grid gap-4 md:grid-cols-3">
      <legend className="sr-only">Tratamento financeiro</legend>
      <label className="grid gap-1 text-xs font-bold text-slate-600">Tratamento financeiro<select className={field} name="type" value={type} onChange={(event) => setType(event.target.value)}><option value="DEBIT">Débito com locação — reparo, peça ou acessório</option><option value="CREDIT">Crédito — abatimento da locação</option><option value="REPLACEMENT">Reposição do equipamento — somente o valor da reposição</option><option value="EARLY_RETURN">Devolução antecipada — desconto pró-rata automático</option></select><span className="font-normal text-slate-500">Use “Reposição do equipamento” quando o ativo inteiro será substituído (roubo, perda ou queima). Use “Débito com locação” para fonte, carregador ou reparo sem substituir o ativo.</span></label>
      {type === "EARLY_RETURN" ? <><input type="hidden" name="amount" value="1"/><label className="grid gap-1 text-xs font-bold text-slate-600">Data de devolução<input className={field} name="effectiveDate" type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} required aria-describedby="early-return-help"/><span id="early-return-help" className="font-normal text-slate-500">A cobrança será proporcional aos dias utilizados até esta data, e as competências seguintes deixarão de cobrar o ativo.</span></label><div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-900 md:col-span-2"><strong className="block">Valor cobrado automaticamente</strong>O BM mostrará a locação integral e um desconto pelos dias não utilizados, chegando ao valor proporcional efetivamente utilizado.</div></> : <label className="grid gap-1 text-xs font-bold text-slate-600">Valor<input className={field} name="amount" required inputMode="decimal" placeholder="Ex.: 199,00"/></label>}
      <label className="grid gap-1 text-xs font-bold text-slate-600">Motivo<input className={field} name="reason" required minLength={2} maxLength={160} placeholder="Ex.: avaria ou abatimento"/></label>
      <label className="grid gap-1 text-xs font-bold text-slate-600 md:col-span-3">Observação adicional (opcional)<textarea className={field} name="description" placeholder="Detalhes e evidências do lançamento" rows={2}/></label>
    </fieldset>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <p className="text-xs text-slate-500">Reparo/peça soma à locação. Reposição do equipamento substitui a locação pelo valor de reposição. Devolução antecipada aplica desconto e cobra somente os dias utilizados.</p>
      <div className="flex items-center gap-3">{state.error ? <p role="alert" className="text-sm text-red-700">{state.error}</p> : state.success ? <p role="status" className="text-sm text-emerald-700">{state.success}</p> : null}<button disabled={pending || !selected || !selectedTarget} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#ef762f] px-5 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : null}Salvar ajuste</button></div>
    </div>
  </form>;
}

function todayValue() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()); }

function Data({ label, value }: { label: string; value: string }) { return <div><span className="font-bold uppercase tracking-wide text-emerald-700">{label}</span><strong className="mt-1 block text-sm text-slate-800">{value}</strong></div>; }
