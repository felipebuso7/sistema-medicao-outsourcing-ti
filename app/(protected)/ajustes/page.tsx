import { approveAdjustment } from "./actions";
import { AdjustmentForm, type AdjustmentAsset } from "@/components/adjustments/adjustment-form";
import { AdjustmentRowActions } from "@/components/adjustments/adjustment-row-actions";
import { formatBrl } from "@/features/pricing/domain/pricing";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

type Relation<T> = T | T[] | null;
type AssetRow = { id: string; hostname: string | null; serial: string | null; employee_name: string | null; manufacturer: string | null; model: string | null; companies: Relation<{ name: string }>; billing_units: Relation<{ name: string }>; asset_types: Relation<{ display_name: string }> };
type AdjustmentTarget = { id: string; companyId: string; companyName: string; billingUnitName: string };
type Adjustment = { id: string; type: string; reason: string; description: string; amount: string | number; status: string; created_at: string; company_id: string | null; billing_unit_id: string | null; billing_periods: Relation<{ reference_year: number; reference_month: number }>; assets: Relation<{ hostname: string | null; serial: string | null; employee_name: string | null }> };
const related = <T,>(value: Relation<T>) => Array.isArray(value) ? value[0] ?? null : value;

export default async function AdjustmentsPage() {
  let assets: AdjustmentAsset[] = [], adjustments: Adjustment[] = [], targets: AdjustmentTarget[] = [];
  const configured = hasSupabaseEnvironment();
  if (configured) {
    const client = await createClient();
    const [assetRows, adjustmentResult, targetRows] = await Promise.all([
      loadAllActiveAssets(client),
      client.from("billing_adjustments").select("id,type,reason,description,amount,status,created_at,company_id,billing_unit_id,billing_periods(reference_year,reference_month),assets(hostname,serial,employee_name)").neq("status", "CANCELLED").order("created_at", { ascending: false }).limit(100),
      client.from("billing_units").select("id,company_id,name,companies(name)").eq("active", true).eq("billing_enabled", true).order("name"),
    ]);
    assets = assetRows.flatMap((asset) => {
      const company = related(asset.companies), unit = related(asset.billing_units), type = related(asset.asset_types);
      if (!asset.serial || !company || !unit) return [];
      return [{ id: asset.id, serial: asset.serial, hostname: asset.hostname, employeeName: asset.employee_name, companyName: company.name, billingUnitName: unit.name, assetTypeName: type?.display_name ?? "Equipamento", manufacturer: asset.manufacturer, model: asset.model }];
    });
    adjustments = (adjustmentResult.data ?? []) as unknown as Adjustment[];
    targets = (targetRows.data ?? []).flatMap((row) => { const company = related(row.companies as Relation<{ name: string }>); return company ? [{ id: row.id, companyId: row.company_id, companyName: company.name, billingUnitName: row.name }] : []; });
  }

  return <div className="mx-auto max-w-7xl space-y-6">
    <section><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Boletim de medição</p><h2 className="mt-2 text-2xl font-bold">Créditos e débitos por ativo</h2><p className="mt-1 text-sm text-slate-500">Localize pelo serial; empresa, obra, responsável e equipamento são preenchidos pelo inventário Milldesk.</p></section>
    {configured ? <AdjustmentForm assets={assets} targets={targets}/> : <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">Conecte o Supabase para registrar ajustes.</div>}
    <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full min-w-[1000px] text-left text-xs"><thead className="bg-slate-50"><tr>{["Data", "Competência do BM", "Serial / ativo", "Responsável", "Lançamento", "Motivo", "Valor", "Status", "Ação"].map((label) => <th className="px-4 py-3" key={label}>{label}</th>)}</tr></thead><tbody>{adjustments.length ? adjustments.map((adjustment) => {
      const period = related(adjustment.billing_periods), asset = related(adjustment.assets), eventDate = adjustment.description.match(/\[DATA_AJUSTE:(\d{4}-\d{2}-\d{2})\]/)?.[1];
      return <tr className="border-t" key={adjustment.id}><td className="px-4 py-3">{eventDate ? dateBr(eventDate) : dateTimeBr(adjustment.created_at)}</td><td className="px-4 py-3">{String(period?.reference_month).padStart(2, "0")}/{period?.reference_year}</td><td className="px-4 py-3"><strong className="block">{asset?.serial ?? "Ajuste geral"}</strong><span className="text-slate-500">{asset?.hostname ?? "—"}</span></td><td className="px-4 py-3">{asset?.employee_name ?? "—"}</td><td className={`px-4 py-3 font-bold ${adjustment.type === "CREDIT" ? "text-emerald-700" : "text-orange-700"}`}>{adjustment.type === "CREDIT" ? "CRÉDITO" : "DÉBITO"}</td><td className="px-4 py-3">{adjustment.reason}</td><td className="px-4 py-3 font-bold">{formatBrl(adjustment.amount)}</td><td className="px-4 py-3">{statusLabel(adjustment.status)}</td><td className="px-4 py-3">{adjustment.status === "DRAFT" ? <div className="flex items-center gap-2"><form action={approveAdjustment}><input type="hidden" name="id" value={adjustment.id}/><button className="rounded border px-2 py-1 font-bold">Aprovar</button></form><AdjustmentRowActions id={adjustment.id} type={adjustment.type} reason={adjustment.reason} description={adjustment.description} amount={adjustment.amount} targetBillingUnitId={adjustment.billing_unit_id ?? ""} targets={targets} enabled/></div> : <AdjustmentRowActions id={adjustment.id} type={adjustment.type} reason={adjustment.reason} description={adjustment.description} amount={adjustment.amount} targetBillingUnitId={adjustment.billing_unit_id ?? ""} targets={targets} enabled={adjustment.status === "APPROVED"}/>}</td></tr>;
    }) : <tr><td colSpan={9} className="p-12 text-center text-slate-500">Nenhum ajuste registrado.</td></tr>}</tbody></table></section>
  </div>;
}

async function loadAllActiveAssets(client: Awaited<ReturnType<typeof createClient>>) {
  const assets: AssetRow[] = [];
  for (let from = 0; ; from += 1000) {
    const result = await client.from("assets").select("id,hostname,serial,employee_name,manufacturer,model,companies(name),billing_units(name),asset_types(display_name)").eq("enabled", true).not("serial", "is", null).order("serial").order("id").range(from, from + 999);
    if (result.error) break;
    const page = (result.data ?? []) as unknown as AssetRow[];
    assets.push(...page);
    if (page.length < 1000) break;
  }
  return assets;
}

function dateBr(value: string) { const [year, month, day] = value.split("-"); return `${day}/${month}/${year}`; }
function dateTimeBr(value: string) { return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(value)); }
function statusLabel(value: string) { return ({ DRAFT: "Rascunho", APPROVED: "Programado", CONSUMED: "Contabilizado", CANCELLED: "Cancelado" } as Record<string, string>)[value] ?? value; }
