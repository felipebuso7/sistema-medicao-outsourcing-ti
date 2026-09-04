import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ reset: vi.fn(), insert: vi.fn(), audit: vi.fn(), send: vi.fn(), redirect: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { resetPasswordForEmail: m.reset } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (table: string) => table === "audit_logs" ? { insert: m.audit } : { insert: m.insert } }) }));
vi.mock("@/features/email/email-provider", () => ({ getEmailProvider: () => ({ send: m.send }) }));

import { requestPasswordReset, requestPlatformAccess } from "./actions";

function form(values: Record<string, string>) { const data = new FormData(); Object.entries(values).forEach(([key, value]) => data.set(key, value)); return data; }

describe("recuperação e solicitação pública de acesso", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("APP_URL", "https://app.example.com");
    vi.stubEnv("EMAIL_MODE", "dry-run");
    m.reset.mockResolvedValue({ error: null });
    m.insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "10000000-0000-4000-8000-000000000001" }, error: null }) }) });
    m.audit.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("envia recuperação para a rota que estabelece a sessão", async () => {
    const result = await requestPasswordReset({}, form({ email: "pessoa@example.com" }));
    expect(result.error).toBe("LINK_ENVIADO");
    expect(m.reset).toHaveBeenCalledWith("pessoa@example.com", { redirectTo: "https://app.example.com/auth/recovery" });
  });

  it("registra solicitação sem criar usuário", async () => {
    const result = await requestPlatformAccess({}, form({ name: "Pessoa Teste", email: "Pessoa@Example.com", website: "" }));
    expect(result.error).toBe("SOLICITACAO_ENVIADA");
    expect(m.insert).toHaveBeenCalledWith(expect.objectContaining({ email: "pessoa@example.com", requested_role: "TI_VIEWER" }));
    expect(m.reset).not.toHaveBeenCalled();
  });

  it("trata solicitação duplicada sem revelar cadastro existente", async () => {
    m.insert.mockReturnValue({ select: () => ({ single: async () => ({ data: null, error: { code: "23505" } }) }) });
    const result = await requestPlatformAccess({}, form({ name: "Pessoa Teste", email: "pessoa@example.com", website: "" }));
    expect(result.error).toBe("SOLICITACAO_ENVIADA");
  });
});
