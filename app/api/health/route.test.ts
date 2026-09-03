import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ limit: () => ({ abortSignal: mocks.query }) }) }) }),
}));
import { GET } from "./route";

describe("health check", () => {
  beforeEach(() => { mocks.query.mockReset(); });
  it("returns a non-cacheable healthy response when the database responds", async () => {
    mocks.query.mockResolvedValue({ error: null });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ status: "ok", database: "ok" });
    expect(mocks.query.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
  });
  it("does not disclose database errors", async () => {
    mocks.query.mockResolvedValue({ error: { message: "private database detail" } });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private database detail");
  });
  it("reports connection failure as unavailable", async () => {
    mocks.query.mockRejectedValue(new Error("connection timeout"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: "degraded", database: "unavailable" });
  });
});
