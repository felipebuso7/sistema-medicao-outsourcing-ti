import { describe, expect, it } from "vitest";
import { DEFAULT_DELIVERY_DATE, normalizeBillingDeliveryDate } from "./delivery-date";

describe("normalização da data de entrega", () => {
  it("usa a data padrão para ausência ou data futura no inventário", () => {
    expect(normalizeBillingDeliveryDate(null, "2026-09-28")).toBe(DEFAULT_DELIVERY_DATE);
    expect(normalizeBillingDeliveryDate("2027-05-12", "2026-09-28")).toBe(DEFAULT_DELIVERY_DATE);
  });
  it("preserva uma data de entrega válida", () => {
    expect(normalizeBillingDeliveryDate("2026-09-01", "2026-09-28")).toBe("2026-09-01");
  });
});
