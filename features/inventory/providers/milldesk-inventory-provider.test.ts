import { describe, expect, it, vi } from "vitest";
import { InventoryProviderError, MilldeskInventoryProvider } from "./milldesk-inventory-provider";

describe("MilldeskInventoryProvider", () => {
  it("mapeia o contrato legado sem expor token no payload", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ enabled: true, asset: "NB-01", type: "Notebook", serial: "S1", expiration_date: "26/08/2026" }]), { status: 200 }));
    const provider = new MilldeskInventoryProvider({ url: "https://example.test/api/{token}/listAssets", token: "secret", fetchFn, sleep: async () => undefined });
    const result = await provider.fetchAssets();
    expect(result.assets[0]).toMatchObject({ hostname: "NB-01", deliveredAt: "2026-08-26", sourceExpirationDate: "2026-08-26", serial: "S1" });
    expect(fetchFn.mock.calls[0][0]).toContain("secret");
    expect(JSON.stringify(result)).not.toContain("secret");
  });
  it("repete falhas transitórias e então conclui", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(new Response("[]", { status: 200 }));
    const provider = new MilldeskInventoryProvider({ url: "https://example.test", token: "secret", fetchFn, sleep: async () => undefined });
    await expect(provider.fetchAssets()).resolves.toMatchObject({ receivedCount: 0 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
  it("não repete erro HTTP definitivo", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response("", { status: 401 }));
    const provider = new MilldeskInventoryProvider({ url: "https://example.test", token: "secret", fetchFn, sleep: async () => undefined });
    await expect(provider.fetchAssets()).rejects.toBeInstanceOf(InventoryProviderError);
    expect(fetchFn).toHaveBeenCalledOnce();
  });
  it("preserva a causa da falha após esgotar as tentativas", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response("", { status: 503 }));
    const provider = new MilldeskInventoryProvider({ url: "https://example.test", fetchFn, sleep: async () => undefined, maxAttempts: 2 });
    await expect(provider.fetchAssets()).rejects.toMatchObject({ code: "FETCH_FAILED", message: expect.stringContaining("HTTP 503") });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
  it("descarta datas impossíveis ou fora da faixa operacional", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify([
      { enabled: true, asset: "NB-01", type: "Notebook", serial: "S1", expiration_date: "31/02/2026" },
      { enabled: true, asset: "NB-02", type: "Notebook", serial: "S2", expiration_date: "0202-05-28" },
    ]), { status: 200 }));
    const provider = new MilldeskInventoryProvider({ url: "https://example.test", fetchFn, sleep: async () => undefined });

    const result = await provider.fetchAssets();

    expect(result.assets).toHaveLength(2);
    expect(result.assets[0]).toMatchObject({ deliveredAt: "2000-01-01", sourceExpirationDate: null });
    expect(result.assets[1]).toMatchObject({ deliveredAt: "2000-01-01", sourceExpirationDate: null });
  });
});
