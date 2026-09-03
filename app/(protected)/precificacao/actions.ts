"use server";

import { revalidatePath } from "next/cache";
import { parseBrlInput } from "@/features/pricing/domain/pricing";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { pricingRuleSchema } from "@/validations/pricing";
import { z } from "zod";

export type PricingActionState = { success?: string; error?: string };

export async function createPricingRule(_: PricingActionState, formData: FormData): Promise<PricingActionState> {
  const user = await getCurrentUser();
  if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) return { error: "Seu perfil não permite alterar preços." };
  const input = pricingRuleSchema.safeParse({
    assetTypeId: formData.get("assetTypeId"), billingEnabled: formData.get("billingEnabled") === "yes",
    monthlyPrice: String(formData.get("monthlyPrice") ?? ""), effectiveFrom: formData.get("effectiveFrom"),
    effectiveTo: String(formData.get("effectiveTo") ?? ""), description: String(formData.get("description") ?? ""),
  });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Dados inválidos." };
  const ruleId = String(formData.get("ruleId") ?? "");
  let expectedRule: unknown;
  if (ruleId) {
    if (!z.string().uuid().safeParse(ruleId).success) return { error: "Política inválida." };
    try {
      expectedRule = JSON.parse(String(formData.get("expectedRule") ?? ""));
      if (!expectedRule || typeof expectedRule !== "object" || Array.isArray(expectedRule)) throw new Error();
    } catch { return { error: "Reabra a política para carregar os dados atuais." }; }
  }
  const monthlyPrice = input.data.billingEnabled ? parseBrlInput(input.data.monthlyPrice) : null;
  const supabase = await createClient();
  const { error } = await supabase.rpc(ruleId ? "edit_pricing_rule" : "create_pricing_rule", {
    ...(ruleId ? { p_rule_id: ruleId, p_expected: expectedRule } : {}),
    p_asset_type_id: input.data.assetTypeId, p_billing_enabled: input.data.billingEnabled,
    p_monthly_price: monthlyPrice, p_effective_from: input.data.effectiveFrom,
    p_effective_to: input.data.effectiveTo, p_description: input.data.description,
  });
  if (error) {
    if (error.code === "40001") return { error: "Esta política foi alterada por outra pessoa. Atualize a página e reabra o formulário." };
    if (error.code === "PGRST202" || error.code === "42883") return { error: "A edição depende da atualização do banco (migração 018). Nenhuma alteração foi salva." };
    if (error.code === "23P01") return { error: "Já existe uma regra vigente nesse período." };
    return { error: "Não foi possível versionar a regra de preço." };
  }
  revalidatePath("/precificacao");
  return { success: ruleId ? "Política atualizada com registro de auditoria." : "Nova versão de preço criada sem alterar o histórico." };
}
