"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MilldeskInventoryProvider } from "@/features/inventory/providers/milldesk-inventory-provider";
import {getMilldeskConfig} from "@/features/inventory/milldesk-config";
import { createClient } from "@/lib/supabase/server";
import { InventoryRepository } from "@/repositories/inventory-repository";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { importInventory } from "@/services/inventory/import-inventory";
import { syncMilldeskStructure } from "@/services/commercial/sync-milldesk-structure";

export type ImportActionState = { success?: string; error?: string };

const idempotencySchema = z.string().uuid();

export async function runInventoryImport(_: ImportActionState, formData: FormData): Promise<ImportActionState> {
  const user = await getCurrentUser();
  if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) return { error: "Seu perfil não permite importar o inventário." };
  const key = idempotencySchema.safeParse(formData.get("idempotencyKey"));
  if (!key.success) return { error: "Identificador da operação inválido. Atualize a página e tente novamente." };
  const {url,token}=getMilldeskConfig();
  if (!url) return { error: "Integração Milldesk não configurada no servidor." };

  try {
    const supabase = await createClient();
    const result = await importInventory({
      provider: new MilldeskInventoryProvider({ url, token }),
      repository: new InventoryRepository(supabase),
      idempotencyKey: key.data,
      requestedBy: user.id,
    });
    const structure = await syncMilldeskStructure();
    revalidatePath("/inventario");
    revalidatePath("/inventario/importacao");
    revalidatePath("/cadastros");
    return { success: `Sincronização concluída: ${result.inserted} novos, ${result.updated} atualizados, ${result.unchanged} inalterados, ${result.deactivated} desativados por ausência no Milldesk e ${result.errors} erros. Estrutura: ${structure.companiesCreated} empresa(s), ${structure.unitsCreated} departamento(s) e ${structure.assetsLinked} vínculo(s) criado(s) ou atualizado(s).` };
  } catch {
    return { error: "A importação falhou. Consulte o histórico antes de tentar novamente." };
  }
}
