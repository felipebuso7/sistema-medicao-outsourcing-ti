import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), rpc: vi.fn(), invite: vi.fn(), send: vi.fn(), reset: vi.fn(), getUserById: vi.fn(), audit: vi.fn(), grant: vi.fn(), roles: vi.fn(), refresh: vi.fn(), googleAccess: vi.fn(), googleWrite: vi.fn() }));
vi.mock("@/services/auth/get-current-user", () => ({ getCurrentUser: m.user }));
vi.mock("next/cache", () => ({ revalidatePath: m.refresh }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc, auth: { resetPasswordForEmail: m.reset } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: { generateLink: m.invite, getUserById: m.getUserById } }, from: (table: string) => table === "audit_logs" ? { insert: m.audit } : { insert: m.grant, select: () => ({ eq: m.roles }) } }) }));
vi.mock("@/features/email/email-provider", () => ({ getEmailConfiguration: () => ({ ready: true, provider: "SMTP", mode: "smtp", missing: [] }), getEmailProvider: () => ({ send: m.send }), SERVICIA_EMAIL_SIGNATURE: "GESTÃO DE OUTSOURCING | SERVICIA" }));
vi.mock("@/lib/google/sheets", () => ({ googleAccessToken: m.googleAccess, testGoogleSheetsWriteAccess: m.googleWrite, googleSheetDeliveryMessage: (error: unknown) => error instanceof Error ? error.message : "Falha Google" }));
import { invitePlatformUser, saveBmTemplate, sendUserPasswordReset, testGoogleSheetsConnection } from "./actions";
function form(values: Record<string, string>) { const data = new FormData(); Object.entries(values).forEach(([key, value]) => data.set(key, value)); return data; }
const invite = () => form({ email: "teste@example.com", name: "Pessoa Teste", role: "TI_VIEWER" });
const template = () => form({ subject: "BM {{competencia}}", body: "Mensagem de teste para {{departamento}}.", version: "0" });
describe("Administração", () => {
  beforeEach(() => {
    vi.resetAllMocks(); vi.stubEnv("APP_URL", "https://app.example.com"); vi.stubEnv("VERCEL_ENV", "preview");
    m.user.mockResolvedValue({ id: "admin", roles: ["ADMIN"] }); m.rpc.mockResolvedValue({ data: 1, error: null });
    m.audit.mockResolvedValue({ error: null }); m.invite.mockResolvedValue({ data: { user: { id: "new-user" }, properties: { action_link: "https://app.example.com/access" } }, error: null }); m.send.mockResolvedValue({ provider: "smtp", messageId: "id", acceptedAt: "2026-09-24T00:00:00Z" });
    m.reset.mockResolvedValue({ error: null }); m.getUserById.mockResolvedValue({ data: { user: { email: "teste@example.com" } }, error: null });
    m.roles.mockResolvedValue({ data: [], error: null }); m.grant.mockResolvedValue({ error: null });
    m.googleAccess.mockResolvedValue("token");
    m.googleWrite.mockResolvedValue(undefined);
  });
  afterEach(() => vi.unstubAllEnvs());
  it("bloqueia ações para não administradores", async () => {
    m.user.mockResolvedValue({ roles: ["TI_BILLING"] });
    expect((await invitePlatformUser({}, invite())).error).toBeTruthy(); expect((await saveBmTemplate({}, template())).error).toBeTruthy();
    expect(m.invite).not.toHaveBeenCalled(); expect(m.rpc).not.toHaveBeenCalled();
  });
  it("salva com controle de versão", async () => {
    expect((await saveBmTemplate({}, template())).version).toBe(1);
    expect(m.rpc).toHaveBeenCalledWith("save_bm_email_template", expect.objectContaining({ p_expected_version: 0 }));
  });
  it("exibe conflito de template sem sucesso falso", async () => {
    m.rpc.mockResolvedValue({ error: { code: "40001" } }); expect((await saveBmTemplate({}, template())).error).toContain("Outro administrador");
  });
  it("bloqueia variável indisponível antes da chamada ao banco", async () => {
    const data = template(); data.set("body", "Mensagem com variável {{quantidade_boletins}}.");
    expect((await saveBmTemplate({}, data)).error).toContain("disponível"); expect(m.rpc).not.toHaveBeenCalled();
  });
  it("convida com redirecionamento e perfil explícito", async () => {
    expect((await invitePlatformUser({}, invite())).success).toBeTruthy();
    expect(m.invite).toHaveBeenCalledWith(expect.objectContaining({ type: "invite", email: "teste@example.com", options: expect.objectContaining({ redirectTo: "https://app.example.com/auth/recovery" }) }));
    expect(m.grant).toHaveBeenCalledWith({ user_id: "new-user", role: "TI_VIEWER", granted_by: "admin" });
  });
  it("bloqueia localhost em produção", async () => {
    vi.stubEnv("VERCEL_ENV", "production"); vi.stubEnv("APP_URL", "http://localhost:3000");
    expect((await invitePlatformUser({}, invite())).error).toContain("localhost"); expect(m.invite).not.toHaveBeenCalled();
  });
  it("não envia quando a auditoria inicial falha", async () => {
    m.audit.mockResolvedValue({ error: {} }); expect((await invitePlatformUser({}, invite())).error).toContain("Nenhum convite"); expect(m.invite).not.toHaveBeenCalled();
  });
  it("não atribui papel se convite falhar", async () => {
    m.invite.mockResolvedValue({ data: {}, error: {} }); expect((await invitePlatformUser({}, invite())).error).toBeTruthy(); expect(m.grant).not.toHaveBeenCalled();
  });
  it("não modifica permissões existentes", async () => {
    m.roles.mockResolvedValue({ data: [{ role: "ADMIN" }], error: null }); expect((await invitePlatformUser({}, invite())).error).toContain("perfil não foi alterado"); expect(m.grant).not.toHaveBeenCalled();
  });
  it("informa falha parcial de atribuição", async () => {
    m.grant.mockResolvedValue({ error: {} }); expect((await invitePlatformUser({}, invite())).error).toContain("perfil não pôde");
  });
  it("administrador força e-mail de redefinição com auditoria", async () => {
    const data = form({ userId: "10000000-0000-4000-8000-000000000001", email: "teste@example.com" });
    expect((await sendUserPasswordReset({}, data)).success).toContain("redefinição enviado");
    expect(m.invite).toHaveBeenCalledWith(expect.objectContaining({ type: "recovery", email: "teste@example.com", options: { redirectTo: "https://app.example.com/auth/recovery" } }));
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "PASSWORD_RESET_REQUESTED_BY_ADMIN" }));
  });
  it("não permite redefinir a senha da conta OWNER", async () => {
    m.roles.mockResolvedValue({ data: [{ role: "OWNER" }], error: null });
    const data = form({ userId: "10000000-0000-4000-8000-000000000001", email: "teste@example.com" });
    expect((await sendUserPasswordReset({}, data)).error).toContain("OWNER");
    expect(m.invite).not.toHaveBeenCalled();
  });
  it("valida escrita real na conexão Google", async () => {
    expect((await testGoogleSheetsConnection({})).success).toContain("criação, edição e remoção");
    expect(m.googleWrite).toHaveBeenCalledOnce();
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "GOOGLE_WORKSPACE_CONNECTION_TESTED" }));
  });
});
