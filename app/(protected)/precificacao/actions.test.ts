import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), rpc: vi.fn(), refresh: vi.fn() }));
vi.mock("@/services/auth/get-current-user", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
vi.mock("next/cache", () => ({ revalidatePath: m.refresh }));
import { createPricingRule } from "./actions";

function form(edit = true) {
  const data = new FormData();
  Object.entries({
    assetTypeId: "10000000-0000-4000-8000-000000000001", billingEnabled: "yes",
    monthlyPrice: "1.234,50", effectiveFrom: "2026-08-01", effectiveTo: "",
    description: "Contrato", ruleId: edit ? "20000000-0000-4000-8000-000000000001" : "",
    expectedRule: JSON.stringify({ billing_enabled: true, monthly_price: 100, effective_from: "2026-08-01", effective_to: null, description: "Antes" }),
  }).forEach(([key, value]) => data.set(key, value));
  return data;
}
describe("salvamento comercial", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.user.mockResolvedValue({ roles: ["ADMIN"] });
    m.rpc.mockResolvedValue({ data: "id", error: null });
  });
  it("edita com identificador e comparação do estado original", async () => {
    expect((await createPricingRule({}, form())).success).toBeTruthy();
    expect(m.rpc).toHaveBeenCalledWith("edit_pricing_rule", expect.objectContaining({
      p_rule_id: "20000000-0000-4000-8000-000000000001",
      p_monthly_price: "1234.50", p_effective_to: null,
      p_expected: expect.objectContaining({ description: "Antes" }),
    }));
    expect(m.refresh).toHaveBeenCalledWith("/precificacao");
  });
  it("mantém criação de nova vigência separada", async () => {
    await createPricingRule({}, form(false));
    expect(m.rpc.mock.calls[0][0]).toBe("create_pricing_rule");
    expect(m.rpc.mock.calls[0][1]).not.toHaveProperty("p_rule_id");
  });
  it("permite TI_BILLING e salva não cobrar sem preço", async () => {
    m.user.mockResolvedValue({ roles: ["TI_BILLING"] });
    const data = form(); data.set("billingEnabled", "no"); data.delete("monthlyPrice");
    expect((await createPricingRule({}, data)).success).toBeTruthy();
    expect(m.rpc.mock.calls[0][1]).toMatchObject({ p_billing_enabled: false, p_monthly_price: null });
  });
  it.each([null, { roles: ["TI_VIEWER"] }])("bloqueia perfil sem permissão: %j", async (user) => {
    m.user.mockResolvedValue(user);
    expect((await createPricingRule({}, form())).error).toBeTruthy();
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it.each(["40001", "23P01", "PGRST202", "42883"])("não confirma nem recria após falha %s", async (code) => {
    m.rpc.mockResolvedValue({ error: { code } });
    const result = await createPricingRule({}, form());
    expect(result.error).toBeTruthy(); expect(result.success).toBeUndefined();
    expect(m.rpc).toHaveBeenCalledTimes(1); expect(m.refresh).not.toHaveBeenCalled();
  });
  it("rejeita estado original inválido antes do banco", async () => {
    const data = form(); data.set("expectedRule", "[]");
    expect((await createPricingRule({}, data)).error).toBeTruthy();
    expect(m.rpc).not.toHaveBeenCalled();
  });
});
