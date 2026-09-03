import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PricingActionState } from "@/app/(protected)/precificacao/actions";
const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  submit: null as null | ((state: PricingActionState, data: FormData) => Promise<PricingActionState>),
}));
vi.mock("@/app/(protected)/precificacao/actions", () => ({ createPricingRule: mocks.save }));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof React>(),
  useState: (initial: unknown) => [initial, vi.fn()],
  useActionState: (action: typeof mocks.submit) => { mocks.submit = action; return [{}, vi.fn(), false]; },
}));
import { PricingRuleDialog } from "./pricing-rule-form";
import { pricingFormRule } from "@/features/pricing/domain/form-rule";
vi.stubGlobal("React", React);
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => vi.clearAllMocks());
const current = pricingFormRule([{ id: "rule", asset_type_id: "type", billing_enabled: true, monthly_price: "179.50", effective_from: "2026-08-01", effective_to: "2026-12-31", description: "Contrato original" }], "type", "2026-09-03");
function mount() {
  const onSaved = vi.fn();
  const view = PricingRuleDialog({ assetTypeId: "type", assetTypeName: "Notebook", current, onClose: vi.fn(), onSaved });
  return { onSaved, view };
}
describe("pricing dialog submission", () => {
  it("renders all existing values including the selected editing operation", () => {
    const html = renderToStaticMarkup(mount().view);
    for (const value of ["179,50", "2026-08-01", "2026-12-31", "Contrato original"]) expect(html).toContain(value);
    expect(html).toContain('value="edit" selected=""');
  });
  it("notifies the parent to close only after confirmed success", async () => {
    mocks.save.mockResolvedValue({ success: "Salvo" });
    const { onSaved } = mount();
    await mocks.submit!({}, new FormData());
    expect(onSaved).toHaveBeenCalledWith("Salvo");
  });
  it("does not close on validation/database error", async () => {
    mocks.save.mockResolvedValue({ error: "Conflito" });
    const { onSaved } = mount();
    expect(await mocks.submit!({}, new FormData())).toEqual({ error: "Conflito" });
    expect(onSaved).not.toHaveBeenCalled();
  });
  it("does not close or report success on a network exception", async () => {
    mocks.save.mockRejectedValue(new Error("offline"));
    const { onSaved } = mount();
    expect(await mocks.submit!({}, new FormData())).toHaveProperty("error");
    expect(onSaved).not.toHaveBeenCalled();
  });
});
