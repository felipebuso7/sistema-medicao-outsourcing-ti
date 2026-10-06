import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getMilldeskConfig, hasMilldeskConfig } from "@/features/inventory/milldesk-config";
import { MilldeskInventoryProvider } from "@/features/inventory/providers/milldesk-inventory-provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { InventoryRepository } from "@/repositories/inventory-repository";
import { syncMilldeskStructure } from "@/services/commercial/sync-milldesk-structure";
import { importInventory } from "@/services/inventory/import-inventory";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { url, token } = getMilldeskConfig();
  if (!hasMilldeskConfig()) return Response.json({ error: "milldesk_not_configured" }, { status: 503 });
  const admin = createAdminClient();
  const owner = await admin.from("user_roles").select("user_id").eq("role", "OWNER").limit(1).maybeSingle();
  if (owner.error || !owner.data?.user_id) return Response.json({ error: "inventory_cron_actor_not_configured" }, { status: 503 });
  try {
    const result = await importInventory({
      provider: new MilldeskInventoryProvider({ url, token }),
      repository: new InventoryRepository(admin),
      idempotencyKey: randomUUID(),
      requestedBy: owner.data.user_id,
    });
    const structure = await syncMilldeskStructure();
    return Response.json({ status: result.status, importId: result.importId, received: result.received, inserted: result.inserted, updated: result.updated, unchanged: result.unchanged, deactivated: result.deactivated, errors: result.errors, structure });
  } catch (error) {
    console.error("Falha na sincronização agendada do Milldesk", { detail: error instanceof Error ? error.message : "unknown" });
    return Response.json({ error: "inventory_sync_failed" }, { status: 500 });
  }
}
