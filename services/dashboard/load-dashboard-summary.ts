import type { SupabaseClient } from "@supabase/supabase-js";
import { currentCompetence } from "@/lib/domain";

type BillingRow = { status: string; final_amount: number | string | null };

export type DashboardSummary = {
  competence: string;
  activeAssets: number;
  unmappedAssets: number;
  companies: number;
  units: number;
  billings: number;
  sentBillings: number;
  totalAmount: number;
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

export async function loadDashboardSummary(client: SupabaseClient): Promise<DashboardSummary> {
  const competence = currentCompetence();
  const [year, month] = competence.split("-").map(Number);
  const unavailable: string[] = [];
  const [assets, unmapped, companies, units, period, latestImport] = await Promise.all([
    client.from("assets").select("id", { count: "exact", head: true }).eq("enabled", true),
    client.from("assets").select("id", { count: "exact", head: true }).eq("enabled", true).or("company_id.is.null,billing_unit_id.is.null"),
    client.from("companies").select("id", { count: "exact", head: true }).eq("active", true),
    client.from("billing_units").select("id", { count: "exact", head: true }).eq("active", true),
    client.from("billing_periods").select("id").eq("reference_year", year).eq("reference_month", month).maybeSingle(),
    client.from("inventory_imports").select("status,started_at,received_count,inserted_count,updated_count,error_count").order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const checks = [["ativos", assets.error], ["vínculos comerciais", unmapped.error], ["empresas", companies.error], ["departamentos", units.error], ["competência", period.error], ["sincronização", latestImport.error]] as const;
  for (const [label, error] of checks) if (error) unavailable.push(label);

  let billingRows: BillingRow[] = [];
  if (period.data?.id) {
    const result = await client.from("billings").select("status,final_amount").eq("billing_period_id", period.data.id).eq("is_active_version", true).neq("status", "CANCELLED");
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
    lastImport: imported ? { status: imported.status, startedAt: imported.started_at, received: imported.received_count ?? 0, inserted: imported.inserted_count ?? 0, updated: imported.updated_count ?? 0, errors: imported.error_count ?? 0 } : null,
    unavailable,
  };
}
