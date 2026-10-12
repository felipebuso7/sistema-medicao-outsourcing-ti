"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { calculateContractTerminationTimeline } from "@/features/contracts/domain/contract-termination-timeline";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.string().uuid();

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
