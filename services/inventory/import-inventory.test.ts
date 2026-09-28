import { describe, expect, it, vi } from "vitest";
import { importInventory } from "./import-inventory";
import type { InventoryImportRepository } from "@/repositories/inventory-repository";
import type { InventoryProvider } from "@/types/inventory";

function repository(overrides: Partial<InventoryImportRepository> = {}): InventoryImportRepository {
  return {
    findByIdempotencyKey: vi.fn().mockResolvedValue(null),
    startImport: vi.fn().mockResolvedValue("00000000-0000-4000-8000-000000000001"),
    recordErrors: vi.fn().mockResolvedValue(undefined),
    applyAssets: vi.fn().mockResolvedValue({ inserted_count: 1, updated_count: 0, unchanged_count: 0 }),
    deactivateAssetsAbsentFromSnapshot: vi.fn().mockResolvedValue(0),
    finishImport: vi.fn().mockResolvedValue(undefined),
    failImport: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

const provider: InventoryProvider = {
  name: "MILLDESK",
  fetchAssets: vi.fn().mockResolvedValue({
    receivedCount: 1, durationMs: 10, rejected: [],
    assets: [{ enabled: true, hostname: "NB-01", sourceType: "Notebook", description: null, purchaseCost: null, purchasedAt: null, manufacturer: null, model: null, employeeName: null, invoice: null, patrimony: null, guarantee: null, sourceExpirationDate: null, deliveredAt: null, serial: "S1", sourceCompanyName: null, sourceDepartmentName: null, supplier: null, sourcePayload: {} }],
  }),
};

describe("importInventory", () => {
  it("persiste o lote e finaliza com os contadores", async () => {
    const repo = repository();
    const result = await importInventory({ provider, repository: repo, idempotencyKey: "00000000-0000-4000-8000-000000000002", requestedBy: "user" });
    expect(result).toMatchObject({ status: "SUCCEEDED", inserted: 1, errors: 0 });
    expect(repo.finishImport).toHaveBeenCalledOnce();
    expect(repo.deactivateAssetsAbsentFromSnapshot).toHaveBeenCalledOnce();
  });
  it("devolve a execução concluída para a mesma chave", async () => {
    const repo = repository({ findByIdempotencyKey: vi.fn().mockResolvedValue({ id: "import", status: "SUCCEEDED", received_count: 1, inserted_count: 1, updated_count: 0, unchanged_count: 0, error_count: 0 }) });
    const result = await importInventory({ provider, repository: repo, idempotencyKey: "same-key", requestedBy: "user" });
    expect(result.importId).toBe("import");
    expect(repo.startImport).not.toHaveBeenCalled();
  });
  it("marca a execução como falha sem vazar o erro técnico", async () => {
    const repo = repository();
    const brokenProvider: InventoryProvider = { name: "MILLDESK", fetchAssets: vi.fn().mockRejectedValue(new Error("secret detail")) };
    await expect(importInventory({ provider: brokenProvider, repository: repo, idempotencyKey: "key", requestedBy: "user" })).rejects.toThrow("secret detail");
    expect(repo.failImport).toHaveBeenCalledWith(expect.any(String), "Falha na consulta ou persistência do inventário.", expect.any(Number));
  });
  it("ignora registros idênticos repetidos sem gerar falso erro", async () => {
    const repo = repository();
    const duplicatedProvider: InventoryProvider = {
      name: "MILLDESK",
      fetchAssets: vi.fn().mockResolvedValue({
        receivedCount: 2,
        durationMs: 10,
        rejected: [],
        assets: [providerAsset(), providerAsset()],
      }),
    };

    const result = await importInventory({ provider: duplicatedProvider, repository: repo, idempotencyKey: "duplicate-identical", requestedBy: "user" });

    expect(result).toMatchObject({ status: "SUCCEEDED", received: 2, errors: 0 });
    expect(repo.applyAssets).toHaveBeenCalledWith(expect.any(String), [expect.objectContaining({ externalKey: "serial:S1" })]);
    expect(repo.recordErrors).toHaveBeenCalledWith(expect.any(String), []);
  });
  it("registra como erro a mesma chave com dados divergentes", async () => {
    const repo = repository();
    const conflictingProvider: InventoryProvider = {
      name: "MILLDESK",
      fetchAssets: vi.fn().mockResolvedValue({
        receivedCount: 2,
        durationMs: 10,
        rejected: [],
        assets: [providerAsset(), providerAsset({ hostname: "NB-DIVERGENTE" })],
      }),
    };

    const result = await importInventory({ provider: conflictingProvider, repository: repo, idempotencyKey: "duplicate-conflict", requestedBy: "user" });

    expect(result).toMatchObject({ status: "PARTIAL", received: 2, errors: 1 });
    expect(repo.recordErrors).toHaveBeenCalledWith(expect.any(String), [expect.objectContaining({ error_code: "DUPLICATE_EXTERNAL_KEY", external_key: "serial:S1" })]);
    expect(repo.deactivateAssetsAbsentFromSnapshot).not.toHaveBeenCalled();
  });
});

function providerAsset(overrides: Record<string, unknown> = {}) {
  return {
    enabled: true,
    hostname: "NB-01",
    sourceType: "Notebook",
    description: null,
    purchaseCost: null,
    purchasedAt: null,
    manufacturer: null,
    model: null,
    employeeName: null,
    invoice: null,
    patrimony: null,
    guarantee: null,
    sourceExpirationDate: null,
    deliveredAt: null,
    serial: "S1",
    sourceCompanyName: null,
    sourceDepartmentName: null,
    supplier: null,
    sourcePayload: {},
    ...overrides,
  };
}
