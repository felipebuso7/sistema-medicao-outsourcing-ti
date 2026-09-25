"use client";

import { useActionState, useEffect, useState } from "react";
import { LoaderCircle, Pencil, X } from "lucide-react";
import { saveDepartmentSettings, type RegistryActionState } from "@/app/(protected)/cadastros/actions";

const initial: RegistryActionState = {};
type Contact = { id: string; name: string; email: string; type: string } | null;
type Unit = { id: string; name: string; billing_enabled: boolean };

export function DepartmentSettings({ unit, companyName, contact }: { unit: Unit; companyName: string; contact: Contact }) {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#0c2c3d] hover:bg-slate-50"><Pencil className="h-3.5 w-3.5"/>Editar</button>
    {open ? <DepartmentSettingsDialog unit={unit} companyName={companyName} contact={contact} onClose={() => setOpen(false)}/> : null}
  </>;
}

function DepartmentSettingsDialog({ unit, companyName, contact, onClose }: { unit: Unit; companyName: string; contact: Contact; onClose: () => void }) {
  const [billingEnabled, setBillingEnabled] = useState(unit.billing_enabled);
  const [state, action, pending] = useActionState(saveDepartmentSettings, initial);

  useEffect(() => {
    if (state.success) onClose();
  }, [state.success, onClose]);

  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-5"><form action={action} className="w-full max-w-lg space-y-5 rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-[#ef762f]">Configuração do departamento</p><h2 className="mt-1 text-xl font-bold">{unit.name}</h2><p className="mt-1 text-xs text-slate-500">{companyName}</p></div><button type="button" aria-label="Fechar" onClick={onClose} className="p-2 text-slate-400"><X className="h-5 w-5"/></button></div>
    <input type="hidden" name="unitId" value={unit.id}/><input type="hidden" name="contactId" value={contact?.id ?? ""}/>
    <fieldset><legend className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Gerar boletim de medição para este departamento?</legend><div className="grid grid-cols-2 gap-3"><label className={`cursor-pointer rounded-xl border p-4 text-sm font-bold ${billingEnabled ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200"}`}><input className="mr-2" name="billingEnabled" type="radio" value="yes" checked={billingEnabled} onChange={() => setBillingEnabled(true)}/>Sim, gerar BM</label><label className={`cursor-pointer rounded-xl border p-4 text-sm font-bold ${!billingEnabled ? "border-slate-500 bg-slate-100" : "border-slate-200"}`}><input className="mr-2" name="billingEnabled" type="radio" value="no" checked={!billingEnabled} onChange={() => setBillingEnabled(false)}/>Não gerar BM</label></div></fieldset>
    <section className="space-y-3"><div><h3 className="text-sm font-bold">Responsável pelo boletim</h3><p className="text-xs text-slate-500">O e-mail será usado para o envio mensal deste departamento.</p></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Nome<input name="contactName" defaultValue={contact?.name ?? ""} required={billingEnabled} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm"/></label><label className="text-xs font-semibold text-slate-600">E-mail<input name="contactEmail" type="email" defaultValue={contact?.email ?? ""} required={billingEnabled} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm"/></label><label className="text-xs font-semibold text-slate-600">Tipo de envio<select name="contactType" defaultValue={contact?.type ?? "TO"} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm"><option value="TO">Destinatário principal</option><option value="CC">Cópia</option><option value="BCC">Cópia oculta</option></select></label></div></section>
    {!billingEnabled ? <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">Os ativos deste departamento serão desconsiderados na geração de boletins.</p> : null}
    {state.error ? <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p> : null}
    <div className="flex justify-end gap-3"><button type="button" onClick={onClose} className="rounded-lg border px-4 py-2.5 text-sm font-semibold">Cancelar</button><button disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-[#ef762f] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{pending ? <LoaderCircle className="h-4 w-4 animate-spin"/> : null}Salvar departamento</button></div>
  </form></div>;
}
