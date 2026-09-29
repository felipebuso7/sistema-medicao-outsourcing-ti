import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const clean = (value: string) => value.trim().slice(0, 80).replace(/[%_,()]/g, "");
const related = <T,>(value: T | T[] | null): T | null => Array.isArray(value) ? value[0] ?? null : value;

export async function GET(request: NextRequest) {
  const client = await createClient();
  const { data: claimData, error: claimError } = await client.auth.getClaims();
  if (claimError || !claimData?.claims?.sub) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const query = clean(request.nextUrl.searchParams.get("q") ?? "");
  if (query.length < 2) return NextResponse.json({ assets: [] });
  const result = await client.from("assets")
    .select("id,hostname,serial,employee_name,manufacturer,model,companies(name),billing_units(name),asset_types(display_name)")
    .eq("enabled", true).not("serial", "is", null)
    .or(`hostname.ilike.%${query}%,serial.ilike.%${query}%`)
    .order("serial").limit(12);
  if (result.error) return NextResponse.json({ error: "Não foi possível localizar ativos." }, { status: 500 });
  const assets = (result.data ?? []).flatMap((asset) => {
    const company = related<{ name: string }>(asset.companies); const unit = related<{ name: string }>(asset.billing_units); const type = related<{ display_name: string }>(asset.asset_types);
    return asset.serial && company && unit ? [{ id: asset.id, serial: asset.serial, hostname: asset.hostname, employeeName: asset.employee_name, companyName: company.name, billingUnitName: unit.name, assetTypeName: type?.display_name ?? "Equipamento", manufacturer: asset.manufacturer, model: asset.model }] : [];
  });
  return NextResponse.json({ assets }, { headers: { "Cache-Control": "private, no-store" } });
}
