"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { competenceFromIsoDate, formatCompetence, nextCompetence } from "@/features/adjustments/domain/schedule-adjustment";
import { parseBrlInput } from "@/features/pricing/domain/pricing";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";

export type AdjustmentState = { success?: string; error?: string };
const schema = z.object({
  adjustmentDate: z.string(), assetId: z.string().uuid("Selecione um serial válido."), type: z.enum(["DEBIT", "CREDIT"]),
  reason: z.string().trim().min(2).max(160), description: z.string().trim().max(2_000), amount: z.string(),
}).superRefine((value, context) => {
  try { competenceFromIsoDate(value.adjustmentDate); } catch (error) { context.addIssue({ code: z.ZodIssueCode.custom, path: ["adjustmentDate"], message: error instanceof Error ? error.message : "Data inválida." }); }
  try { parseBrlInput(value.amount); } catch (error) { context.addIssue({ code: z.ZodIssueCode.custom, path: ["amount"], message: error instanceof Error ? error.message : "Valor inválido." }); }
});

export async function createAdjustment(_: AdjustmentState, formData: FormData): Promise<AdjustmentState> {
  const user = await getCurrentUser();
  if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) return { error: "Perfil sem permissão." };
  const parsed = schema.safeParse({ adjustmentDate: formData.get("adjustmentDate"), assetId: formData.get("assetId"), type: formData.get("type"), reason: formData.get("reason"), description: formData.get("description") ?? "", amount: formData.get("amount") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const data = parsed.data;
  const supabase = await createClient();
  const { data: asset, error: assetError } = await supabase.from("assets").select("id,enabled,serial,company_id,billing_unit_id").eq("id", data.assetId).maybeSingle();
  if (assetError || !asset || !asset.enabled) return { error: "Ativo não encontrado ou desativado." };
  if (!asset.serial || !asset.company_id || !asset.billing_unit_id) return { error: "O ativo precisa ter serial, empresa e obra/departamento vinculados." };

  // A dated adjustment always belongs to the following month's BM. It must never silently
  // move to a later competence, otherwise the financial effect becomes hard to audit.
  const competence = nextCompetence(competenceFromIsoDate(data.adjustmentDate));
  const [year, month] = competence.split("-").map(Number);
  const existingPeriod = await supabase.from("billing_periods").select("id,status").eq("reference_year", year).eq("reference_month", month).maybeSingle();
  if (existingPeriod.error) return { error: "Não foi possível verificar a competência do ajuste." };
  let targetPeriod: { id: string; status: string } | null = existingPeriod.data;
  if (targetPeriod) {
    const existingBilling = await supabase.from("billings").select("id").eq("billing_period_id", targetPeriod.id).eq("company_id", asset.company_id).eq("billing_unit_id", asset.billing_unit_id).eq("is_active_version", true).neq("status", "CANCELLED").limit(1).maybeSingle();
    if (existingBilling.error) return { error: "Não foi possível verificar se já existe BM para a competência." };
    if (existingBilling.data || targetPeriod.status === "CLOSED") return { error: `O BM de ${formatCompetence(competence)} já foi iniciado ou encerrado para esta obra. Pause/corrija o BM para incluir o ajuste nesta competência; o sistema não o transferirá automaticamente para outro mês.` };
    if (targetPeriod.status === "CANCELLED") {
      const reopened = await supabase.from("billing_periods").update({ status: "OPEN" }).eq("id", targetPeriod.id);
      if (reopened.error) return { error: `Não foi possível reabrir a competência ${formatCompetence(competence)} para o ajuste.` };
      targetPeriod = { ...targetPeriod, status: "OPEN" };
    }
  } else {
    const created = await supabase.from("billing_periods").insert({ reference_year: year, reference_month: month, start_date: `${competence}-01`, end_date: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) }).select("id,status").single();
    if (created.error) return { error: "Não foi possível abrir a competência do ajuste." };
    targetPeriod = created.data;
  }

  const datePtBr = data.adjustmentDate.split("-").reverse().join("/");
  const description = `[DATA_AJUSTE:${data.adjustmentDate}] ${data.description || data.reason}`;
  const inserted = await supabase.from("billing_adjustments").insert({
    billing_period_id: targetPeriod.id, company_id: asset.company_id, billing_unit_id: asset.billing_unit_id, asset_id: asset.id,
    scope: "ASSET", type: data.type, reason: data.reason, description, amount: parseBrlInput(data.amount), quantity: 1,
    created_by: user.id, status: "DRAFT",
  }).select("id").single();
  if (inserted.error || !inserted.data) return { error: "Não foi possível salvar o ajuste." };
  const approved = await supabase.rpc("transition_adjustment", { p_adjustment_id: inserted.data.id, p_target: "APPROVED", p_reason: null });
  if (approved.error) return { error: "O ajuste foi salvo como rascunho, mas não pôde ser programado. Use “Aprovar legado” na lista." };
  revalidatePath("/ajustes"); revalidatePath("/cobrancas");
  return { success: `Ajuste de ${datePtBr} salvo e programado para o BM de ${formatCompetence(competence)}.` };
}

export async function approveAdjustment(formData: FormData) {
  const user = await getCurrentUser(); if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) return;
  const id = z.string().uuid().safeParse(formData.get("id")); if (!id.success) return;
  const supabase = await createClient(); await supabase.rpc("transition_adjustment", { p_adjustment_id: id.data, p_target: "APPROVED", p_reason: null }); revalidatePath("/ajustes");
}

const manageSchema=z.object({id:z.string().uuid(),type:z.enum(["DEBIT","CREDIT"]),reason:z.string().trim().min(2).max(160),description:z.string().trim().max(2_000),amount:z.string()});
export async function updateAdjustment(formData:FormData){
  const user=await getCurrentUser();if(!user||!user.roles.some(role=>role==="ADMIN"||role==="TI_BILLING"))throw new Error("Perfil sem permissão.");
  const parsed=manageSchema.safeParse({id:formData.get("id"),type:formData.get("type"),reason:formData.get("reason"),description:formData.get("description")??"",amount:formData.get("amount")});if(!parsed.success)throw new Error(parsed.error.issues[0]?.message??"Dados inválidos.");
  let amount:string;try{amount=parseBrlInput(parsed.data.amount);}catch{throw new Error("Informe um valor válido.");}
  const supabase=await createClient();const current=await supabase.from("billing_adjustments").select("description").eq("id",parsed.data.id).maybeSingle();if(current.error||!current.data)throw new Error("Ajuste não encontrado.");
  const marker=current.data.description.match(/^\[DATA_AJUSTE:\d{4}-\d{2}-\d{2}\]\s*/)?.[0]??"";
  const result=await supabase.rpc("update_pending_adjustment",{p_adjustment_id:parsed.data.id,p_type:parsed.data.type,p_reason:parsed.data.reason,p_description:`${marker}${parsed.data.description||parsed.data.reason}`,p_amount:amount});
  if(result.error)throw new Error("Não foi possível editar este ajuste. Ele pode já estar contabilizado em um BM.");
  revalidatePath("/ajustes");revalidatePath("/cobrancas");
}
export async function cancelAdjustment(formData:FormData){
  const user=await getCurrentUser();if(!user||!user.roles.some(role=>role==="ADMIN"||role==="TI_BILLING"))throw new Error("Perfil sem permissão.");
  const id=z.string().uuid().safeParse(formData.get("id"));const reason=z.string().trim().min(3).max(500).safeParse(formData.get("reason"));if(!id.success||!reason.success)throw new Error("Informe o motivo da exclusão.");
  const result=await (await createClient()).rpc("transition_adjustment",{p_adjustment_id:id.data,p_target:"CANCELLED",p_reason:reason.data});if(result.error)throw new Error("Não foi possível excluir este ajuste. Ajustes já contabilizados em BM não podem ser excluídos.");
  revalidatePath("/ajustes");revalidatePath("/cobrancas");
}
