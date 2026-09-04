import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/services/auth/get-current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
import { contestBilling } from "./contest-actions";
function form(reason = "Valor contestado pela obra") {
  const data = new FormData(); data.set("id", "10000000-0000-4000-8000-000000000001"); data.set("reason", reason); return data;
}
describe("contestação do BM", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.user.mockResolvedValue({ roles: ["TI_BILLING"] }); mocks.rpc.mockResolvedValue({ error: null }); });
  it("nega acesso sem perfil autorizado", async () => {
    mocks.user.mockResolvedValue({ roles: ["FISCAL"] });
    expect((await contestBilling({}, form())).error).toContain("permissão");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("exige motivo antes de alterar o boletim", async () => {
    expect((await contestBilling({}, form("curto"))).error).toContain("motivo");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("registra motivo pela transição protegida do banco e atualiza fiscal e histórico", async () => {
    expect((await contestBilling({}, form())).success).toContain("Somente esta obra/departamento");
    expect(mocks.rpc).toHaveBeenCalledWith("transition_billing_status", expect.objectContaining({ p_target: "CONTESTED", p_reason: "Valor contestado pela obra" }));
    expect(mocks.revalidate).toHaveBeenCalledWith("/fiscal");
    expect(mocks.revalidate).toHaveBeenCalledWith("/cobrancas/historico");
  });
  it("não anuncia sucesso quando o banco recusa a transição", async () => {
    mocks.rpc.mockResolvedValue({ error: { code: "22023" } });
    expect((await contestBilling({}, form())).error).toContain("Apenas boletins enviados");
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
