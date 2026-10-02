import { NextRequest, NextResponse } from "next/server";
import { currentCompetence } from "@/lib/domain";
import { createClient } from "@/lib/supabase/server";

function csvCell(value: string | number | null | undefined) {
  const normalized = value == null ? "" : String(value);
  return `"${normalized.replaceAll('"', '""')}"`;
}

function brl(value: string | number | null) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value ?? 0));
}

function related<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export async function GET(request: NextRequest) {
  const client = await createClient();
  const { data: claims, error: authError } = await client.auth.getClaims();
  if (authError || !claims?.claims?.sub) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const competence = request.nextUrl.searchParams.get("competence") ?? currentCompetence();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence)) return NextResponse.json({ error: "Competência inválida." }, { status: 400 });
  const [year, month] = competence.split("-").map(Number);
  const period = await client.from("billing_periods").select("id").is("company_id", null).eq("reference_year", year).eq("reference_month", month).maybeSingle();
  if (period.error) return NextResponse.json({ error: "Não foi possível consultar a competência." }, { status: 500 });

  const result = period.data ? await client
    .from("billings")
    .select("billing_number,status,base_amount,debits_amount,credits_amount,discount_amount,final_amount,created_at,sent_at,companies(name,document),billing_units(name,code,type,cost_center),billing_items(count)")
    .eq("billing_period_id", period.data.id)
    .eq("is_active_version", true)
    .eq("status", "APPROVED")
    .order("billing_number") : { data: [], error: null };
  if (result.error) return NextResponse.json({ error: "Não foi possível gerar o consolidado fiscal." }, { status: 500 });

  const rows = [
    ["competencia", "boletim", "empresa", "documento", "departamento", "codigo", "tipo", "centro_custo", "qtd_itens", "valor_base", "debitos", "creditos", "descontos", "valor_total", "status", "gerado_em", "enviado_em"],
    ...(result.data ?? []).map(row => {
      const company = related(row.companies);
      const unit = related(row.billing_units);
      const itemCount = related(row.billing_items)?.count ?? 0;
      return [competence, row.billing_number, company?.name, company?.document, unit?.name, unit?.code, unit?.type, unit?.cost_center, itemCount, brl(row.base_amount), brl(row.debits_amount), brl(row.credits_amount), brl(row.discount_amount), brl(row.final_amount), row.status, row.created_at, row.sent_at];
    }),
  ];
  const csv = `\uFEFF${rows.map(row => row.map(csvCell).join(";")).join("\r\n")}`;
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="consolidado-fiscal-${competence}.csv"`, "Cache-Control": "private, no-store" } });
}
