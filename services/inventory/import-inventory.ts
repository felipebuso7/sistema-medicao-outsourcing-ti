import { normalizeAsset, MissingStableAssetKeyError } from "../../features/inventory/domain/normalize-asset";
import type { ImportErrorInput, InventoryImportRepository } from "@/repositories/inventory-repository";
import type { InventoryProvider, NormalizedAsset } from "@/types/inventory";

export type InventoryImportResult = {
  importId: string;
  status: "SUCCEEDED" | "PARTIAL";
  received: number;
  inserted: number;
  updated: number;
  unchanged: number;
  errors: number;
  deactivated: number;
};

export async function importInventory(input: {
  provider: InventoryProvider;
  repository: InventoryImportRepository;
  idempotencyKey: string;
  requestedBy: string;
}): Promise<InventoryImportResult> {
  const previous = await input.repository.findByIdempotencyKey(input.idempotencyKey);
  if (previous && previous.status !== "RUNNING" && previous.status !== "FAILED") {
    return {
      importId: previous.id, status: previous.status,
      received: previous.received_count, inserted: previous.inserted_count,
      updated: previous.updated_count, unchanged: previous.unchanged_count, errors: previous.error_count,
      deactivated: previous.deactivated_count ?? 0,
    } as InventoryImportResult;
  }
  if (previous) throw new Error(previous.status === "RUNNING" ? "Esta importação já está em andamento." : "Esta chave já pertence a uma tentativa encerrada com falha.");

  const startedAt = performance.now();
  const importId = await input.repository.startImport({ provider: input.provider.name, idempotencyKey: input.idempotencyKey, requestedBy: input.requestedBy });
  try {
    const fetched = await input.provider.fetchAssets();
    const normalized: NormalizedAsset[] = [];
    const errors: ImportErrorInput[] = fetched.rejected.map(({ rowIndex, code, message }) => ({ row_index: rowIndex, error_code: code, message }));
    const seenAssets = new Map<string, NormalizedAsset>();

    fetched.assets.forEach((asset, index) => {
      try {
        const item = normalizeAsset(asset);
        const previousItem = seenAssets.get(item.externalKey);
        if (previousItem) {
          if (previousItem.sourceHash !== item.sourceHash) {
            errors.push({ row_index: index, external_key: item.externalKey, error_code: "DUPLICATE_EXTERNAL_KEY", message: "Chave externa repetida com dados divergentes no mesmo payload." });
          }
          return;
        }
        seenAssets.set(item.externalKey, item);
        normalized.push(item);
      } catch (error) {
        errors.push({ row_index: index, error_code: error instanceof MissingStableAssetKeyError ? "MISSING_STABLE_KEY" : "NORMALIZATION_ERROR", message: error instanceof MissingStableAssetKeyError ? error.message : "Falha ao normalizar o registro." });
      }
    });

    await input.repository.recordErrors(importId, errors);
    const counters = await input.repository.applyAssets(importId, normalized);
    // Reconcile only a complete and valid source snapshot. A partial or empty response
    // must never disable operational assets because of an upstream API failure.
    const deactivated = errors.length === 0 && normalized.length > 0
      ? await input.repository.deactivateAssetsAbsentFromSnapshot(importId)
      : 0;
    const durationMs = Math.round(performance.now() - startedAt);
    await input.repository.finishImport(importId, { ...counters, receivedCount: fetched.receivedCount, errorCount: errors.length, durationMs, deactivatedCount: deactivated });
    return { importId, status: errors.length ? "PARTIAL" : "SUCCEEDED", received: fetched.receivedCount, inserted: counters.inserted_count, updated: counters.updated_count, unchanged: counters.unchanged_count, errors: errors.length, deactivated };
  } catch (error) {
    await input.repository.failImport(importId, getSafeFailureMessage(error), Math.round(performance.now() - startedAt));
    throw error;
  }
}

function getSafeFailureMessage(error: unknown): string {
  if (!(error instanceof Error)) return "IMPORT_FAILED: Falha na consulta ou persistência do inventário.";
  const codeValue = (error as unknown as { code?: unknown }).code;
  const code = typeof codeValue === "string" ? codeValue : "IMPORT_FAILED";
  const detail = error.message
    .replace(/https?:\/\/\S+/gi, "[endpoint]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/(token|authorization)[=:]\s*\S+/gi, "$1=[redacted]")
    .slice(0, 500);
  return `${code}: ${detail}`;
}
