import { describe, expect, it } from "vitest";
import { buildBillingPreview, type PreviewAsset } from "./build-preview";

const asset: PreviewAsset = { id: "asset", enabled: true, hostname: "NB", serial: "SERIAL", employeeName: "Teste", deliveredAt: "2026-08-26", companyId: "company", companyName: "Empresa", companyBillingEnabled: true, billingUnitId: "unit", billingUnitName: "Obra", billingUnitBillingEnabled: true, assetTypeId: "type" };
const rule = { id: "rule", assetTypeId: "type", billingEnabled: true, monthlyPriceCents: 19900 };
const input = { period: { startDate: "2026-08-01", endDate: "2026-08-31" }, assets: [asset], rules: new Map([["type", rule]]), adjustments: [] };
describe("prévia mensal por departamento", () => {
  it("não exige data para tipo explicitamente não faturável", () => {
    const result = buildBillingPreview({ ...input, assets: [{ ...asset, deliveredAt: null }], rules: new Map([["type", { ...rule, billingEnabled: false }]]) });
    expect(result).toMatchObject({ charged: 0, issues: [], groups: [] });
  });
  it("continua bloqueando tipo faturável sem data", () => {
    const result = buildBillingPreview({ ...input, assets: [{ ...asset, deliveredAt: null }] });
    expect(result.issues).toContainEqual(expect.objectContaining({ code: "INVALID_DELIVERY_DATE", blocking: true }));
  });
  it("informa e desconsidera tipo sem política comercial", () => {
    expect(buildBillingPreview({ ...input, rules: new Map() }).issues).toContainEqual(expect.objectContaining({ code: "MISSING_PRICE", blocking: false }));
  });
  it("exclui departamento não faturável mesmo sem data e preço", () => {
    expect(buildBillingPreview({ ...input, assets: [{ ...asset, billingUnitBillingEnabled: false, deliveredAt: null }], rules: new Map() })).toMatchObject({ charged: 0, issues: [], groups: [] });
  });
  it("mantém proporcional pela entrega e separação por departamento", () => {
    const result = buildBillingPreview({ ...input, assets: [asset, { ...asset, id: "other", billingUnitId: "other", deliveredAt: "2026-08-01" }] });
    expect(result.groups).toHaveLength(2);
    expect(result.groups[0].totalCents).toBe(3852);
    expect(result.groups[1].totalCents).toBe(19900);
    expect(result.issues).toEqual([]);
  });
  it("não mede entrega posterior à competência", () => {
    expect(buildBillingPreview({ ...input, assets: [{ ...asset, deliveredAt: "2026-09-01" }] })).toMatchObject({ charged: 0, issues: [], groups: [] });
  });
});
