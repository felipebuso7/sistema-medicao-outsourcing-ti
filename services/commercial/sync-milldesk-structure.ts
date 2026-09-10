import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

type SourceAsset = { source_company_name: string | null; source_department_name: string | null };
const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
const codeFor = (prefix: "C" | "U", value: string) => `MD-${prefix}-${createHash("sha256").update(value).digest("hex").slice(0, 12).toUpperCase()}`;

async function loadAllSourceAssets() {
  const admin = createAdminClient();
  const rows: SourceAsset[] = [];
  for (let from = 0; ; from += 1000) {
    const result = await admin.from("assets").select("source_company_name,source_department_name").range(from, from + 999);
    if (result.error) throw result.error;
    rows.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < 1000) break;
  }
  return rows;
}

export type StructureSyncResult = { companiesCreated: number; unitsCreated: number; assetsLinked: number; ignored: number };

export async function syncMilldeskStructure(): Promise<StructureSyncResult> {
  const admin = createAdminClient();
  const sourceAssets = await loadAllSourceAssets();
  const valid = sourceAssets.map(row => ({ company: row.source_company_name?.trim().replace(/\s+/g, " ") ?? "", unit: row.source_department_name?.trim().replace(/\s+/g, " ") ?? "" })).filter(row => row.company);
  const ignored = sourceAssets.length - valid.length;
  const companyNames = new Map(valid.map(row => [normalize(row.company), row.company]));
  const existingCompanies = await admin.from("companies").select("id,name");
  if (existingCompanies.error) throw existingCompanies.error;
  const companyByName = new Map((existingCompanies.data ?? []).map(row => [normalize(row.name), row]));
  let companiesCreated = 0;
  for (const [key, name] of companyNames) {
    if (companyByName.has(key)) continue;
    const inserted = await admin.from("companies").insert({ name, legal_name: name, code: codeFor("C", key), active: true, billing_enabled: false, notes: "Criada automaticamente a partir do Milldesk. Revise antes de habilitar cobrança." }).select("id,name").single();
    if (inserted.error) throw inserted.error;
    companyByName.set(key, inserted.data); companiesCreated += 1;
  }
  const existingUnits = await admin.from("billing_units").select("id,company_id,name");
  if (existingUnits.error) throw existingUnits.error;
  const unitByScope = new Map((existingUnits.data ?? []).map(row => [`${row.company_id}:${normalize(row.name)}`, row]));
  const pairs = new Map<string, { company: string; unit: string }>();
  for (const row of valid.filter(row => row.unit)) pairs.set(`${normalize(row.company)}:${normalize(row.unit)}`, row);
  let unitsCreated = 0;
  for (const row of pairs.values()) {
    const company = companyByName.get(normalize(row.company));
    if (!company) continue;
    const scope = `${company.id}:${normalize(row.unit)}`;
    if (unitByScope.has(scope)) continue;
    const inserted = await admin.from("billing_units").insert({ company_id: company.id, name: row.unit, code: codeFor("U", scope), type: "DEPARTMENT", active: true, billing_enabled: false, notes: "Criado automaticamente a partir do Milldesk. Revise antes de habilitar cobrança." }).select("id,company_id,name").single();
    if (inserted.error) throw inserted.error;
    unitByScope.set(scope, inserted.data); unitsCreated += 1;
  }
  let assetsLinked = 0;
  for (const row of pairs.values()) {
    const company = companyByName.get(normalize(row.company)); if (!company) continue;
    const unit = unitByScope.get(`${company.id}:${normalize(row.unit)}`); if (!unit) continue;
    // company_id and billing_unit_id form a composite foreign key. Update
    // them atomically so a Milldesk transfer between companies/departments
    // never leaves the asset in an invalid intermediate state.
    const relationUpdate = await admin.from("assets").update({ company_id: company.id, billing_unit_id: unit.id }).eq("source_company_name", row.company).eq("source_department_name", row.unit).or(`company_id.is.null,company_id.neq.${company.id},billing_unit_id.is.null,billing_unit_id.neq.${unit.id}`).select("id");
    if (relationUpdate.error) throw relationUpdate.error;
    assetsLinked += relationUpdate.data?.length ?? 0;
  }
  for (const [companyKey, companyName] of companyNames) {
    const company = companyByName.get(companyKey); if (!company) continue;
    // Assets without a department can only be reconciled at company level.
    // Clearing an obsolete unit preserves the composite relation integrity.
    const companyUpdate = await admin.from("assets").update({ company_id: company.id, billing_unit_id: null }).eq("source_company_name", companyName).or("source_department_name.is.null,source_department_name.eq.").or(`company_id.is.null,company_id.neq.${company.id},billing_unit_id.not.is.null`).select("id");
    if (companyUpdate.error) throw companyUpdate.error;
    assetsLinked += companyUpdate.data?.length ?? 0;
  }
  return { companiesCreated, unitsCreated, assetsLinked, ignored };
}
