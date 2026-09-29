import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), preview: vi.fn(), existing: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/services/auth/get-current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/services/billing/load-billing-preview", () => ({ loadBillingPreview: mocks.preview }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => {
  const query = { select: () => query, eq: () => query, neq: () => query, maybeSingle: mocks.existing };
  return { from: () => query };
} }));
import { generateBillings } from "./actions";

function form() {
  const data = new FormData(); data.set("competence", "2026-08"); data.set("idempotencyKey", "10000000-0000-4000-8000-000000000001"); return data;
}
function preview() {
  return { periodId: "period", periodStatus: "OPEN", preview: { issues: [] as { blocking: boolean }[], groups: [{ companyId: "company", billingUnitId: "unit", items: [{
    asset: { id: "asset", assetTypeId: "type", assetTypeName: "Notebook", deliveredAt: "2026-08-01" },
    charge: { baseMonthlyPriceCents: 17900, proportionalBaseAmountCents: 17900, finalAmountCents: 17900, adjustmentsTotalCents: 0, debitsAmountCents: 0, creditsAmountCents: 0, discountAmountCents: 0, billableDays: 31, totalDaysInPeriod: 31, billableStartDate: "2026-08-01", billableEndDate: "2026-08-31" },
  }] }] }, rules: new Map([["type", { id: "rule" }]]), adjustments: [], contacts: [{ id: "contact", billing_unit_id: "unit", type: "TO", name: "Teste", email: "teste@example.com" }] };
}
describe("geração de BM", () => {
  beforeEach(() => {
    vi.resetAllMocks(); mocks.user.mockResolvedValue({ id: "actor", roles: ["TI_BILLING"] }); mocks.preview.mockResolvedValue(preview());
    mocks.existing.mockResolvedValue({ data: null, error: null }); mocks.rpc.mockResolvedValue({ data: [{ billing_id: "bm" }], error: null });
  });
  it("grava valores em centavos e atualiza o histórico", async () => {
    expect((await generateBillings({}, form())).success).toContain("1 boletim");
    expect(mocks.rpc).toHaveBeenCalledWith("generate_billing_transaction", expect.objectContaining({ p_items: [expect.objectContaining({ monthlyPrice: 17900, finalAmount: 17900, deliveryDate: "2026-08-01" })] }));
    expect(mocks.revalidate).toHaveBeenCalledWith("/cobrancas/historico");
  });
  it("nunca aplica no BM atual um ajuste destinado a outra empresa ou departamento", async () => {
    const data = preview();
    (data as { adjustments: unknown[] }).adjustments = [{ id: "adjustment", scope: "ASSET", assetId: "asset", companyId: "other-company", billingUnitId: "other-unit", type: "CREDIT", reason: "Crédito de outro departamento", amountCents: 17900, quantity: 1 }];
    mocks.preview.mockResolvedValue(data);
    await generateBillings({}, form());
    const payload = mocks.rpc.mock.calls[0][1];
    expect(payload.p_items[0].adjustments).toEqual([]);
    expect(payload.p_group_adjustments).toEqual([]);
  });
  it("bloqueia usuário sem permissão", async () => {
    mocks.user.mockResolvedValue(null); expect((await generateBillings({}, form())).error).toContain("permissão"); expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("bloqueia pendências, mas permite salvar sem destinatário para completar o e-mail depois", async () => {
    const data = preview(); data.preview.issues = [{ blocking: true }]; mocks.preview.mockResolvedValue(data);
    expect((await generateBillings({}, form())).error).toContain("pendência");
    data.preview.issues = []; data.contacts = []; expect((await generateBillings({}, form())).success).toContain("1 boletim"); expect(mocks.rpc).toHaveBeenCalled();
  });
  it("recusa competência cancelada antes de gravar qualquer BM", async () => {
    const data = preview(); data.periodStatus = "CANCELLED"; mocks.preview.mockResolvedValue(data);
    expect((await generateBillings({}, form())).error).toContain("cancelado"); expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("recusa competência encerrada pelo Fiscal antes de gravar qualquer BM", async () => {
    const data = preview(); data.periodStatus = "CLOSED"; mocks.preview.mockResolvedValue(data);
    expect((await generateBillings({}, form())).error).toContain("encerrada pelo Fiscal"); expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("deduplica o mesmo destinatário antes de salvar o BM", async () => {
    const data = preview();
    data.contacts.push({ id: "contact-duplicate", billing_unit_id: "unit", type: "TO", name: "Duplicado", email: "TESTE@EXAMPLE.COM" });
    mocks.preview.mockResolvedValue(data);
    await generateBillings({}, form());
    expect(mocks.rpc).toHaveBeenCalledWith("generate_billing_transaction", expect.objectContaining({ p_recipients: [{ sourceContactId: "contact", type: "TO", name: "Teste", email: "teste@example.com" }] }));
  });
  it("preserva boletim ativo existente", async () => {
    mocks.existing.mockResolvedValue({ data: { id: "bm" }, error: null });
    expect((await generateBillings({}, form())).success).toContain("1 já existente"); expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("não gera quando a consulta de existência falha", async () => {
    mocks.existing.mockResolvedValue({ data: null, error: { code: "timeout" } });
    expect((await generateBillings({}, form())).error).toBeTruthy(); expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("não trata qualquer conflito de unicidade como sucesso", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "23505" } });
    expect((await generateBillings({}, form())).error).toBeTruthy();
    mocks.existing.mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: { id: "concurrent" }, error: null });
    expect((await generateBillings({}, form())).success).toContain("1 já existente");
  });
  it("recusa confirmação vazia do banco", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null }); expect((await generateBillings({}, form())).error).toBeTruthy();
  });
  it("mantém chave determinística na repetição da operação", async () => {
    await generateBillings({}, form()); await generateBillings({}, form());
    expect(mocks.rpc.mock.calls[0][1].p_idempotency_key).toBe(mocks.rpc.mock.calls[1][1].p_idempotency_key);
  });
});
