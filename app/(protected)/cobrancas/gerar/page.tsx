import Link from "next/link";
import { CalendarRange, CircleDollarSign, MailCheck, PackageSearch, WalletCards } from "lucide-react";
import { prepareBillingPeriod } from "../actions";
import { createClient } from "@/lib/supabase/server";
import { PendingSubmitButton } from "@/components/pending-submit-button";

function currentCompetence() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date()); }
export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const client = await createClient();
  const [types, rules, units, contacts] = await Promise.all([
    client.from("asset_types").select("id", { count: "exact", head: true }).eq("active", true),
    client.from("pricing_rules").select("asset_type_id,billing_enabled").lte("effective_from", new Date().toISOString().slice(0, 10)).or(`effective_to.is.null,effective_to.gte.${new Date().toISOString().slice(0, 10)}`),
    client.from("billing_units").select("id").eq("active", true).eq("billing_enabled", true),
    client.from("billing_contacts").select("billing_unit_id").eq("active", true).eq("send_measurement", true),
  ]);
  const priced = new Set((rules.data ?? []).map(row => row.asset_type_id)).size; const billableUnits = units.data?.length ?? 0; const coveredUnits = new Set((contacts.data ?? []).map(row => row.billing_unit_id)).size;
  const billableTypeIds = (rules.data ?? []).filter(row => row.billing_enabled).map(row => row.asset_type_id);
  const billableUnitIds = (units.data ?? []).map(row => row.id);
  const missingDelivery = billableTypeIds.length && billableUnitIds.length
    ? await client.from("assets").select("id", { count: "exact", head: true }).eq("enabled", true).is("delivered_at", null).in("asset_type_id", billableTypeIds).in("billing_unit_id", billableUnitIds)
    : { count: 0 };
  const missingDeliveryCount = missingDelivery.count ?? 0;
  const checks = [{ label: "Tipos com política", value: `${priced}/${types.count ?? 0}`, ready: priced === (types.count ?? 0), icon: CircleDollarSign, href: "/precificacao" }, { label: "Departamentos faturáveis", value: billableUnits, ready: billableUnits > 0, icon: WalletCards, href: "/cadastros" }, { label: "Departamentos com e-mail", value: `${coveredUnits}/${billableUnits}`, ready: billableUnits > 0 && coveredUnits >= billableUnits, icon: MailCheck, href: "/cadastros" }, { label: "Ativos usando data padrão", value: missingDeliveryCount, ready: true, icon: PackageSearch, href: "/inventario" }];
  return <div className="mx-auto max-w-5xl space-y-6"><section><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Boletim de medição</p><h2 className="mt-2 text-2xl font-bold">Iniciar fechamento mensal</h2><p className="mt-2 text-sm leading-6 text-slate-500">Selecione a competência. O fechamento será registrado, o sistema calculará o proporcional pela data de entrega e você poderá continuar pelo histórico mesmo depois de trocar de tela.</p></section>
    {params.error ? <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-950">{params.error}</p> : null}
    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{checks.map(({ label, value, ready, icon: Icon, href }) => <Link href={href} key={label} className={`rounded-xl border p-5 ${ready ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}><Icon className={`h-5 w-5 ${ready ? "text-emerald-700" : "text-amber-700"}`}/><p className="mt-3 text-xs font-bold uppercase text-slate-500">{label}</p><strong className="mt-1 block text-2xl">{value}</strong><span className="mt-2 block text-xs font-semibold underline">{ready ? "Configurado" : "Revisar"}</span></Link>)}</section>
    <form action={prepareBillingPeriod} className="rounded-xl border bg-white p-6"><div className="flex items-center gap-3"><CalendarRange className="h-6 w-6 text-[#ef762f]"/><div><h3 className="font-bold">Competência do boletim</h3><p className="text-xs text-slate-500">A competência ficará salva como fechamento iniciado antes da revisão.</p></div></div><div className="mt-5 flex flex-wrap items-end gap-3"><label className="text-xs font-bold text-slate-600">Mês de referência<input name="competence" type="month" defaultValue={currentCompetence()} required className="mt-1 block rounded-lg border px-3 py-2.5 text-sm"/></label><PendingSubmitButton pendingLabel="Iniciando e calculando..." className="rounded-lg bg-[#ef762f] px-5 py-2.5 text-sm font-bold text-white disabled:cursor-progress disabled:opacity-65">Iniciar fechamento e calcular</PendingSubmitButton></div></form>
  </div>;
}
