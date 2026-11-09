"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { calculateContractTerminationTimeline } from "@/features/contracts/domain/contract-termination-timeline";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.string().uuid();
const assetIds = z.array(z.string().uuid()).min(1).max(500);
export type TerminationTimelineState = { error?: string; success?: string; simulationId?: string };

function target(contractId: string, assetId: string, returnDate: string, notice: string, value: string) {
  const query = new URLSearchParams({ contrato: contractId, ativo: assetId, devolucao: returnDate, [notice]: value });
  return `/rescisao?${query.toString()}`;
}

export async function saveTerminationTimeline(formData: FormData) {
  const contractId = id.safeParse(formData.get("contractId")); const assetId = id.safeParse(formData.get("assetId")); const returnDate = date.safeParse(formData.get("returnDate"));
  if (!contractId.success || !assetId.success || !returnDate.success) redirect("/rescisao?erro=Dados+da+simulação+inválidos.");
  const user = await getCurrentUser();
  if (!user?.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) redirect(target(contractId.data, assetId.data, returnDate.data, "erro", "Seu perfil não pode registrar simulações."));
  const supabase = await createClient();
  const contractResult = await supabase.from("company_contracts").select("id,company_id,started_at,ends_at").eq("id", contractId.data).in("status", ["DRAFT", "ACTIVE"]).maybeSingle();
  const contract = contractResult.data;
  if (!contract) redirect(target(contractId.data, assetId.data, returnDate.data, "erro", "Contrato não encontrado ou indisponível."));
  const assetResult = await supabase.from("assets").select("id,company_id,hostname,serial,patrimony,delivered_at,billing_units(name)").eq("id", assetId.data).eq("company_id", contract.company_id).maybeSingle();
  const asset = assetResult.data;
  if (!asset) redirect(target(contractId.data, assetId.data, returnDate.data, "erro", "O ativo não pertence à empresa do contrato."));
  let timeline: ReturnType<typeof calculateContractTerminationTimeline>;
  try { timeline = calculateContractTerminationTimeline({ contractStartsAt: contract.started_at, contractEndsAt: contract.ends_at, deliveredAt: asset.delivered_at, proposedReturnAt: returnDate.data }); }
  catch (error) { redirect(target(contractId.data, assetId.data, returnDate.data, "erro", error instanceof Error ? error.message : "Não foi possível calcular a linha do tempo.")); }
  const unit = asset.billing_units as { name?: string } | null;
  const result = await supabase.rpc("save_contract_termination_timeline", {
    p_contract_id: contractId.data, p_return_date: returnDate.data, p_asset_id: assetId.data,
    p_serial_snapshot: asset.serial ?? asset.patrimony ?? "", p_hostname_snapshot: asset.hostname ?? "", p_billing_unit_snapshot: unit?.name ?? "",
    p_delivered_at: asset.delivered_at, p_usage_days: timeline.assetUsageDays, p_remaining_days: timeline.remainingContractDaysAtReturn,
    p_before_delivery_days: timeline.contractDaysBeforeDelivery,
    p_calculation_snapshot: { contractDays: timeline.contractDays, deliveredDuringContract: timeline.deliveredDuringContract, returnAfterContractEnd: timeline.returnAfterContractEnd },
  });
  if (result.error) redirect(target(contractId.data, assetId.data, returnDate.data, "erro", "Não foi possível registrar a prévia temporal. Confirme se a estrutura de rescisão está aplicada no banco."));
  redirect(target(contractId.data, assetId.data, returnDate.data, "salvo", "Prévia temporal registrada. Multa financeira permanece R$ 0,00."));
}

export async function saveTerminationTimelineBatch(_: TerminationTimelineState, formData: FormData): Promise<TerminationTimelineState> {
  const contractId = id.safeParse(formData.get("contractId")); const returnDate = date.safeParse(formData.get("returnDate"));
  let selectedIds: z.infer<typeof assetIds>;
  try { selectedIds = assetIds.parse(JSON.parse(String(formData.get("assetIds") ?? "[]"))); }
  catch { return { error: "Selecione ao menos um ativo válido para registrar a prévia." }; }
  if (!contractId.success || !returnDate.success) return { error: "Dados da prévia de rescisão inválidos." };
  const user = await getCurrentUser();
  if (!user?.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) return { error: "Seu perfil não pode registrar prévias de rescisão." };
  const supabase = await createClient();
  const contractResult = await supabase.from("company_contracts").select("id,company_id,started_at,ends_at").eq("id", contractId.data).in("status", ["DRAFT", "ACTIVE"]).maybeSingle();
  const contract = contractResult.data;
  if (!contract) return { error: "Contrato não encontrado ou indisponível." };
  const assetsResult = await supabase.from("assets").select("id,company_id,hostname,serial,patrimony,delivered_at,billing_units(name)").in("id", selectedIds).eq("company_id", contract.company_id);
  const assets = assetsResult.data ?? [];
  if (assetsResult.error || assets.length !== selectedIds.length) return { error: "Um ou mais ativos não pertencem à empresa deste contrato." };
  const items: Array<Record<string, unknown>> = [];
  for (const asset of assets) {
    try {
      const timeline = calculateContractTerminationTimeline({ contractStartsAt: contract.started_at, contractEndsAt: contract.ends_at, deliveredAt: asset.delivered_at, proposedReturnAt: returnDate.data });
      const unit = Array.isArray(asset.billing_units) ? asset.billing_units[0] : asset.billing_units;
      items.push({ asset_id: asset.id, serial_snapshot: asset.serial ?? asset.patrimony ?? "", hostname_snapshot: asset.hostname ?? "", billing_unit_snapshot: unit?.name ?? "", delivered_at_snapshot: asset.delivered_at, usage_days: timeline.assetUsageDays, remaining_days: timeline.remainingContractDaysAtReturn, before_delivery_days: timeline.contractDaysBeforeDelivery, calculation_snapshot: { contractDays: timeline.contractDays, deliveredDuringContract: timeline.deliveredDuringContract, returnAfterContractEnd: timeline.returnAfterContractEnd } });
    } catch (error) { return { error: error instanceof Error ? error.message : "Não foi possível calcular a linha do tempo de um ativo selecionado." }; }
  }
  const saved = await supabase.rpc("save_contract_termination_timeline_batch", { p_contract_id: contractId.data, p_return_date: returnDate.data, p_items: items });
  if (saved.error || !saved.data) return { error: "Não foi possível registrar a prévia temporal. Confirme se a estrutura de rescisão está atualizada no banco." };
  return { success: `Prévia temporal registrada com ${items.length} ativo(s). A multa financeira permanece em R$ 0,00 até a aprovação da regra comercial.`, simulationId: saved.data };
}
