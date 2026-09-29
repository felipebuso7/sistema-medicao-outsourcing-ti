"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/services/auth/get-current-user";

export type ForceFiscalState = { error?: string; success?: string };

export async function forceBillingPeriodToFiscal(_: ForceFiscalState, data: FormData): Promise<ForceFiscalState> {
  const user = await getCurrentUser();
  if (!user?.roles.some(role => role === "ADMIN" || role === "TI_BILLING")) return { error: "Seu perfil não permite forçar a liberação fiscal." };
  const parsed = z.object({ periodId: z.string().uuid(), confirmation: z.literal("FORCE_FISCAL") }).safeParse({ periodId: data.get("periodId"), confirmation: data.get("confirmation") });
  if (!parsed.success) return { error: "Confirme que todos os BMs foram revisados antes de forçar o Fiscal." };
  const result = await createAdminClient().rpc("force_billing_period_to_fiscal", { p_period_id: parsed.data.periodId, p_actor_id: user.id });
  if (result.error) return { error: "Não foi possível forçar o Fiscal. Todos os BMs ativos precisam estar enviados, sem pausas ou pendências." };
  revalidatePath("/cobrancas/historico");
  revalidatePath("/fiscal");
  return { success: `${Number(result.data ?? 0)} BM(s) foram liberados ao Fiscal sem aguardar as 72 horas. A ação foi registrada no histórico.` };
}
