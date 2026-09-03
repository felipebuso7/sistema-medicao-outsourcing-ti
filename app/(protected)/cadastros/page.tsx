import { Building2, Filter, Mail, Search, WalletCards } from "lucide-react";
import { DepartmentSettings } from "@/components/commercial/department-settings";
import { SyncCommercialStructureButton } from "@/components/commercial/sync-commercial-structure-button";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

type Company = { id: string; name: string };
type Unit = { id: string; company_id: string; name: string; billing_enabled: boolean; active: boolean };
type Contact = { id: string; billing_unit_id: string; name: string; email: string; type: string; active: boolean; send_measurement: boolean };
const clean = (value: unknown) => typeof value === "string" ? value.trim().slice(0, 100) : "";

export default async function RegistriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams; const companyFilter = clean(params.empresa); const departmentFilter = clean(params.departamento).toLocaleLowerCase("pt-BR");
  let companies: Company[] = [], units: Unit[] = [], contacts: Contact[] = [];
  const configured = hasSupabaseEnvironment();
  if (configured) {
    const supabase = await createClient();
    const [c, u, r] = await Promise.all([
      supabase.from("companies").select("id,name").eq("active", true).order("name"),
      supabase.from("billing_units").select("id,company_id,name,billing_enabled,active").eq("active", true).order("name"),
      supabase.from("billing_contacts").select("id,billing_unit_id,name,email,type,active,send_measurement").eq("active", true).eq("send_measurement", true).order("created_at"),
    ]);
    companies = c.data ?? []; units = u.data ?? []; contacts = r.data ?? [];
  }
  const visible = units.filter(unit => (!companyFilter || unit.company_id === companyFilter) && (!departmentFilter || unit.name.toLocaleLowerCase("pt-BR").includes(departmentFilter)));
  const billable = units.filter(unit => unit.billing_enabled).length;
  const withoutEmail = units.filter(unit => unit.billing_enabled && !contacts.some(contact => contact.billing_unit_id === unit.id)).length;
  return <div className="mx-auto max-w-7xl space-y-6">
    <section className="flex flex-col justify-between gap-4 md:flex-row md:items-end"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Configuração comercial</p><h2 className="mt-2 text-2xl font-bold">Departamentos e responsáveis</h2><p className="mt-1 text-sm text-slate-500">Empresas e departamentos vêm do Milldesk. Aqui você apenas decide o que será cobrado e quem receberá o boletim.</p></div>{configured ? <SyncCommercialStructureButton/> : null}</section>
    <section className="grid gap-4 sm:grid-cols-3"><article className="rounded-xl border bg-white p-5"><Building2 className="h-5 w-5 text-[#ef762f]"/><p className="mt-3 text-xs font-bold uppercase text-slate-500">Departamentos</p><strong className="mt-1 block text-2xl">{units.length}</strong></article><article className="rounded-xl border bg-white p-5"><WalletCards className="h-5 w-5 text-emerald-600"/><p className="mt-3 text-xs font-bold uppercase text-slate-500">Geram boletim</p><strong className="mt-1 block text-2xl">{billable}</strong></article><article className={`rounded-xl border p-5 ${withoutEmail ? "border-amber-200 bg-amber-50" : "bg-white"}`}><Mail className="h-5 w-5 text-amber-600"/><p className="mt-3 text-xs font-bold uppercase text-slate-500">Boletins sem e-mail</p><strong className="mt-1 block text-2xl">{withoutEmail}</strong></article></section>
    <form className="grid gap-3 rounded-xl border bg-white p-4 md:grid-cols-[minmax(220px,1fr)_minmax(260px,1fr)_auto]"><label className="flex items-center gap-2 rounded-lg border px-3"><Building2 className="h-4 w-4 text-slate-400"/><select name="empresa" defaultValue={companyFilter} className="w-full bg-transparent py-2.5 text-sm outline-none"><option value="">Todas as empresas</option>{companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label><label className="flex items-center gap-2 rounded-lg border px-3"><Search className="h-4 w-4 text-slate-400"/><input name="departamento" defaultValue={clean(params.departamento)} placeholder="Buscar departamento..." className="w-full py-2.5 text-sm outline-none"/></label><button className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white"><Filter className="h-4 w-4"/>Filtrar</button></form>
    <section className="overflow-hidden rounded-xl border bg-white"><header className="flex items-center justify-between border-b p-5"><div><h3 className="font-bold">Relação por departamento</h3><p className="mt-1 text-xs text-slate-500">{visible.length} resultado(s)</p></div></header><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Empresa</th><th className="px-5 py-3">Departamento</th><th className="px-5 py-3">Cobrar?</th><th className="px-5 py-3">Responsável</th><th className="px-5 py-3">E-mail do boletim</th><th className="px-5 py-3 text-right">Ação</th></tr></thead><tbody>{visible.map(unit => { const company = companies.find(item => item.id === unit.company_id); const contact = contacts.find(item => item.billing_unit_id === unit.id) ?? null; return <tr key={unit.id} className="border-t hover:bg-slate-50/60"><td className="px-5 py-4 text-slate-600">{company?.name ?? "—"}</td><td className="px-5 py-4 font-bold text-[#0c2c3d]">{unit.name}</td><td className="px-5 py-4"><span className={unit.billing_enabled ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700" : "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500"}>{unit.billing_enabled ? "SIM" : "NÃO"}</span></td><td className="px-5 py-4">{contact?.name ?? "—"}</td><td className="px-5 py-4 text-slate-600">{contact?.email ?? "—"}</td><td className="px-5 py-4 text-right"><DepartmentSettings unit={unit} companyName={company?.name ?? "Empresa"} contact={contact}/></td></tr>; })}{!visible.length ? <tr><td colSpan={6} className="p-12 text-center text-slate-500">Nenhum departamento encontrado para os filtros informados.</td></tr> : null}</tbody></table></div></section>
  </div>;
}
