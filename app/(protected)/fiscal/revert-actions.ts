"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";

export type BulkRevertState = { error?: string; success?: string };

export async function revertFiscalBillings(_: BulkRevertState, formData: FormData): Promise<BulkRevertState> {
  const user = await getCurrentUser();
  if (!user?.roles.some(role => role === "ADMIN" || role === "TI_BILLING" || role === "FISCAL")) return { error: "Perfil sem permissão para reverter BMs." };
  const parsed = z.object({ ids: z.array(z.string().uuid()).min(1), reason: z.string().trim().min(10).max(2000) }).safeParse({ ids: formData.getAll("billingId"), reason: formData.get("reason") });
  if (!parsed.success) return { error: "Selecione ao menos um BM e informe um motivo de 10 a 2.000 caracteres." };
  const result = await (await createClient()).rpc("revert_billings_from_fiscal", { p_billing_ids: parsed.data.ids, p_reason: parsed.data.reason });
  if (result.error) return { error: "Não foi possível reverter o lote. A operação foi cancelada sem alterar os BMs; confirme se o faturamento consolidado ainda não foi enviado." };
  revalidatePath("/fiscal"); revalidatePath("/cobrancas/historico");
  return { success: `${Number(result.data ?? 0)} BM(s) devolvido(s) para correção. A prévia fiscal foi invalidada.` };
}
