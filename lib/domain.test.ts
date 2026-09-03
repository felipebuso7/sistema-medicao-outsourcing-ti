import { describe, expect, it } from "vitest";
import { applyAdjustment, competenceBounds, isBillable, resolvePrice } from "./domain";

const at = new Date("2026-07-31T00:00:00.000Z");

describe("resolvePrice", () => {
  it("prioriza unidade, empresa e depois preço global", () => {
    const prices = [
      { amountCents: 100, companyId: null, orgUnitId: null, validFrom: new Date("2026-01-01"), validUntil: null, priority: 0 },
      { amountCents: 200, companyId: "c1", orgUnitId: null, validFrom: new Date("2026-01-01"), validUntil: null, priority: 0 },
      { amountCents: 300, companyId: "c1", orgUnitId: "u1", validFrom: new Date("2026-01-01"), validUntil: null, priority: 0 }
    ];
    expect(resolvePrice(prices, { companyId: "c1", orgUnitId: "u1", at })?.amountCents).toBe(300);
  });

  it("ignora preço fora da vigência", () => {
    const prices = [{ amountCents: 100, companyId: null, orgUnitId: null, validFrom: new Date("2027-01-01"), validUntil: null, priority: 0 }];
    expect(resolvePrice(prices, { companyId: "c1", orgUnitId: "u1", at })).toBeNull();
  });
});

describe("adjustments", () => {
  it("soma débito e subtrai crédito", () => {
    expect(applyAdjustment(17900, "DEBIT", 2000)).toBe(19900);
    expect(applyAdjustment(17900, "CREDIT", 2000)).toBe(15900);
  });

  it("substitui valor e nunca produz total negativo", () => {
    expect(applyAdjustment(17900, "REPLACEMENT", 80000)).toBe(80000);
    expect(applyAdjustment(1000, "CREDIT", 3000)).toBe(0);
  });
});

describe("competence and billability", () => {
  it("calcula limites e aceita ativo com interseção no mês", () => {
    expect(competenceBounds("2026-07").end.getUTCDate()).toBe(31);
    expect(isBillable({ status: "ACTIVE", billableFrom: new Date("2026-07-20"), billableUntil: null }, "2026-07")).toBe(true);
  });

  it("exclui inativo e encerrado antes da competência", () => {
    expect(isBillable({ status: "INACTIVE", billableFrom: null, billableUntil: null }, "2026-07")).toBe(false);
    expect(isBillable({ status: "ACTIVE", billableFrom: null, billableUntil: new Date("2026-06-30") }, "2026-07")).toBe(false);
  });
});
