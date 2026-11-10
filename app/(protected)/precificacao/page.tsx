import { pricingFormRule } from "@/features/pricing/domain/form-rule";
import { CalendarRange, CircleDollarSign, History, Tag } from "lucide-react";
import { formatBrl } from "@/features/pricing/domain/pricing";
import { PricingRuleForm } from "@/components/pricing/pricing-rule-form";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

type AssetType = { id: string; source_name: string; display_name: string; active: boolean };
type Rule = { id: string; asset_type_id: string; billing_enabled: boolean; monthly_price: string | number | null; effective_from: string; effective_to: string | null; description: string | null; created_at: string };

function currentDateInSaoPaulo() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
function formatDate(value: string) { return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`)); }

export default async function PricingPage() {
  let assetTypes: AssetType[] = [];
  let rules: Rule[] = [];
  const configured = hasSupabaseEnvironment();
  if (configured) {
    const supabase = await createClient();
    const [typesResult, rulesResult] = await Promise.all([
      supabase.from("asset_types").select("id,source_name,display_name,active").order("display_name"),
      supabase.from("pricing_rules").select("id,asset_type_id,billing_enabled,monthly_price,effective_from,effective_to,description,created_at").order("effective_from", { ascending: false }),
    ]);
    assetTypes = typesResult.data ?? [];
    rules = rulesResult.data ?? [];
  }
  const today = currentDateInSaoPaulo();
  const currentRules = new Map(rules.filter((rule) => rule.effective_from <= today && (!rule.effective_to || rule.effective_to >= today)).map((rule) => [rule.asset_type_id, rule]));
  const overlappingTypes = assetTypes.map((type) => ({ type, count: rules.filter((rule) => rule.asset_type_id === type.id && rule.effective_from <= today && (!rule.effective_to || rule.effective_to >= today)).length })).filter((item) => item.count > 1);
  const billableCount = [...currentRules.values()].filter((rule) => rule.billing_enabled).length;
  const missingCount = assetTypes.filter((type) => !currentRules.has(type.id)).length;
  return <div className="mx-auto max-w-7xl space-y-6">
    <section><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Configuração comercial</p><h2 className="mt-2 text-2xl font-bold">O que será cobrado?</h2><p className="mt-1 text-sm text-slate-500">Os tipos vêm automaticamente do Milldesk. Para cada tipo, escolha Sim ou Não; se Sim, informe o preço mensal e a vigência inicial e final.</p></section>
    <section className="grid gap-4 sm:grid-cols-3"><article className="rounded-xl border border-slate-200 bg-white p-5"><Tag className="h-5 w-5 text-[#ef762f]" /><p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-500">Tipos descobertos</p><strong className="mt-1 block text-2xl">{assetTypes.length}</strong></article><article className="rounded-xl border border-slate-200 bg-white p-5"><CircleDollarSign className="h-5 w-5 text-emerald-600" /><p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-500">Cobráveis hoje</p><strong className="mt-1 block text-2xl">{billableCount}</strong></article><article className="rounded-xl border border-slate-200 bg-white p-5"><CalendarRange className="h-5 w-5 text-amber-600" /><p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-500">Sem regra vigente</p><strong className="mt-1 block text-2xl">{missingCount}</strong></article></section>
    {!configured ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Conecte o Supabase para configurar preços.</div> : null}
    {overlappingTypes.length ? <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950"><h3 className="font-bold">Vigências sobrepostas detectadas</h3><p className="mt-1">Há tipos com mais de uma política válida hoje. O fechamento bloqueia esses ativos para evitar cobrança ambígua.</p><ul className="mt-3 grid gap-2 md:grid-cols-2">{overlappingTypes.map(({ type, count }) => <li className="rounded-lg border border-amber-200 bg-white px-3 py-2" key={type.id}><strong>{type.display_name}</strong><span className="ml-2 text-xs text-slate-600">{count} políticas válidas</span></li>)}</ul></section> : null}
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><header className="border-b border-slate-100 p-5"><h3 className="font-bold">Tipos do inventário</h3></header><div className="divide-y divide-slate-100">{assetTypes.length ? assetTypes.map((type) => { const current = currentRules.get(type.id); return <article key={type.id} className="flex flex-col gap-4 p-5 md:flex-row md:items-center"><div className="min-w-0 flex-1"><strong className="block text-sm">{type.display_name}</strong><span className="text-xs text-slate-500">Origem: {type.source_name}</span></div><div className="w-36"><span className="text-[10px] uppercase tracking-wider text-slate-500">Cobrar?</span><strong className={current?.billing_enabled ? "mt-1 block text-sm text-emerald-700" : "mt-1 block text-sm text-slate-500"}>{current ? current.billing_enabled ? "SIM" : "NÃO" : "SEM REGRA"}</strong></div><div className="w-40"><span className="text-[10px] uppercase tracking-wider text-slate-500">Valor mensal</span><strong className="mt-1 block text-sm">{current?.billing_enabled ? formatBrl(current.monthly_price) : "—"}</strong></div><div className="w-44"><span className="text-[10px] uppercase tracking-wider text-slate-500">Vigência</span><strong className="mt-1 block text-xs">{current ? `${formatDate(current.effective_from)} → ${current.effective_to ? formatDate(current.effective_to) : "aberta"}` : "—"}</strong></div><PricingRuleForm assetTypeId={type.id} assetTypeName={type.display_name} current={pricingFormRule(rules, type.id, today)} /></article>; }) : <p className="p-12 text-center text-sm text-slate-500">Os tipos aparecerão automaticamente após a primeira importação.</p>}</div></section>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><header className="flex items-center gap-2 border-b border-slate-100 p-5"><History className="h-5 w-5 text-slate-500" /><h3 className="font-bold">Histórico de versões</h3></header><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr>{["Tipo","Cobrar","Valor","Início","Fim","Descrição"].map((label) => <th className="px-4 py-3" key={label}>{label}</th>)}</tr></thead><tbody>{rules.length ? rules.map((rule) => { const type = assetTypes.find((item) => item.id === rule.asset_type_id); return <tr className="border-t border-slate-100" key={rule.id}><td className="px-4 py-3 font-semibold">{type?.display_name ?? "Tipo removido"}</td><td className="px-4 py-3">{rule.billing_enabled ? "SIM" : "NÃO"}</td><td className="px-4 py-3">{rule.billing_enabled ? formatBrl(rule.monthly_price) : "—"}</td><td className="px-4 py-3">{formatDate(rule.effective_from)}</td><td className="px-4 py-3">{rule.effective_to ? formatDate(rule.effective_to) : "Vigente"}</td><td className="px-4 py-3 text-slate-500">{rule.description ?? "—"}</td></tr>; }) : <tr><td colSpan={6} className="p-12 text-center text-sm text-slate-500">Nenhuma regra cadastrada.</td></tr>}</tbody></table></div></section>
  </div>;
}
