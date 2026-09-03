import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBillingPdfData } from "./load-billing-pdf-data";

const billing = {
  billing_number: "BM-TESTE", version: 1, base_amount: "179.00", debits_amount: "0",
  credits_amount: "0", discount_amount: "0", final_amount: "179.00", calculation_hash: "hash",
  companies: { name: "Empresa teste" }, billing_units: { name: "Departamento teste" },
  billing_periods: { reference_year: 2026, reference_month: 8 },
};
const item = {
  employee_snapshot: "Pessoa teste", hostname_snapshot: "NB-01", serial_snapshot: "SERIAL",
  asset_type_snapshot: "Notebook", delivery_date_snapshot: "2026-08-01", billable_days: 31,
  period_days: 31, monthly_price_snapshot: "179.00", proportional_amount: "179.00",
  adjustment_amount: "0", final_amount: "179.00",
};
function fixture(data: unknown = billing, pages = [{ data: [item], error: null as unknown }], billingError: unknown = null) {
  let page = 0;
  const range = vi.fn(async () => pages[page++] ?? { data: [], error: null });
  const order = vi.fn();
  const query = { select: () => query, eq: () => query, order, range, maybeSingle: async () => ({ data, error: billingError }) };
  order.mockReturnValue(query);
  return { client: { from: () => query } as unknown as SupabaseClient, range, order };
}

describe("dados do boletim", () => {
  it("aceita relações retornadas como objetos e converte valores monetários", async () => {
    const result = await loadBillingPdfData(fixture().client, "bm");
    expect(result).toMatchObject({ companyName: "Empresa teste", unitName: "Departamento teste", referenceYear: 2026, referenceMonth: 8, finalAmount: 179 });
    expect(result?.items[0].monthlyPrice).toBe(179);
  });
  it("também aceita relações retornadas como listas", async () => {
    const { client } = fixture({ ...billing, companies: [billing.companies], billing_units: [billing.billing_units], billing_periods: [billing.billing_periods] });
    expect((await loadBillingPdfData(client, "bm"))?.companyName).toBe("Empresa teste");
  });
  it("carrega mais de mil itens com desempate estável por id", async () => {
    const { client, range, order } = fixture(billing, [{ data: Array.from({ length: 1000 }, () => item), error: null }, { data: [item], error: null }]);
    expect((await loadBillingPdfData(client, "bm"))?.items).toHaveLength(1001);
    expect(range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(order).toHaveBeenCalledWith("id");
  });
  it("não devolve documento parcial quando uma página falha", async () => {
    const { client } = fixture(billing, [{ data: Array.from({ length: 1000 }, () => item), error: null }, { data: [], error: { message: "erro privado" } }]);
    await expect(loadBillingPdfData(client, "bm")).rejects.toThrow("todos os itens");
  });
  it("distingue boletim inexistente de falha na consulta", async () => {
    expect(await loadBillingPdfData(fixture(null).client, "bm")).toBeNull();
    await expect(loadBillingPdfData(fixture(null, [], { message: "erro privado" }).client, "bm")).rejects.toThrow("Não foi possível consultar");
  });
  it.each(["companies", "billing_units", "billing_periods"])("bloqueia relação ausente: %s", async field => {
    await expect(loadBillingPdfData(fixture({ ...billing, [field]: null }).client, "bm")).rejects.toThrow("sem empresa, departamento ou competência");
  });
  it("bloqueia boletim sem itens", async () => {
    await expect(loadBillingPdfData(fixture(billing, []).client, "bm")).rejects.toThrow("sem itens");
  });
});
