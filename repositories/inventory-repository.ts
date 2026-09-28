import type { SupabaseClient } from "@supabase/supabase-js";
import type { NormalizedAsset } from "@/types/inventory";

export type ImportCounters = { inserted_count: number; updated_count: number; unchanged_count: number };
export type ImportErrorInput = { row_index: number; error_code: string; message: string; external_key?: string };

export interface InventoryImportRepository {
  findByIdempotencyKey(key: string): Promise<Record<string, unknown> | null>;
  startImport(input: { provider: string; idempotencyKey: string; requestedBy: string }): Promise<string>;
  recordErrors(importId: string, errors: ImportErrorInput[]): Promise<void>;
  applyAssets(importId: string, assets: NormalizedAsset[]): Promise<ImportCounters>;
  deactivateAssetsAbsentFromSnapshot(importId: string): Promise<number>;
  finishImport(importId: string, input: ImportCounters & { receivedCount: number; errorCount: number; durationMs: number; deactivatedCount: number }): Promise<void>;
  failImport(importId: string, safeMessage: string, durationMs: number): Promise<void>;
}

export class InventoryRepository implements InventoryImportRepository {
  constructor(private readonly client: SupabaseClient) {}

  async findByIdempotencyKey(key: string) {
    const { data, error } = await this.client.from("inventory_imports").select("*").eq("idempotency_key", key).maybeSingle();
    if (error) throw error;
    return data as Record<string, unknown> | null;
  }

  async startImport(input: { provider: string; idempotencyKey: string; requestedBy: string }) {
    const { data, error } = await this.client.from("inventory_imports").insert({
      provider: input.provider,
      idempotency_key: input.idempotencyKey,
      requested_by: input.requestedBy,
      status: "RUNNING",
    }).select("id").single();
    if (error) throw error;
    return data.id as string;
  }

  async recordErrors(importId: string, errors: ImportErrorInput[]) {
    if (!errors.length) return;
    const { error } = await this.client.from("inventory_import_errors").insert(errors.map((item) => ({
      inventory_import_id: importId,
      row_index: item.row_index,
      error_code: item.error_code,
      message: item.message,
      external_key: item.external_key ?? null,
      payload_redacted: null,
    })));
    if (error) throw error;
  }

  async applyAssets(importId: string, assets: NormalizedAsset[]): Promise<ImportCounters> {
    if (!assets.length) return { inserted_count: 0, updated_count: 0, unchanged_count: 0 };
    const { data, error } = await this.client.rpc("apply_inventory_import", { p_import_id: importId, p_assets: assets });
    if (error) throw error;
    const counters = Array.isArray(data) ? data[0] : data;
    return counters as ImportCounters;
  }

  async deactivateAssetsAbsentFromSnapshot(importId: string) {
    const { data, error } = await this.client.rpc("deactivate_assets_absent_from_inventory_import", { p_import_id: importId });
    if (error) throw error;
    return Number(data ?? 0);
  }

  async finishImport(importId: string, input: ImportCounters & { receivedCount: number; errorCount: number; durationMs: number; deactivatedCount: number }) {
    const { error } = await this.client.from("inventory_imports").update({
      status: input.errorCount ? "PARTIAL" : "SUCCEEDED",
      received_count: input.receivedCount,
      inserted_count: input.inserted_count,
      updated_count: input.updated_count,
      unchanged_count: input.unchanged_count,
      error_count: input.errorCount,
      deactivated_count: input.deactivatedCount,
      duration_ms: input.durationMs,
      finished_at: new Date().toISOString(),
    }).eq("id", importId).eq("status", "RUNNING");
    if (error) throw error;
  }

  async failImport(importId: string, safeMessage: string, durationMs: number) {
    await this.client.from("inventory_imports").update({
      status: "FAILED", error_summary: safeMessage, duration_ms: durationMs,
      finished_at: new Date().toISOString(),
    }).eq("id", importId).eq("status", "RUNNING");
  }
}
