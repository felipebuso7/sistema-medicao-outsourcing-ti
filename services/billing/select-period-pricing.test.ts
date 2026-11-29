import { describe, expect, it } from "vitest";
import { selectPeriodPricing, type PeriodPricingRule } from "./select-period-pricing";
import { buildBillingPreview, type PreviewAsset } from "./build-preview";
const rule: PeriodPricingRule = { id: "a", assetTypeId: "type", billingEnabled: true, monthlyPriceCents: 17900, effectiveFrom: "2026-08-01", effectiveTo: null };
const select = (rules: PeriodPricingRule[]) => selectPeriodPricing(rules, "2026-08-01", "2026-08-31");
describe("vigência da precificação mensal", () => {
  it("aceita cobertura integral, inclusive limites do mês", () => {
    expect(select([rule]).get("type")?.pricingIssue).toBeUndefined();
    expect(select([{ ...rule, effectiveTo: "2026-08-31" }]).get("type")?.pricingIssue).toBeUndefined();
  });
  it("ignora regras fora da competência", () => {
    expect(select([{ ...rule, effectiveFrom: "2026-09-01" }, { ...rule, effectiveFrom: "2026-07-01", effectiveTo: "2026-07-31" }]).size).toBe(0);
  });
  it.each([{ ...rule, effectiveFrom: "2026-08-15" }, { ...rule, effectiveTo: "2026-08-15" }])("bloqueia vigência parcial", partial => {
    expect(select([partial]).get("type")?.pricingIssue).toContain("não cobre");
  });
  it("não escolhe silenciosamente entre duas tarifas", () => {
    const rules = [{ ...rule, effectiveTo: "2026-08-15" }, { ...rule, id: "b", effectiveFrom: "2026-08-16", monthlyPriceCents: 25000 }];
    expect(select(rules).get("type")?.pricingIssue).toContain("Mais de uma");
    expect([...select(rules)]).toEqual([...select([...rules].reverse())]);
  });
  it("bloqueia a geração afetada, mas não departamentos excluídos", () => {
    const asset: PreviewAsset = { id: "asset", enabled: true, hostname: null, serial: null, employeeName: null, deliveredAt: "2026-08-01", companyId: "company", companyName: "Empresa", billingUnitId: "unit", billingUnitName: "Obra", assetTypeId: "type" };
    const input = { assets: [asset], period: { startDate: "2026-08-01", endDate: "2026-08-31" }, rules: select([rule, { ...rule, id: "b" }]), adjustments: [] };
    expect(buildBillingPreview(input).issues).toContainEqual(expect.objectContaining({ code: "INVALID_PRICE_PERIOD", blocking: true }));
    expect(buildBillingPreview(input).charged).toBe(0);
    expect(buildBillingPreview({ ...input, assets: [{ ...asset, billingUnitBillingEnabled: false }] }).issues).toEqual([]);
  });
  it("não bloqueia tipo explicitamente não cobrável com vigência parcial", () => {
    const asset: PreviewAsset = { id: "asset", enabled: true, hostname: null, serial: null, employeeName: null, deliveredAt: "2026-08-01", companyId: "company", companyName: "Empresa", billingUnitId: "unit", billingUnitName: "Obra", assetTypeId: "type" };
    const nonBillable = { ...rule, billingEnabled: false, effectiveFrom: "2026-08-15" };
    const preview = buildBillingPreview({ assets: [asset], period: { startDate: "2026-08-01", endDate: "2026-08-31" }, rules: selectPeriodPricing([nonBillable], "2026-08-01", "2026-08-31"), adjustments: [] });
    expect(preview.issues).toEqual([]);
    expect(preview.charged).toBe(0);
  });
});
