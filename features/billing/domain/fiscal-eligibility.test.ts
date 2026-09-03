import { describe, expect, it } from "vitest";
import { canReleaseToFiscal, fiscalReleaseAt } from "./fiscal-eligibility";

describe("liberação fiscal do BM", () => {
  it("exige 72 horas completas desde o último envio", () => {
    expect(fiscalReleaseAt("2026-09-01T12:00:00Z").toISOString()).toBe("2026-09-04T12:00:00.000Z");
    expect(canReleaseToFiscal("2026-09-01T12:00:00Z", new Date("2026-09-04T11:59:59Z"))).toBe(false);
    expect(canReleaseToFiscal("2026-09-01T12:00:00Z", new Date("2026-09-04T12:00:00Z"))).toBe(true);
  });
  it("recusa data inválida", () => { expect(() => fiscalReleaseAt("invalida")).toThrow(); });
});
