import type {SupabaseClient} from "@supabase/supabase-js";
import type {BillingPdfData} from "./render-billing-pdf";

export async function loadBillingPdfData(client: SupabaseClient, billingId: string): Promise<BillingPdfData | null> {
  const {data: billing, error} = await client.from("billings").select("id,billing_number,version,base_amount,debits_amount,credits_amount,discount_amount,final_amount,calculation_hash,companies(name),billing_units(name),billing_periods(reference_year,reference_month)").eq("id", billingId).maybeSingle();
  if (error) throw new Error("Não foi possível consultar o boletim de medição.");
  if (!billing) return null;
  const related = <T>(value: unknown): T | undefined => (Array.isArray(value) ? value[0] : value) as T | undefined;
  const company = related<{name: string}>(billing.companies);
  const unit = related<{name: string}>(billing.billing_units);
  const period = related<{reference_year: number; reference_month: number}>(billing.billing_periods);
  if (!company?.name || !unit?.name || !period?.reference_year || !period?.reference_month) {
    throw new Error("Boletim sem empresa, departamento ou competência. Revise os dados antes de gerar o PDF.");
  }
  const items = [];
  for (let from = 0; ; from += 1000) {
    const result = await client.from("billing_items").select("employee_snapshot,hostname_snapshot,serial_snapshot,asset_type_snapshot,delivery_date_snapshot,billable_days,period_days,monthly_price_snapshot,proportional_amount,adjustment_amount,final_amount").eq("billing_id", billingId).order("asset_type_snapshot").order("employee_snapshot").order("id").range(from, from + 999);
    if (result.error) throw new Error("Não foi possível consultar todos os itens do boletim de medição.");
    items.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < 1000) break;
  }
  if (!items.length) throw new Error("Boletim sem itens. Revise os dados antes de gerar o PDF.");
  const applied = await client.from("billing_applied_adjustments").select("type_snapshot,reason_snapshot,total_snapshot").eq("billing_id", billingId).order("created_at").order("id");
  if (applied.error) throw new Error("Não foi possível consultar os ajustes do boletim de medição.");
  return {billingNumber: billing.billing_number, version: billing.version, companyName: company?.name ?? "-", unitName: unit?.name ?? "-", referenceYear: period.reference_year, referenceMonth: period.reference_month, baseAmount: Number(billing.base_amount), debitsAmount: Number(billing.debits_amount), creditsAmount: Number(billing.credits_amount), discountAmount: Number(billing.discount_amount), finalAmount: Number(billing.final_amount), calculationHash: billing.calculation_hash, adjustments: (applied.data ?? []).map((item) => ({type: item.type_snapshot, reason: item.reason_snapshot, totalAmount: Number(item.total_snapshot)})), items: (items ?? []).map((item) => ({employee: item.employee_snapshot, hostname: item.hostname_snapshot, serial: item.serial_snapshot, assetType: item.asset_type_snapshot, deliveryDate: item.delivery_date_snapshot, billableDays: item.billable_days, periodDays: item.period_days, monthlyPrice: Number(item.monthly_price_snapshot), proportionalAmount: Number(item.proportional_amount), adjustmentAmount: Number(item.adjustment_amount), finalAmount: Number(item.final_amount)}))};
}
