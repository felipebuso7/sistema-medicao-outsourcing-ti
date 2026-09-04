import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), rpc: vi.fn() }));
vi.mock("svix", () => ({ Webhook: class { verify(payload: string, headers: unknown) { return mocks.verify(payload, headers); } } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
import { POST } from "./route";

const payload = { type: "email.delivered", created_at: "2026-09-04T18:00:00.000Z", data: { email_id: "provider-message-id" } };
const request = () => new Request("https://example.com/api/webhooks/resend", { method: "POST", headers: { "svix-id": "event-id", "svix-timestamp": "1788544800", "svix-signature": "v1,signature" }, body: JSON.stringify(payload) });

describe("webhook de entrega Resend", () => {
  beforeEach(() => { vi.stubEnv("RESEND_WEBHOOK_SECRET", "whsec_test"); mocks.verify.mockReset().mockReturnValue(payload); mocks.rpc.mockReset().mockResolvedValue({ data: true, error: null }); });
  afterEach(() => vi.unstubAllEnvs());

  it("rejeita assinatura inválida sem acessar o banco", async () => {
    mocks.verify.mockImplementation(() => { throw new Error("invalid"); });
    const response = await POST(request());
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("registra evento autenticado pelo identificador idempotente", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, duplicate: false });
    expect(mocks.rpc).toHaveBeenCalledWith("record_resend_webhook_event", expect.objectContaining({ p_svix_id: "event-id", p_message_id: "provider-message-id", p_event_type: "email.delivered" }));
  });

  it("confirma duplicata sem processá-la novamente", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    const response = await POST(request());
    expect(await response.json()).toEqual({ ok: true, duplicate: true });
  });

  it("não expõe detalhes de falha do banco", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "private detail" } });
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("private detail");
  });
});
