import { describe, expect, it } from "vitest";
import { pricingFormRule, type StoredPricingRule } from "./form-rule";
const rule: StoredPricingRule = { id: "rule", asset_type_id: "type", billing_enabled: true, monthly_price: "1234.50", effective_from: "2026-08-01", effective_to: null, description: "Notebook" };
describe("pricing form defaults", () => {
 it("loads price, dates, billing flag and description", () => {
   expect(pricingFormRule([rule], "type", "2026-09-03")).toMatchObject({ id: "rule", monthlyPrice: "1234,50", billingEnabled: true, effectiveFrom: "2026-08-01", effectiveTo: null, description: "Notebook" });
 });
 it("prefers the current policy over a future policy", () => {
   expect(pricingFormRule([{ ...rule, id: "future", effective_from: "2026-10-01" }, { ...rule, effective_to: "2026-09-30" }], "type", "2026-09-03")?.id).toBe("rule");
 });
 it("loads a future/expired policy rather than an empty form", () => {
   expect(pricingFormRule([rule], "type", "2026-07-01")?.id).toBe("rule");
   expect(pricingFormRule([{ ...rule, effective_to: "2026-08-31" }], "type", "2026-09-03")?.id).toBe("rule");
 });
 it("retains no-billing and empty price", () => {
   expect(pricingFormRule([{ ...rule, billing_enabled: false, monthly_price: null }], "type", "2026-09-03")).toMatchObject({ billingEnabled: false, monthlyPrice: "" });
 });
 it("does not load another asset type", () => {
   expect(pricingFormRule([rule], "other", "2026-09-03")).toBeNull();
 });
});
