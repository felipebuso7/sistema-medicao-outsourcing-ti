import { describe, expect, it } from "vitest";
import { prepareRevisionAdjustments, type RevisionSource } from "./prepare-revision";
import type { PreviewAdjustment } from "./build-preview";

const source: RevisionSource = { id: "bm", status: "CONTESTED", isActiveVersion: true, periodStatus: "UNDER_REVIEW", companyId: "company", billingUnitId: "unit" };
const adjustment: PreviewAdjustment = { id: "prior", type: "CREDIT", amountCents: 500, quantity: 1, description: "Crédito anterior", scope: "ASSET", assetId: "asset", companyId: "company", billingUnitId: "unit" };
const input = { source, reason: "Correção após contestação", assetIds: ["asset"], previouslyApplied: [adjustment], approved: [] as PreviewAdjustment[] };
describe("preparação de revisão do BM", () => {
  it("preserva ajustes anteriores e adiciona novos do mesmo escopo", () => {
    const result = prepareRevisionAdjustments({ ...input, approved: [{ ...adjustment, id: "new", amountCents: 300 }] });
    expect(result).toHaveLength(2);
    expect(result.find(a => a.id === "prior")).toEqual(adjustment);
    expect(result.find(a => a.id === "prior")).not.toBe(adjustment);
    expect(input.previouslyApplied).toEqual([adjustment]);
  });
  it.each(["SENT", "APPROVED", "INVOICED", "CANCELLED", "CALCULATED"])("bloqueia status %s", status => {
    expect(() => prepareRevisionAdjustments({ ...input, source: { ...source, status } })).toThrow("contestação");
  });
  it("bloqueia versão substituída", () => {
    expect(() => prepareRevisionAdjustments({ ...input, source: { ...source, isActiveVersion: false } })).toThrow("ativo");
  });
  it.each(["CLOSED", "CANCELLED", "SENT"])("bloqueia competência %s", periodStatus => {
    expect(() => prepareRevisionAdjustments({ ...input, source: { ...source, periodStatus } })).toThrow("competência");
  });
  it("não omite ajuste de ativo removido do departamento", () => {
    expect(() => prepareRevisionAdjustments({ ...input, assetIds: [] })).toThrow("removeria");
  });
  it("exclui novos ajustes de outros departamentos", () => {
    expect(prepareRevisionAdjustments({ ...input, approved: [{ ...adjustment, id: "other", scope: "BILLING_UNIT", assetId: null, billingUnitId: "other" }] })).toHaveLength(1);
  });
  it("não duplica ajuste já presente", () => {
    expect(prepareRevisionAdjustments({ ...input, approved: [{ ...adjustment }] })).toHaveLength(1);
  });
  it("rejeita mudança em ajuste aplicado", () => {
    expect(() => prepareRevisionAdjustments({ ...input, approved: [{ ...adjustment, amountCents: 999 }] })).toThrow("alterado");
  });
  it("exige motivo e rejeita duplicidade anterior", () => {
    expect(() => prepareRevisionAdjustments({ ...input, reason: "" })).toThrow("motivo");
    expect(() => prepareRevisionAdjustments({ ...input, previouslyApplied: [adjustment, adjustment] })).toThrow("duplicado");
  });
});
