import { describe, expect, it } from "vitest";
import { billingContactSchema, companySchema, mappingRuleSchema, normalizeCode, normalizeDocument, normalizeMappingSource } from "./commercial";

describe("validações comerciais", () => {
  it("normaliza documento, código e texto de origem", () => {
    expect(normalizeDocument("12.345.678/0001-90")).toBe("12345678000190");
    expect(normalizeCode(" obra 72 ")).toBe("OBRA-72");
    expect(normalizeMappingSource(" Planejamento   Sul ")).toBe("planejamento sul");
  });
  it("normaliza e-mail do contato", () => {
    expect(billingContactSchema.parse({ billingUnitId: "00000000-0000-4000-8000-000000000001", name: "Rafael", email: "RAFAEL@EXAMPLE.COM", type: "TO", sendMeasurement: true, sendInvoice: false }).email).toBe("rafael@example.com");
  });
  it("rejeita unidade ausente em mapeamento de departamento", () => {
    expect(mappingRuleSchema.safeParse({ field: "BILLING_UNIT", sourceValue: "Obra A", companyId: "00000000-0000-4000-8000-000000000001", billingUnitId: null }).success).toBe(false);
  });
  it("aceita empresa comercial válida", () => {
    expect(companySchema.safeParse({ name: "Cliente", legalName: "Cliente SA", document: "", code: "CLI-01", billingEnabled: true, notes: "" }).success).toBe(true);
  });
});
