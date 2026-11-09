"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { Calculator, LoaderCircle, Save } from "lucide-react";
import { calculateContractTerminationTimeline } from "@/features/contracts/domain/contract-termination-timeline";
import { saveTerminationTimelineBatch, type TerminationTimelineState } from "@/app/(protected)/rescisao/actions";

export type TerminationAssetOption = { id: string; hostname: string | null; serial: string | null; patrimony: string | null; employeeName: string | null; deliveredAt: string | null };

type Props = { contractId: string; companyName: string; contractReference: string; contractStartsAt: string; contractEndsAt: string; initialReturnDate: string; assets: TerminationAssetOption[] };
type TemporalResult = { asset: TerminationAssetOption; timeline: ReturnType<typeof calculateContractTerminationTimeline> } | { asset: TerminationAssetOption; error: string };

const br = (value: string) => value.split("-").reverse().join("/");
const identity = (asset: TerminationAssetOption) => asset.hostname ?? asset.serial ?? asset.patrimony ?? "Ativo sem identificação";
const initialState: TerminationTimelineState = {};

export function TerminationAssetSelector({ contractId, companyName, contractReference, contractStartsAt, contractEndsAt, initialReturnDate, assets }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [returnDate, setReturnDate] = useState(initialReturnDate);
  const [showResult, setShowResult] = useState(false);
  const [state, saveAction, saving] = useActionState(saveTerminationTimelineBatch, initialState);
  const allSelected = assets.length > 0 && selected.length === assets.length;
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const results: TemporalResult[] = useMemo(() => selected.map((id) => {
    const asset = assets.find((item) => item.id === id);
    if (!asset) return null;
    try { return { asset, timeline: calculateContractTerminationTimeline({ contractStartsAt, contractEndsAt, deliveredAt: asset.deliveredAt, proposedReturnAt: returnDate }) }; }
    catch (error) { return { asset, error: error instanceof Error ? error.message : "Não foi possível calcular este ativo." }; }
  }).filter((item): item is NonNullable<typeof item> => Boolean(item)), [assets, contractEndsAt, contractStartsAt, returnDate, selected]);

  function toggle(id: string) { setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]); setShowResult(false); }
  function toggleAll() { setSelected(allSelected ? [] : assets.map((asset) => asset.id)); setShowResult(false); }
  const temporalResults = results.filter((result): result is Extract<TemporalResult, { timeline: ReturnType<typeof calculateContractTerminationTimeline> }> => "timeline" in result);
  const totalRemainingDays = temporalResults.reduce((total, result) => total + result.timeline.remainingContractDaysAtReturn, 0);

  useEffect(() => { if (state.success) setShowResult(true); }, [state.success]);

  return <form action={saveAction} className="overflow-hidden rounded-xl border border-violet-200 bg-white">
    <input type="hidden" name="contractId" value={contractId}/>
    <input type="hidden" name="returnDate" value={returnDate}/>
    <input type="hidden" name="assetIds" value={JSON.stringify(selected)}/>
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-violet-100 bg-violet-50 p-5">
      <div><p className="text-xs font-bold uppercase tracking-[.18em] text-violet-700">Etapa 2 · ativos da rescisão</p><h3 className="mt-1 text-lg font-bold text-violet-950">Boletim de rescisão · {companyName}</h3><p className="mt-1 text-xs text-violet-900">{contractReference} · vigência até {br(contractEndsAt)}. Selecione todos os ativos que participarão desta prévia.</p></div>
      <label className="grid gap-1 text-xs font-bold text-violet-950">Data prevista de devolução<input type="date" value={returnDate} onChange={(event) => { setReturnDate(event.target.value); setShowResult(false); }} className="rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-normal text-slate-800" required/></label>
    </header>
    <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="w-14 px-5 py-3 text-center"><input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Selecionar todos os ativos"/></th><th className="px-4 py-3">Ativo</th><th className="px-4 py-3">Responsável</th><th className="px-4 py-3">Entrega</th><th className="px-4 py-3">Patrimônio</th></tr></thead><tbody>{assets.map((asset) => <tr className="border-t" key={asset.id}><td className="px-5 py-3 text-center"><input type="checkbox" checked={selectedSet.has(asset.id)} onChange={() => toggle(asset.id)} aria-label={`Selecionar ${identity(asset)}`}/></td><td className="px-4 py-3"><strong>{identity(asset)}</strong><span className="ml-2 text-xs text-slate-500">{asset.serial ?? "Sem serial"}</span></td><td className="px-4 py-3">{asset.employeeName ?? "Sem responsável"}</td><td className="px-4 py-3">{asset.deliveredAt ? br(asset.deliveredAt) : "Não informada"}</td><td className="px-4 py-3">{asset.patrimony ?? "—"}</td></tr>)}{!assets.length ? <tr><td colSpan={5} className="p-8 text-center text-sm text-slate-500">Não há ativos ativos para esta empresa.</td></tr> : null}</tbody></table></div>
    <footer className="flex flex-wrap items-center justify-between gap-4 border-t bg-slate-50 p-5"><p className="text-sm text-slate-600"><strong>{selected.length}</strong> ativo(s) selecionado(s)</p><button type="button" disabled={!selected.length} onClick={() => setShowResult(true)} className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"><Calculator className="h-4 w-4"/>Gerar prévia de rescisão</button></footer>
    {showResult ? <section className="border-t border-violet-100 p-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-violet-700">Etapa 3 · prévia do boletim</p><h4 className="mt-1 font-bold text-violet-950">Rescisão prevista para {br(returnDate)}</h4></div><div className="rounded-lg bg-violet-50 px-4 py-2 text-sm text-violet-950"><strong>{temporalResults.length}</strong> ativo(s) elegíveis · <strong>{totalRemainingDays}</strong> dias de saldo somados</div></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-4 py-3">Ativo</th><th className="px-4 py-3">Entrega</th><th className="px-4 py-3 text-right">Uso efetivo</th><th className="px-4 py-3 text-right">Saldo contratual</th><th className="px-4 py-3">Situação</th></tr></thead><tbody>{results.map((result) => <tr className="border-t" key={result.asset.id}><td className="px-4 py-3 font-semibold">{identity(result.asset)}</td><td className="px-4 py-3">{result.asset.deliveredAt ? br(result.asset.deliveredAt) : "—"}</td>{"timeline" in result ? <><td className="px-4 py-3 text-right">{result.timeline.assetUsageDays} dias</td><td className="px-4 py-3 text-right font-semibold">{result.timeline.remainingContractDaysAtReturn} dias</td><td className="px-4 py-3 text-xs text-slate-600">{result.timeline.returnAfterContractEnd ? "Sem saldo após o término" : "Aguardando regra financeira"}</td></> : <td className="px-4 py-3 text-sm text-amber-800" colSpan={3}>{result.error}</td>}</tr>)}</tbody></table></div><div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"><strong>Valor da rescisão: aguardando regra contratual.</strong> A prévia já consolida os ativos e os tempos; a multa não será inventada nem lançada até a fórmula comercial ser aprovada.</div>{state.error ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p> : null}{state.success ? <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{state.success}</p> : null}<div className="mt-4 flex justify-end"><button disabled={saving || temporalResults.length !== selected.length} className="inline-flex items-center gap-2 rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{saving ? <LoaderCircle className="h-4 w-4 animate-spin"/> : <Save className="h-4 w-4"/>}{saving ? "Registrando prévia..." : "Registrar prévia temporal"}</button></div></section> : null}
  </form>;
}
