"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";

export type RevertFiscalState = { error?: string; success?: string };

export async function revertBillingFromFiscal(_: RevertFiscalState, data: FormData): Promise<RevertFiscalState> {
  const user = await getCurrentUser();
  if (!user?.roles.some(role => role === "ADMIN" || role === "TI_BILLING" || role === "FISCAL")) return { error: "Perfil sem permissão para reverter o BM." };
  const parsed = z.object({ id: z.string().uuid(), reason: z.string().trim().min(10).max(2000) }).safeParse({ id: data.get("id"), reason: data.get("reason") });
  if (!parsed.success) return { error: "Informe um motivo de 10 a 2.000 caracteres." };
  const result = await (await createClient()).rpc("revert_billing_from_fiscal", { p_billing_id: parsed.data.id, p_reason: parsed.data.reason });
  if (result.error) return { error: "Não foi possível reverter. A reversão só é permitida antes de gerar o faturamento consolidado." };
  revalidatePath(`/cobrancas/${parsed.data.id}`); revalidatePath("/cobrancas/historico"); revalidatePath("/fiscal");
  return { success: "BM devolvido para correção. Após revisar, gere o PDF e envie novamente antes de liberá-lo ao lote fiscal." };
}
