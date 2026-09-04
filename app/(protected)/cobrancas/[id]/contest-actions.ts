"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";

export type ContestState = { error?: string; success?: string };
export async function contestBilling(_: ContestState, data: FormData): Promise<ContestState> {
  const user = await getCurrentUser();
  if (!user?.roles.some(role => role === "ADMIN" || role === "TI_BILLING")) return { error: "Perfil sem permissão para pausar o BM para correção." };
  const parsed = z.object({ id: z.string().uuid(), reason: z.string().trim().min(10).max(2000) }).safeParse({ id: data.get("id"), reason: data.get("reason") });
  if (!parsed.success) return { error: "Informe um motivo de 10 a 2.000 caracteres." };
  const client = await createClient();
  const result = await client.rpc("transition_billing_status", { p_billing_id: parsed.data.id, p_target: "CONTESTED", p_reason: parsed.data.reason });
  if (result.error) return { error: "Não foi possível pausar o BM. Apenas boletins enviados podem ser pausados para correção; atualize a página e confira o status." };
  revalidatePath(`/cobrancas/${parsed.data.id}`);
  revalidatePath("/cobrancas/historico");
  revalidatePath("/fiscal");
  return { success: "BM pausado para correção. Somente esta obra/departamento saiu do fluxo fiscal; os demais BMs continuam. Nenhum valor foi recalculado nem e-mail reenviado." };
}
