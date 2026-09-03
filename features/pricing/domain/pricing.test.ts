import { describe, expect, it } from "vitest";
import { formatBrl, intervalsOverlap, parseBrlInput } from "./pricing";
import { pricingRuleSchema } from "../../../validations/pricing";

describe("precificação", () => {
  it("converte valor brasileiro sem usar float como persistência", () => {
    expect(parseBrlInput("R$ 1.234,56")).toBe("1234.56");
    expect(parseBrlInput("199")).toBe("199.00");
  });
  it("rejeita zero e mais de duas casas", () => {
    expect(() => parseBrlInput("0,00")).toThrow();
    expect(() => parseBrlInput("10,999")).toThrow();
  });
  it("detecta interseção inclusiva de períodos", () => {
    expect(intervalsOverlap({ effectiveFrom: "2026-08-01", effectiveTo: "2026-08-31" }, { effectiveFrom: "2026-08-31", effectiveTo: null })).toBe(true);
    expect(intervalsOverlap({ effectiveFrom: "2026-08-01", effectiveTo: "2026-08-31" }, { effectiveFrom: "2026-09-01", effectiveTo: null })).toBe(false);
  });
  it("formata BRL", () => { expect(formatBrl("199.00")).toContain("199,00"); });
  it("rejeita datas inexistentes", () => {
    expect(pricingRuleSchema.safeParse({ assetTypeId: "00000000-0000-4000-8000-000000000001", billingEnabled: true, monthlyPrice: "199,00", effectiveFrom: "2026-02-30", effectiveTo: "", description: "" }).success).toBe(false);
  });
});
