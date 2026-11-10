import { createClient } from "@supabase/supabase-js";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variável ${name} ausente.`);
  return value;
}

type PageResult<T> = { data: T[] | null; error: { message: string } | null };
type AssetRead = { asset_type_id: string; enabled: boolean; delivered_at: string | null; company_id: string | null; billing_unit_id: string | null };
type ImportErrorRead = { error_code: string };

async function allRows<T>(load: (from: number, to: number) => PromiseLike<PageResult<T>>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const result = await load(from, from + 999);
    if (result.error) throw new Error("Falha ao consultar os indicadores de prontidão.");
    rows.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < 1000) return rows;
  }
}

async function main() {
  const client = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const today = new Date().toISOString().slice(0, 10);
  const [latestImport, assetTypes, pricingRules, units, contacts, billingCount, scheduledEmailHealth] = await Promise.all([
    client.from("inventory_imports").select("id,status,started_at,received_count,inserted_count,updated_count,unchanged_count,error_count").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    client.from("asset_types").select("id,display_name").eq("active", true).order("display_name"),
    client.from("pricing_rules").select("asset_type_id,billing_enabled,monthly_price,effective_from,effective_to").lte("effective_from", today).or(`effective_to.is.null,effective_to.gte.${today}`),
    client.from("billing_units").select("id").eq("active", true).eq("billing_enabled", true),
    client.from("billing_contacts").select("billing_unit_id").eq("active", true).eq("send_measurement", true),
    client.from("billings").select("id", { count: "exact", head: true }),
    client.from("billing_email_schedules").select("status,attempt_count", { count: "exact" }).in("status", ["PENDING", "PROCESSING", "FAILED", "DELIVERY_UNCONFIRMED"]),
  ]);
  for (const result of [latestImport, assetTypes, pricingRules, units, contacts, billingCount, scheduledEmailHealth]) {
    if (result.error) throw new Error("Falha ao consultar os indicadores de prontidão.");
  }

  const assets = await allRows<AssetRead>(from => client.from("assets").select("asset_type_id,enabled,delivered_at,company_id,billing_unit_id").range(from, from + 999));
  const latestId = latestImport.data?.id;
  const importErrors = latestId
    ? await allRows<ImportErrorRead>(from => client.from("inventory_import_errors").select("error_code").eq("inventory_import_id", latestId).range(from, from + 999))
    : [];
  const activeAssets = assets.filter(asset => asset.enabled);
  const countsByType = new Map<string, number>();
  const missingDateByType = new Map<string, number>();
  for (const asset of activeAssets) {
    countsByType.set(asset.asset_type_id, (countsByType.get(asset.asset_type_id) ?? 0) + 1);
    if (!asset.delivered_at) missingDateByType.set(asset.asset_type_id, (missingDateByType.get(asset.asset_type_id) ?? 0) + 1);
  }
  const ruleByType = new Map((pricingRules.data ?? []).map(rule => [rule.asset_type_id, rule]));
  const pendingTypes = (assetTypes.data ?? []).filter(type => !ruleByType.has(type.id)).map(type => ({
    type: type.display_name,
    assets: countsByType.get(type.id) ?? 0,
  })).sort((a, b) => b.assets - a.assets || a.type.localeCompare(b.type));
  const errorCounts = new Map<string, number>();
  for (const error of importErrors) errorCounts.set(error.error_code, (errorCounts.get(error.error_code) ?? 0) + 1);
  const billableUnits = units.data ?? [];
  const billableUnitIds = new Set(billableUnits.map(unit => unit.id));
  const coveredUnits = new Set((contacts.data ?? []).map(contact => contact.billing_unit_id));
  const currentPolicies = (assetTypes.data ?? []).filter(type => ruleByType.has(type.id)).map(type => {
    const rule = ruleByType.get(type.id)!;
    const billableAssets = activeAssets.filter(asset => asset.asset_type_id === type.id && asset.billing_unit_id && billableUnitIds.has(asset.billing_unit_id));
    return {
      type: type.display_name,
      charge: rule.billing_enabled,
      activeAssets: countsByType.get(type.id) ?? 0,
      activeAssetsWithoutDeliveryDate: missingDateByType.get(type.id) ?? 0,
      activeAssetsInBillableDepartments: billableAssets.length,
      billableAssetsWithoutDeliveryDate: billableAssets.filter(asset => !asset.delivered_at).length,
    };
  }).sort((a, b) => b.activeAssets - a.activeAssets || a.type.localeCompare(b.type));

  console.log(JSON.stringify({
    generatedAt: new Date().toISOString(),
    latestImport: latestImport.data ? {
      status: latestImport.data.status,
      startedAt: latestImport.data.started_at,
      received: latestImport.data.received_count,
      inserted: latestImport.data.inserted_count,
      updated: latestImport.data.updated_count,
      unchanged: latestImport.data.unchanged_count,
      errors: latestImport.data.error_count,
      errorCodes: Object.fromEntries([...errorCounts].sort()),
    } : null,
    inventory: {
      total: assets.length,
      active: activeAssets.length,
      withoutDeliveryDate: activeAssets.filter(asset => !asset.delivered_at).length,
      withoutCompany: activeAssets.filter(asset => !asset.company_id).length,
      withoutDepartment: activeAssets.filter(asset => !asset.billing_unit_id).length,
    },
    commercial: {
      activeTypes: assetTypes.data?.length ?? 0,
      typesWithCurrentPolicy: ruleByType.size,
      currentPolicies,
      pendingTypes,
      billableDepartments: billableUnits.length,
      billableDepartmentsWithEmail: billableUnits.filter(unit => coveredUnits.has(unit.id)).length,
    },
    billings: { total: billingCount.count ?? 0 },
    emailScheduling: {
      pending: (scheduledEmailHealth.data ?? []).filter(row => row.status === "PENDING").length,
      processing: (scheduledEmailHealth.data ?? []).filter(row => row.status === "PROCESSING").length,
      terminalFailures: (scheduledEmailHealth.data ?? []).filter(row => row.status === "FAILED").length,
      deliveryUnconfirmed: (scheduledEmailHealth.data ?? []).filter(row => row.status === "DELIVERY_UNCONFIRMED").length,
      maxAttemptsObserved: Math.max(0, ...(scheduledEmailHealth.data ?? []).map(row => row.attempt_count ?? 0)),
    },
  }, null, 2));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Falha desconhecida na auditoria.");
  process.exitCode = 1;
});
