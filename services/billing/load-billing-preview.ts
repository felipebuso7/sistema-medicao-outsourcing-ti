import type { SupabaseClient } from "@supabase/supabase-js";
import { decimalToCents } from "@/features/billing/domain/billing-engine";
import { buildBillingPreview, type PreviewAdjustment, type PreviewAsset } from "./build-preview";
import { selectPeriodPricing } from "./select-period-pricing";
import { normalizeBillingDeliveryDate } from "@/features/billing/domain/delivery-date";

const assetSelect = "id,external_asset_id,enabled,hostname,serial,employee_name,delivered_at,company_id,billing_unit_id,asset_type_id,manufacturer,model,patrimony,companies(name,billing_enabled,active),billing_units(name,billing_enabled,active),asset_types(display_name)";

async function loadAllAssets(client: SupabaseClient) {
  const rows: Array<Record<string, unknown>> = [];
  for (let from = 0; ; from += 1000) {
    const result = await client.from("assets").select(assetSelect).order("id").range(from, from + 999);
    if (result.error) throw result.error;
    rows.push(...((result.data ?? []) as Array<Record<string, unknown>>));
    if ((result.data?.length ?? 0) < 1000) break;
  }
  return rows;
}

export async function loadBillingPreview(client: SupabaseClient, competence: string, retainedAdjustments: PreviewAdjustment[] = []) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence)) throw new Error("Competência inválida.");
  const [year, month] = competence.split("-").map(Number);
  // The legacy screen remains deliberately global. Company-scoped periods use
  // their id in the new flow and must never be selected by month alone here.
  const period = await client.from("billing_periods").select("id,start_date,end_date,status").is("company_id", null).eq("reference_year", year).eq("reference_month", month).maybeSingle();
  if (period.error) throw period.error; if (!period.data) return null;
  const [assetRows, rulesResult, adjustmentsResult, contactsResult] = await Promise.all([
    loadAllAssets(client),
    client.from("pricing_rules").select("id,asset_type_id,billing_enabled,monthly_price,effective_from,effective_to").lte("effective_from", period.data.end_date).or(`effective_to.is.null,effective_to.gte.${period.data.start_date}`),
    client.from("billing_adjustments").select("id,type,reason,amount,quantity,description,scope,asset_id,company_id,billing_unit_id").eq("billing_period_id", period.data.id).eq("status", "APPROVED"),
    client.from("billing_contacts").select("id,billing_unit_id,name,email,type").eq("active", true).eq("send_measurement", true),
  ]);
  if (rulesResult.error) throw rulesResult.error; if (adjustmentsResult.error) throw adjustmentsResult.error; if (contactsResult.error) throw contactsResult.error;
  const relation = <T>(value: unknown): T | undefined => Array.isArray(value) ? value[0] as T : value as T | undefined;
  const assets = assetRows.map(row => {
    const company = relation<{ name: string; billing_enabled: boolean; active: boolean }>(row.companies); const unit = relation<{ name: string; billing_enabled: boolean; active: boolean }>(row.billing_units); const assetType = relation<{ display_name: string }>(row.asset_types);
    return { id: row.id, externalAssetId: row.external_asset_id, enabled: Boolean(row.enabled), hostname: row.hostname, serial: row.serial, employeeName: row.employee_name, deliveredAt: normalizeBillingDeliveryDate(typeof row.delivered_at === "string" ? row.delivered_at : null), companyId: row.company_id, companyName: company?.name ?? null, companyBillingEnabled: Boolean(company?.billing_enabled && company.active), billingUnitId: row.billing_unit_id, billingUnitName: unit?.name ?? null, billingUnitBillingEnabled: Boolean(unit?.billing_enabled && unit.active), assetTypeId: row.asset_type_id, assetTypeName: assetType?.display_name ?? "Tipo", manufacturer: row.manufacturer, model: row.model, patrimony: row.patrimony } as PreviewAsset;
  });
  const rules = selectPeriodPricing((rulesResult.data ?? []).map(row => ({ id: row.id, assetTypeId: row.asset_type_id, billingEnabled: row.billing_enabled, monthlyPriceCents: row.monthly_price ? decimalToCents(row.monthly_price) : 0, effectiveFrom: row.effective_from, effectiveTo: row.effective_to })), period.data.start_date, period.data.end_date);
  const approved = (adjustmentsResult.data ?? []).map(row => ({ id: row.id, type: row.type, reason: row.reason, amountCents: decimalToCents(row.amount), quantity: row.quantity, description: row.description, scope: row.scope, assetId: row.asset_id, companyId: row.company_id, billingUnitId: row.billing_unit_id })) as PreviewAdjustment[];
  const retainedIds = new Set(retainedAdjustments.map(item => item.id));
  const assetDestination = new Map(assets.map(asset => [asset.id, `${asset.companyId}:${asset.billingUnitId}`]));
  const adjustments = [...retainedAdjustments, ...approved.filter(item => !retainedIds.has(item.id))].map(adjustment => {
    // The selected company/unit is the financial destination. If the asset was
    // moved in Milldesk, the adjustment becomes a department-level entry in the
    // selected destination instead of following the asset's current location.
    const currentDestination = adjustment.assetId ? assetDestination.get(adjustment.assetId) : undefined;
    const selectedDestination = `${adjustment.companyId}:${adjustment.billingUnitId}`;
    return adjustment.scope === "ASSET" && currentDestination !== selectedDestination
      ? { ...adjustment, scope: "BILLING_UNIT" as const }
      : adjustment;
  });
  return { periodId: period.data.id, periodStatus: period.data.status, preview: buildBillingPreview({ period: { startDate: period.data.start_date, endDate: period.data.end_date }, assets, rules, adjustments }), rules, adjustments, contacts: contactsResult.data ?? [] };
}
