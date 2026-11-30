"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { competenceFromIsoDate, formatCompetence } from "@/features/adjustments/domain/schedule-adjustment";
import { resolveCompanyBillingCycle } from "@/features/billing/domain/company-billing-cycle";
import { decimalToCents, roundHalfUpRatio } from "@/features/billing/domain/billing-engine";
import { selectPeriodPricing } from "@/services/billing/select-period-pricing";
import { parseBrlInput } from "@/features/pricing/domain/pricing";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";

export type AdjustmentState = { success?: string; error?: string };
const schema = z.object({
  adjustmentDate: z.string(), billingCompetence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Selecione uma competência válida."), assetId: z.string().uuid("Selecione um serial válido."), targetBillingUnitId: z.string().uuid("Selecione a empresa e a obra/departamento que receberão o ajuste."), type: z.enum(["DEBIT", "CREDIT", "REPLACEMENT", "EARLY_RETURN"]),
  reason: z.string().trim().min(2).max(160), description: z.string().trim().max(2_000), amount: z.string(), effectiveDate: z.string().nullable().optional(),
}).superRefine((value, context) => {
  try { competenceFromIsoDate(value.adjustmentDate); } catch (error) { context.addIssue({ code: z.ZodIssueCode.custom, path: ["adjustmentDate"], message: error instanceof Error ? error.message : "Data inválida." }); }
  try { if (value.billingCompetence < competenceFromIsoDate(value.adjustmentDate)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["billingCompetence"], message: "Selecione a competência do mês atual ou de um mês futuro." }); } catch { /* date issue is reported above */ }
  if (value.type !== "EARLY_RETURN") try { parseBrlInput(value.amount); } catch (error) { context.addIssue({ code: z.ZodIssueCode.custom, path: ["amount"], message: error instanceof Error ? error.message : "Valor inválido." }); }
  if (value.type === "EARLY_RETURN") {
    if (!value.effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(value.effectiveDate)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["effectiveDate"], message: "Informe a data de devolução." });
    else try { competenceFromIsoDate(value.effectiveDate); } catch (error) { context.addIssue({ code: z.ZodIssueCode.custom, path: ["effectiveDate"], message: error instanceof Error ? error.message : "Data de devolução inválida." }); }
  }
  if (value.type !== "EARLY_RETURN" && value.effectiveDate) context.addIssue({ code: z.ZodIssueCode.custom, path: ["effectiveDate"], message: "A data de devolução só se aplica a devolução antecipada." });
});

export async function createAdjustment(_: AdjustmentState, formData: FormData): Promise<AdjustmentState> {
  const user = await getCurrentUser();
  if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) return { error: "Perfil sem permissão." };
  const parsed = schema.safeParse({ adjustmentDate: formData.get("adjustmentDate"), billingCompetence: formData.get("billingCompetence"), assetId: formData.get("assetId"), targetBillingUnitId: formData.get("targetBillingUnitId"), type: formData.get("type"), reason: formData.get("reason"), description: formData.get("description") ?? "", amount: formData.get("amount"), effectiveDate: formData.get("effectiveDate") || null });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const data = parsed.data;
  const supabase = await createClient();
  const { data: asset, error: assetError } = await supabase.from("assets").select("id,enabled,serial,asset_type_id,delivered_at").eq("id", data.assetId).maybeSingle();
  if (assetError || !asset || !asset.enabled) return { error: "Ativo não encontrado ou desativado." };
  if (!asset.serial) return { error: "O ativo precisa ter serial para receber um ajuste." };
  const targetResult = await supabase.from("billing_units").select("id,company_id").eq("id", data.targetBillingUnitId).maybeSingle();
  const target = targetResult.data;
  if (targetResult.error || !target) return { error: "A empresa e obra/departamento de destino não foram localizadas." };

  // The operator chooses the financial competence. For companies with an
  // individual cycle, the selected month resolves to that company's window.
  const cycleResult = await supabase.from("company_billing_cycles").select("cycle_start_day,scheduled_send_day,scheduled_send_month_offset,contestation_hours,effective_from,enabled").eq("company_id", target.company_id).maybeSingle();
  if (cycleResult.error) return { error: "Não foi possível verificar o ciclo de faturamento da empresa." };
  const cycle = cycleResult.data?.enabled ? cycleResult.data : null;
  const companyWindow = cycle ? resolveCompanyBillingCycle(`${data.billingCompetence}-01`, { cycleStartDay: cycle.cycle_start_day, scheduledSendDay: cycle.scheduled_send_day, scheduledSendMonthOffset: cycle.scheduled_send_month_offset as 0 | 1, contestationHours: cycle.contestation_hours }) : null;
  if (cycle?.effective_from && companyWindow && companyWindow.startDate < cycle.effective_from) return { error: "O ciclo individual desta empresa ainda não está vigente para a data do ajuste." };
  const competence = companyWindow ? `${companyWindow.endDate.slice(0, 7)}` : data.billingCompetence;
  const [year, month] = competence.split("-").map(Number);
  let periodQuery = supabase.from("billing_periods").select("id,status,start_date,end_date");
  periodQuery = companyWindow ? periodQuery.eq("company_id", target.company_id).eq("start_date", companyWindow.startDate).eq("end_date", companyWindow.endDate) : periodQuery.is("company_id", null).eq("reference_year", year).eq("reference_month", month);
  const existingPeriod = await periodQuery.maybeSingle();
  if (existingPeriod.error) return { error: "Não foi possível verificar o período do ajuste." };
  let targetPeriod: { id: string; status: string; start_date: string; end_date: string } | null = existingPeriod.data;
  if (targetPeriod) {
    const existingBilling = await supabase.from("billings").select("id").eq("billing_period_id", targetPeriod.id).eq("company_id", target.company_id).eq("billing_unit_id", target.id).eq("is_active_version", true).neq("status", "CANCELLED").limit(1).maybeSingle();
    if (existingBilling.error) return { error: "Não foi possível verificar se já existe BM para a competência." };
    if (existingBilling.data || targetPeriod.status === "CLOSED") return { error: `O BM de ${companyWindow ? `${companyWindow.startDate.split("-").reverse().join("/")} a ${companyWindow.endDate.split("-").reverse().join("/")}` : formatCompetence(competence)} já foi iniciado ou encerrado para esta obra. Pause/corrija o BM para incluir o ajuste neste período; o sistema não o transferirá automaticamente.` };
    if (targetPeriod.status === "CANCELLED") {
      const reopened = await supabase.from("billing_periods").update({ status: "OPEN" }).eq("id", targetPeriod.id);
      if (reopened.error) return { error: `Não foi possível reabrir o período ${companyWindow ? "da empresa" : formatCompetence(competence)} para o ajuste.` };
      targetPeriod = { ...targetPeriod, status: "OPEN" };
    }
  } else {
    const created = await supabase.from("billing_periods").insert(companyWindow ? { company_id: target.company_id, reference_year: year, reference_month: month, start_date: companyWindow.startDate, end_date: companyWindow.endDate } : { reference_year: year, reference_month: month, start_date: `${competence}-01`, end_date: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) }).select("id,status,start_date,end_date").single();
    if (created.error) return { error: "Não foi possível abrir a competência do ajuste." };
    targetPeriod = created.data;
  }

  let amount = data.type === "EARLY_RETURN" ? null : parseBrlInput(data.amount);
  if (data.type === "EARLY_RETURN") {
    const returnDate = data.effectiveDate!;
    if (returnDate < targetPeriod.start_date || returnDate > targetPeriod.end_date) return { error: "A data de devolução precisa estar dentro do período de faturamento em que será calculada." };
    if (!asset.delivered_at || asset.delivered_at > returnDate) return { error: "A devolução não pode ocorrer antes da data de entrega do ativo." };
    const pricingResult = await supabase.from("pricing_rules").select("id,asset_type_id,billing_enabled,monthly_price,effective_from,effective_to").eq("asset_type_id", asset.asset_type_id).lte("effective_from", targetPeriod.end_date).or(`effective_to.is.null,effective_to.gte.${targetPeriod.start_date}`);
    if (pricingResult.error) return { error: "Não foi possível localizar o valor vigente do ativo para calcular a devolução." };
    const pricing = selectPeriodPricing((pricingResult.data ?? []).map((row) => ({ id: row.id, assetTypeId: row.asset_type_id, billingEnabled: row.billing_enabled, monthlyPriceCents: row.monthly_price ? decimalToCents(row.monthly_price) : 0, effectiveFrom: row.effective_from, effectiveTo: row.effective_to })), targetPeriod.start_date, targetPeriod.end_date).get(asset.asset_type_id);
    if (!pricing?.billingEnabled || pricing.pricingIssue || !pricing.monthlyPriceCents) return { error: "O ativo não possui uma política comercial válida para calcular a devolução antecipada." };
    const totalDays = Math.round((Date.parse(`${targetPeriod.end_date}T00:00:00Z`) - Date.parse(`${targetPeriod.start_date}T00:00:00Z`)) / 86_400_000) + 1;
    const usageStart = asset.delivered_at > targetPeriod.start_date ? asset.delivered_at : targetPeriod.start_date;
    const usedDays = Math.max(0, Math.round((Date.parse(`${returnDate}T00:00:00Z`) - Date.parse(`${usageStart}T00:00:00Z`)) / 86_400_000) + 1);
    amount = (roundHalfUpRatio(pricing.monthlyPriceCents, usedDays, totalDays) / 100).toFixed(2);
    if (Number(amount) <= 0) return { error: "Não há dias utilizados para gerar cobrança proporcional." };
  }
  if (data.type === "REPLACEMENT" || data.type === "EARLY_RETURN") {
    const duplicate = await supabase.from("billing_adjustments").select("id").eq("asset_id", asset.id).eq("billing_period_id", targetPeriod.id).eq("type", data.type).neq("status", "CANCELLED").limit(1).maybeSingle();
    if (duplicate.error) return { error: "Não foi possível verificar ajustes substitutivos existentes." };
    if (duplicate.data) return { error: data.type === "REPLACEMENT" ? "Este ativo já possui uma reposição lançada nesta competência." : "Este ativo já possui uma devolução antecipada nesta competência." };
  }
  const effectiveDateForRecord = data.type === "EARLY_RETURN" ? data.effectiveDate! : data.adjustmentDate;
  const datePtBr = effectiveDateForRecord.split("-").reverse().join("/");
  const description = `[DATA_AJUSTE:${effectiveDateForRecord}] ${data.description || data.reason}`;
  const inserted = await supabase.from("billing_adjustments").insert({
    billing_period_id: targetPeriod.id, company_id: target.company_id, billing_unit_id: target.id, asset_id: asset.id,
    scope: "ASSET", type: data.type, reason: data.reason, description, amount, quantity: 1, effective_date: data.type === "EARLY_RETURN" ? data.effectiveDate : null,
    created_by: user.id, status: "DRAFT",
  }).select("id").single();
  if (inserted.error || !inserted.data) {
    if (inserted.error?.code === "23505" && (data.type === "REPLACEMENT" || data.type === "EARLY_RETURN")) return { error: data.type === "REPLACEMENT" ? "Este ativo já possui uma reposição lançada nesta competência." : "Este ativo já possui uma devolução antecipada nesta competência." };
    return { error: "Não foi possível salvar o ajuste." };
  }
  const approved = await supabase.rpc("transition_adjustment", { p_adjustment_id: inserted.data.id, p_target: "APPROVED", p_reason: null });
  if (approved.error) return { error: "O ajuste foi salvo como rascunho, mas não pôde ser programado. Use “Aprovar legado” na lista." };
  revalidatePath("/ajustes"); revalidatePath("/cobrancas");
  const periodLabel = companyWindow ? `${companyWindow.startDate.split("-").reverse().join("/")} a ${companyWindow.endDate.split("-").reverse().join("/")}` : formatCompetence(competence);
  return { success: data.type === "EARLY_RETURN" ? `Devolução de ${datePtBr} calculada com pró-rata de ${Number(amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} e programada para o BM de ${periodLabel}. As competências posteriores deixarão de cobrar este ativo.` : `Ajuste de ${datePtBr} salvo e programado para o BM de ${periodLabel}.` };
}

export async function approveAdjustment(formData: FormData) {
  const user = await getCurrentUser(); if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) return;
  const id = z.string().uuid().safeParse(formData.get("id")); if (!id.success) return;
  const supabase = await createClient(); await supabase.rpc("transition_adjustment", { p_adjustment_id: id.data, p_target: "APPROVED", p_reason: null }); revalidatePath("/ajustes");
}

const manageSchema=z.object({id:z.string().uuid(),targetBillingUnitId:z.string().uuid("Selecione o destino financeiro."),type:z.enum(["DEBIT","CREDIT","REPLACEMENT"]),reason:z.string().trim().min(2).max(160),description:z.string().trim().max(2_000),amount:z.string()});
export async function updateAdjustment(formData:FormData):Promise<AdjustmentState>{
  const user=await getCurrentUser();if(!user||!user.roles.some(role=>role==="ADMIN"||role==="TI_BILLING"))return{error:"Perfil sem permissão."};
  const parsed=manageSchema.safeParse({id:formData.get("id"),targetBillingUnitId:formData.get("targetBillingUnitId"),type:formData.get("type"),reason:formData.get("reason"),description:formData.get("description")??"",amount:formData.get("amount")});if(!parsed.success)return{error:parsed.error.issues[0]?.message??"Dados inválidos."};
  let amount:string;try{amount=parseBrlInput(parsed.data.amount);}catch{return{error:"Informe um valor válido."};}
  const supabase=await createClient();const [current,targetResult]=await Promise.all([supabase.from("billing_adjustments").select("description,billing_period_id").eq("id",parsed.data.id).maybeSingle(),supabase.from("billing_units").select("id,company_id").eq("id",parsed.data.targetBillingUnitId).maybeSingle()]);if(current.error||!current.data)return{error:"Ajuste não encontrado."};const target=targetResult.data;if(targetResult.error||!target)return{error:"O destino financeiro não foi localizado."};
  const markerMatch=current.data.description.match(/^\[DATA_AJUSTE:(\d{4}-\d{2}-\d{2})\]\s*/);const marker=markerMatch?.[0]??"";let periodId=current.data.billing_period_id;
  if(markerMatch){const cycleResult=await supabase.from("company_billing_cycles").select("cycle_start_day,scheduled_send_day,scheduled_send_month_offset,contestation_hours,effective_from,enabled").eq("company_id",target.company_id).maybeSingle();if(cycleResult.error)return{error:"Não foi possível verificar o ciclo da empresa."};const cycle=cycleResult.data?.enabled?cycleResult.data:null;if(cycle){const window=resolveCompanyBillingCycle(markerMatch[1],{cycleStartDay:cycle.cycle_start_day,scheduledSendDay:cycle.scheduled_send_day,scheduledSendMonthOffset:cycle.scheduled_send_month_offset as 0|1,contestationHours:cycle.contestation_hours});if(cycle.effective_from&&window.startDate<cycle.effective_from)return{error:"O ciclo individual ainda não está vigente para este ajuste."};const existing=await supabase.from("billing_periods").select("id,status").eq("company_id",target.company_id).eq("start_date",window.startDate).eq("end_date",window.endDate).maybeSingle();if(existing.error)return{error:"Não foi possível localizar o período da empresa."};if(existing.data?.status==="CLOSED"||existing.data?.status==="SENT")return{error:"O período de destino já está fechado ou em envio."};if(existing.data)periodId=existing.data.id;else{const [year,month]=window.endDate.slice(0,7).split("-").map(Number);const created=await supabase.from("billing_periods").insert({company_id:target.company_id,reference_year:year,reference_month:month,start_date:window.startDate,end_date:window.endDate}).select("id").single();if(created.error||!created.data)return{error:"Não foi possível abrir o período da empresa para este ajuste."};periodId=created.data.id;}}}
  const result=await supabase.rpc("update_pending_adjustment_destination_v2",{p_adjustment_id:parsed.data.id,p_billing_period_id:periodId,p_type:parsed.data.type,p_reason:parsed.data.reason,p_description:`${marker}${parsed.data.description||parsed.data.reason}`,p_amount:amount,p_company_id:target.company_id,p_billing_unit_id:target.id,p_effective_date:null});
  if(result.error)return{error:"Não foi possível editar este ajuste. Ele pode já estar contabilizado em um BM."};
  revalidatePath("/ajustes");revalidatePath("/cobrancas");
  return{success:"Ajuste atualizado."};
}
export async function cancelAdjustment(formData:FormData):Promise<AdjustmentState>{
  const user=await getCurrentUser();if(!user||!user.roles.some(role=>role==="ADMIN"||role==="TI_BILLING"))return{error:"Perfil sem permissão."};
  const id=z.string().uuid().safeParse(formData.get("id"));const reason=z.string().trim().min(3).max(500).safeParse(formData.get("reason"));if(!id.success||!reason.success)return{error:"Informe o motivo da exclusão."};
  const result=await (await createClient()).rpc("transition_adjustment",{p_adjustment_id:id.data,p_target:"CANCELLED",p_reason:reason.data});if(result.error)return{error:"Não foi possível excluir este ajuste. Ajustes já contabilizados em BM não podem ser excluídos."};
  revalidatePath("/ajustes");revalidatePath("/cobrancas");
  return{success:"Ajuste excluído."};
}
