import { describe, expect, it } from "vitest";
import { aggregateBillings, aggregateDashboardCharts } from "@/services/dashboard/load-dashboard-summary";

describe("aggregateBillings", () => {
  it("soma os valores em reais e reconhece estados posteriores ao envio", () => {
    expect(aggregateBillings([
      { status: "CALCULATED", final_amount: "100.25" },
      { status: "SENT", final_amount: 200 },
      { status: "APPROVED", final_amount: "50.50" },
      { status: "INVOICED", final_amount: null },
    ])).toEqual({ billings: 4, sentBillings: 3, totalAmount: 350.75 });
  });
});

describe("aggregateDashboardCharts", () => {
  it("agrupa valores por empresa, tipo de ativo e etapa do fluxo", () => {
    const charts = aggregateDashboardCharts([{ status: "SENT", final_amount: 200, companies: { name: "Filial Norte" }, billing_items: [{ asset_type_snapshot: "Notebook", final_amount: 150 }, { asset_type_snapshot: "Celular", final_amount: 50 }] }]);
    expect(charts.revenueByCompany).toEqual([{ label: "Filial Norte", value: 200, quantity: 1 }]);
    expect(charts.revenueByAssetType).toEqual([{ label: "Notebook", value: 150, quantity: 1 }, { label: "Celular", value: 50, quantity: 1 }]);
    expect(charts.statusBreakdown).toEqual([{ label: "Aguardando contestação", value: 200, quantity: 1 }]);
  });
});
