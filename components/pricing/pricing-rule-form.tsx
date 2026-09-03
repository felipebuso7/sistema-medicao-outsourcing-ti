"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Pencil, X } from "lucide-react";
import { createPricingRule, type PricingActionState } from "@/app/(protected)/precificacao/actions";

const initial: PricingActionState = {};
import type { PricingFormRule } from "@/features/pricing/domain/form-rule";
type CurrentRule = PricingFormRule | null;

export function PricingRuleForm({ assetTypeId, assetTypeName, current = null }: { assetTypeId: string; assetTypeName: string; current?: CurrentRule }) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  return <div>
    <button onClick={() => { setNotice(""); setOpen(true); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold"><Pencil className="mr-1 inline h-3.5 w-3.5" />Definir cobrança</button>
    {notice && <p role="status" className="mt-2 text-xs text-emerald-700">{notice}</p>}
    {open && <PricingRuleDialog assetTypeId={assetTypeId} assetTypeName={assetTypeName} current={current} onClose={() => setOpen(false)} onSaved={(message) => { setNotice(message); setOpen(false); }} />}
  </div>;
}

export function PricingRuleDialog({ assetTypeId, assetTypeName, current, onClose, onSaved }: { assetTypeId: string; assetTypeName: string; current: CurrentRule; onClose: () => void; onSaved: (message: string) => void }) {
  const [mode, setMode] = useState(current ? "edit" : "create");
  const [price, setPrice] = useState(current?.monthlyPrice ?? "");
  const [from, setFrom] = useState(current?.effectiveFrom ?? new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState(current?.effectiveTo ?? "");
  const [description, setDescription] = useState(current?.description ?? "");
  const [enabled, setEnabled] = useState(current?.billingEnabled ?? true);
  const [state, action, pending] = useActionState(async (previous: PricingActionState, data: FormData) => {
    try {
      const result = await createPricingRule(previous, data);
      if (result.success) onSaved(result.success);
      return result;
    } catch {
      return { error: "Não foi possível confirmar o salvamento. Confira a lista antes de tentar novamente." };
    }
  }, initial);
  return <>
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-5"><form role="dialog" aria-modal="true" aria-label={`Política comercial: ${assetTypeName}`} action={action} className="w-full max-w-lg space-y-5 rounded-2xl bg-white p-6 shadow-2xl">
      <div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-[#ef762f]">Política comercial</p><h2 className="mt-1 text-xl font-bold">{assetTypeName}</h2><p className="mt-1 text-xs text-slate-500">{mode === "edit" ? "A edição é auditada e não recalcula boletins emitidos." : "Uma nova vigência preserva a política anterior no histórico."}</p></div><button type="button" aria-label="Fechar" disabled={pending} onClick={onClose} className="p-2 text-slate-400"><X className="h-5 w-5" /></button></div>
      <input type="hidden" name="assetTypeId" value={assetTypeId} />
      <input type="hidden" name="ruleId" value={mode === "edit" ? current?.id ?? "" : ""} />
      <input type="hidden" name="expectedRule" value={mode === "edit" ? current?.snapshot ?? "" : ""} />
      {current && <label className="block text-xs font-semibold">Operação<select disabled={pending} value={mode} onChange={(event) => setMode(event.target.value)} className="mt-1 w-full rounded-lg border p-2"><option value="edit">Editar política cadastrada</option><option value="create">Criar nova vigência</option></select></label>}
      <fieldset disabled={pending} className="space-y-5">
      <fieldset><legend className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Cobrar este tipo de ativo?</legend><div className="grid grid-cols-2 gap-3"><label className={`cursor-pointer rounded-xl border p-4 text-sm font-bold ${enabled ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200"}`}><input className="mr-2" name="billingEnabled" type="radio" value="yes" checked={enabled} onChange={() => setEnabled(true)} />Sim, cobrar</label><label className={`cursor-pointer rounded-xl border p-4 text-sm font-bold ${!enabled ? "border-slate-500 bg-slate-100" : "border-slate-200"}`}><input className="mr-2" name="billingEnabled" type="radio" value="no" checked={!enabled} onChange={() => setEnabled(false)} />Não cobrar</label></div></fieldset>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Preço mensal<input name="monthlyPrice" inputMode="decimal" disabled={!enabled} required={enabled} value={price} onChange={(event) => setPrice(event.target.value)} placeholder="R$ 199,00" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm disabled:bg-slate-100" /></label><span className="hidden sm:block"/><label className="text-xs font-semibold text-slate-600">Vigência inicial<input name="effectiveFrom" type="date" required value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label><label className="text-xs font-semibold text-slate-600">Vigência final <span className="font-normal">(opcional)</span><input name="effectiveTo" type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label></div>
      {!enabled ? <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">Os ativos deste tipo serão desconsiderados no boletim durante esta vigência.</p> : null}
      <label className="block text-xs font-semibold text-slate-600">Observação<textarea value={description} onChange={(event) => setDescription(event.target.value)} name="description" rows={2} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label>
      </fieldset>
      {state.error ? <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p> : null}{state.success ? <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{state.success}</p> : null}
      <div className="flex justify-end gap-3"><button type="button" disabled={pending} onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold">Cancelar</button><button disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-[#ef762f] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}Salvar política</button></div>
    </form></div>
  </>;
}
