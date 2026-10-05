import type { SupabaseClient } from "@supabase/supabase-js";
import { currentCompetence } from "@/lib/domain";

type Relation<T> = T | T[] | null;
type BillingRow = { status: string; final_amount: number | string | null; companies?: Relation<{ name: string }>; billing_items?: Array<{ asset_type_snapshot: string | null; final_amount: number | string | null }> };
const related = <T,>(value: Relation<T> | undefined) => Array.isArray(value) ? value[0] ?? null : value ?? null;
export type DashboardBar = { label: string; value: number; quantity: number };

export type DashboardSummary = {
  competence: string;
  activeAssets: number;
  unmappedAssets: number;
  companies: number;
  units: number;
  billings: number;
  sentBillings: number;
  totalAmount: number;
  revenueByCompany: DashboardBar[];
  revenueByAssetType: DashboardBar[];
  statusBreakdown: DashboardBar[];
  lastImport: { status: string; startedAt: string; received: number; inserted: number; updated: number; errors: number } | null;
  unavailable: string[];
};

export function aggregateBillings(rows: BillingRow[]) {
  const sentStatuses = new Set(["SENT", "CONTESTED", "APPROVED", "INVOICED"]);
  return {
    billings: rows.length,
    sentBillings: rows.filter(row => sentStatuses.has(row.status)).length,
    totalAmount: rows.reduce((sum, row) => sum + Number(row.final_amount ?? 0), 0),
  };
}

function sortedBars(values: Map<string, DashboardBar>) {
  return [...values.values()].sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, "pt-BR"));
}

const workflowLabel = (status: string) => ({
  DRAFT: "Em fechamento", CALCULATED: "Em fechamento", READY: "Pendente de envio", SCHEDULED: "Pendente de envio",
  SENT: "Aguardando contestação", CONTESTED: "Pendente de validação", APPROVED: "Liberado ao Fiscal", INVOICED: "Faturado",
} as Record<string, string>)[status] ?? status;

export function aggregateDashboardCharts(rows: BillingRow[]) {
  const companies = new Map<string, DashboardBar>();
  const assetTypes = new Map<string, DashboardBar>();
  const statuses = new Map<string, DashboardBar>();
  for (const billing of rows) {
    const total = Number(billing.final_amount ?? 0);
    const company = related(billing.companies)?.name ?? "Empresa não informada";
    const companyBar = companies.get(company) ?? { label: company, value: 0, quantity: 0 };
    companyBar.value += total; companyBar.quantity += 1; companies.set(company, companyBar);
    const status = workflowLabel(billing.status);
    const statusBar = statuses.get(status) ?? { label: status, value: 0, quantity: 0 };
    statusBar.value += total; statusBar.quantity += 1; statuses.set(status, statusBar);
    for (const item of billing.billing_items ?? []) {
      const label = item.asset_type_snapshot?.trim() || "Tipo não informado";
      const typeBar = assetTypes.get(label) ?? { label, value: 0, quantity: 0 };
      typeBar.value += Number(item.final_amount ?? 0); typeBar.quantity += 1; assetTypes.set(label, typeBar);
    }
  }
  return { revenueByCompany: sortedBars(companies), revenueByAssetType: sortedBars(assetTypes), statusBreakdown: sortedBars(statuses) };
}

export async function loadDashboardSummary(client: SupabaseClient, requestedCompetence?: string): Promise<DashboardSummary> {
  const competence = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedCompetence ?? "") ? requestedCompetence! : currentCompetence();
  const [year, month] = competence.split("-").map(Number);
  const unavailable: string[] = [];
  const [assets, unmapped, companies, units, period, latestImport] = await Promise.all([
    client.from("assets").select("id", { count: "exact", head: true }).eq("enabled", true),
    client.from("assets").select("id", { count: "exact", head: true }).eq("enabled", true).or("company_id.is.null,billing_unit_id.is.null"),
    client.from("companies").select("id", { count: "exact", head: true }).eq("active", true),
    client.from("billing_units").select("id", { count: "exact", head: true }).eq("active", true),
    client.from("billing_periods").select("id").is("company_id", null).eq("reference_year", year).eq("reference_month", month).maybeSingle(),
    client.from("inventory_imports").select("status,started_at,received_count,inserted_count,updated_count,error_count").order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const checks = [["ativos", assets.error], ["vínculos comerciais", unmapped.error], ["empresas", companies.error], ["departamentos", units.error], ["competência", period.error], ["sincronização", latestImport.error]] as const;
  for (const [label, error] of checks) if (error) unavailable.push(label);

  let billingRows: BillingRow[] = [];
  if (period.data?.id) {
    const result = await client.from("billings").select("status,final_amount,companies(name),billing_items(asset_type_snapshot,final_amount)").eq("billing_period_id", period.data.id).eq("is_active_version", true).neq("status", "CANCELLED");
    if (result.error) unavailable.push("boletins");
    else billingRows = result.data ?? [];
  }
  const imported = latestImport.data;
  return {
    competence,
    activeAssets: assets.count ?? 0,
    unmappedAssets: unmapped.count ?? 0,
    companies: companies.count ?? 0,
    units: units.count ?? 0,
    ...aggregateBillings(billingRows),
    ...aggregateDashboardCharts(billingRows),
    lastImport: imported ? { status: imported.status, startedAt: imported.started_at, received: imported.received_count ?? 0, inserted: imported.inserted_count ?? 0, updated: imported.updated_count ?? 0, errors: imported.error_count ?? 0 } : null,
    unavailable,
  };
}
