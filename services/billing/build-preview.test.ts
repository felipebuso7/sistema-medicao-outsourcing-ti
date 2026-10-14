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
  it("usa 01/01/2000 para tipo faturável sem data do Milldesk", () => {
    const result = buildBillingPreview({ ...input, assets: [{ ...asset, deliveredAt: null }] });
    expect(result).toMatchObject({ charged: 1, issues: [] });
    expect(result.groups[0].items[0].asset.deliveredAt).toBe("2000-01-01");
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
  it("mantém apenas os dias utilizados na competência da devolução e interrompe as posteriores", () => {
    const returnAdjustment = { id: "return", type: "EARLY_RETURN" as const, reason: "Devolução", description: "Devolução", effectiveDate: "2026-08-11", amountCents: 12839, quantity: 1, scope: "ASSET" as const, assetId: "asset", companyId: "company", billingUnitId: "unit" };
    const current = buildBillingPreview({ ...input, assets: [{ ...asset, deliveredAt: "2026-08-01" }], adjustments: [returnAdjustment] });
    expect(current.groups[0].items[0].charge.finalAmountCents).toBe(7061);
    expect(buildBillingPreview({ ...input, assets: [{ ...asset, billingEndsAt: "2026-08-11" }], period: { startDate: "2026-09-01", endDate: "2026-09-30" } }).charged).toBe(0);
  });
  it("lança ajuste de ativo no departamento financeiro selecionado, mesmo após a movimentação do ativo", () => {
    const result = buildBillingPreview({ ...input, assets: [
      { ...asset, id: "moved", companyId: "new-company", companyName: "Gintegral", billingUnitId: "sesmt", billingUnitName: "SESMT" },
      { ...asset, id: "geo-asset", companyId: "old-company", companyName: "Zigurate", billingUnitId: "geo", billingUnitName: "Geotecnia" },
    ], adjustments: [{ id: "credit", type: "CREDIT", reason: "Cobrança anterior", description: "Estorno", amountCents: 17900, quantity: 1, scope: "ASSET", assetId: "moved", companyId: "old-company", billingUnitId: "geo" }] });
    const geotecnia = result.groups.find(group => group.billingUnitId === "geo");
    const sesmt = result.groups.find(group => group.billingUnitId === "sesmt");
    expect(geotecnia?.adjustmentsCents).toBe(-17900);
    expect(sesmt?.adjustmentsCents).toBe(0);
  });
  it("preserva o destino selecionado para ajuste mesmo sem cobrança recorrente na obra", () => {
    const result = buildBillingPreview({ ...input, assets: [{ ...asset, billingUnitBillingEnabled: false }], adjustments: [{ id: "old-project-credit", type: "CREDIT", reason: "Estorno", description: "Cobrança anterior", amountCents: 17900, quantity: 1, scope: "BILLING_UNIT", assetId: null, companyId: "old-company", companyName: "Zigurate", billingUnitId: "old-project", billingUnitName: "Geotecnia" }] });
    expect(result.issues).toEqual([]);
    expect(result.groups).toEqual([expect.objectContaining({ companyId: "old-company", billingUnitId: "old-project", companyName: "Zigurate", billingUnitName: "Geotecnia", items: [], baseCents: 0, adjustmentsCents: -17900, totalCents: 0 })]);
  });
  it("não cobra duas vezes o ativo legado quando a versão com ID externo existe", () => {
    const result = buildBillingPreview({ ...input, assets: [
      { ...asset, id: "legacy", externalAssetId: null },
      { ...asset, id: "milldesk-id", externalAssetId: "88620" },
    ] });
    expect(result).toMatchObject({ analyzed: 1, charged: 1 });
    expect(result.groups[0].items.map(item => item.asset.id)).toEqual(["milldesk-id"]);
  });
  it("não combina ativos diferentes que só compartilham o serial", () => {
    const result = buildBillingPreview({ ...input, assets: [
      { ...asset, id: "legacy", externalAssetId: null },
      { ...asset, id: "current", externalAssetId: "90436" },
      { ...asset, id: "other", externalAssetId: "90073", hostname: "NB-OUTRO" },
    ] });
    expect(result).toMatchObject({ analyzed: 2, charged: 2 });
  });
});
