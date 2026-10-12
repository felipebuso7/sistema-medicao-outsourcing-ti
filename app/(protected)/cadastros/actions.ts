"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { billingContactSchema, billingUnitSchema, companySchema, mappingRuleSchema, normalizeMappingSource } from "@/validations/commercial";
import { syncMilldeskStructure } from "@/services/commercial/sync-milldesk-structure";
import { parseContractRecipients } from "@/features/contracts/domain/contract-recipients";

export type RegistryActionState = { success?: string; error?: string };
const checked = (formData: FormData, field: string) => formData.get(field) === "on";

async function authorizedClient() {
  const user = await getCurrentUser();
  if (!user || !user.roles.some((role) => role === "ADMIN" || role === "TI_BILLING")) return null;
  return { user, supabase: await createClient() };
}

export async function createCompany(_: RegistryActionState, formData: FormData): Promise<RegistryActionState> {
  const context = await authorizedClient();
  if (!context) return { error: "Seu perfil não permite alterar cadastros." };
  const input = companySchema.safeParse({ name: formData.get("name"), legalName: formData.get("legalName"), document: formData.get("document"), code: formData.get("code"), billingEnabled: checked(formData, "billingEnabled"), notes: formData.get("notes") });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Dados inválidos." };
  const { error } = await context.supabase.from("companies").insert({ name: input.data.name, legal_name: input.data.legalName, document: input.data.document, code: input.data.code, billing_enabled: input.data.billingEnabled, notes: input.data.notes });
  if (error) return { error: error.code === "23505" ? "Código ou documento já cadastrado." : "Não foi possível cadastrar a empresa." };
  revalidatePath("/cadastros");
  return { success: "Empresa cadastrada com sucesso." };
}

export async function createBillingUnit(_: RegistryActionState, formData: FormData): Promise<RegistryActionState> {
  const context = await authorizedClient();
  if (!context) return { error: "Seu perfil não permite alterar cadastros." };
  const input = billingUnitSchema.safeParse({ companyId: formData.get("companyId"), name: formData.get("name"), code: formData.get("code"), type: formData.get("type"), costCenter: formData.get("costCenter"), billingEnabled: checked(formData, "billingEnabled"), notes: formData.get("notes") });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Dados inválidos." };
  const { error } = await context.supabase.from("billing_units").insert({ company_id: input.data.companyId, name: input.data.name, code: input.data.code, type: input.data.type, cost_center: input.data.costCenter, billing_enabled: input.data.billingEnabled, notes: input.data.notes });
  if (error) return { error: error.code === "23505" ? "Já existe uma unidade com esse código na empresa." : "Não foi possível cadastrar a unidade." };
  revalidatePath("/cadastros");
  return { success: "Obra ou departamento cadastrado." };
}

export async function createBillingContact(_: RegistryActionState, formData: FormData): Promise<RegistryActionState> {
  const context = await authorizedClient();
  if (!context) return { error: "Seu perfil não permite alterar cadastros." };
  const input = billingContactSchema.safeParse({ billingUnitId: formData.get("billingUnitId"), name: formData.get("name"), email: formData.get("email"), type: formData.get("type"), sendMeasurement: checked(formData, "sendMeasurement"), sendInvoice: checked(formData, "sendInvoice") });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Dados inválidos." };
  const { error } = await context.supabase.from("billing_contacts").insert({ billing_unit_id: input.data.billingUnitId, name: input.data.name, email: input.data.email, type: input.data.type, send_measurement: input.data.sendMeasurement, send_invoice: input.data.sendInvoice });
  if (error) return { error: error.code === "23505" ? "Esse destinatário já está cadastrado para a unidade." : "Não foi possível cadastrar o responsável." };
  revalidatePath("/cadastros");
  return { success: "Responsável cadastrado." };
}

export async function updateBillingContact(_: RegistryActionState, formData: FormData): Promise<RegistryActionState> {
  const context = await authorizedClient();
  if (!context) return { error: "Seu perfil não permite alterar destinatários." };
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Destinatário inválido." };
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const type = z.enum(["TO", "CC", "BCC"]).safeParse(formData.get("type"));
  if (name.length < 2 || !z.string().email().safeParse(email).success || !type.success) return { error: "Revise nome, e-mail e tipo do destinatário." };
  const { error } = await context.supabase.from("billing_contacts").update({ name, email, type: type.data, active: checked(formData, "active"), send_measurement: checked(formData, "sendMeasurement"), send_invoice: checked(formData, "sendInvoice") }).eq("id", id.data);
  if (error) return { error: error.code === "23505" ? "Esse e-mail já está cadastrado nesta unidade." : "Não foi possível atualizar o destinatário." };
  revalidatePath("/cadastros");
  return { success: "Destinatário atualizado." };
}

export async function syncCommercialStructure(): Promise<RegistryActionState> {
  const context = await authorizedClient();
  if (!context) return { error: "Seu perfil não permite atualizar a estrutura comercial." };
  try {
    const result = await syncMilldeskStructure();
    revalidatePath("/cadastros"); revalidatePath("/inventario"); revalidatePath("/cobrancas");
    return { success: `${result.companiesCreated} empresa(s) e ${result.unitsCreated} departamento(s) criados; ${result.unitsDeactivated} departamento(s) removidos do Milldesk foram desativados; ${result.unitsReactivated} reativado(s); ${result.assetsLinked} vínculo(s) aplicados.` };
  } catch {
    return { error: "A importação foi preservada, mas a reconciliação de empresa/departamento falhou. Nenhum boletim de medição foi habilitado automaticamente." };
  }
}

export async function setCompanyBilling(formData: FormData) {
  const context = await authorizedClient(); if (!context) return;
  const id = z.string().uuid().safeParse(formData.get("id")); if (!id.success) return;
  await context.supabase.from("companies").update({ billing_enabled: formData.get("enabled") === "true" }).eq("id", id.data);
  revalidatePath("/cadastros"); revalidatePath("/cobrancas");
}

export async function saveCompanyBillingCycle(_: RegistryActionState, formData: FormData): Promise<RegistryActionState> {
  const context = await authorizedClient();
  if (!context) return { error: "Seu perfil não permite configurar o faturamento por empresa." };
  const companyId = z.string().uuid().safeParse(formData.get("companyId"));
  const cycleStartDay = z.coerce.number().int().min(1).max(28).safeParse(formData.get("cycleStartDay"));
  const scheduledSendDay = z.coerce.number().int().min(1).max(31).safeParse(formData.get("scheduledSendDay"));
  const scheduledSendMonthOffset = z.coerce.number().int().min(0).max(1).safeParse(formData.get("scheduledSendMonthOffset"));
  const contestationHours = z.coerce.number().int().min(0).max(720).safeParse(formData.get("contestationHours"));
  const effectiveFromRaw = String(formData.get("effectiveFrom") ?? "").trim();
  const effectiveFrom = effectiveFromRaw ? z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(effectiveFromRaw) : null;
  if (!companyId.success || !cycleStartDay.success || !scheduledSendDay.success || !scheduledSendMonthOffset.success || !contestationHours.success || (effectiveFromRaw && !effectiveFrom?.success)) return { error: "Revise os dados da política de faturamento." };
  const enabled = checked(formData, "enabled");
  if (enabled && !effectiveFromRaw) return { error: "Informe a vigência antes de habilitar o novo ciclo por empresa." };
  if (enabled) {
    const { data: openPeriod, error } = await context.supabase.from("billing_periods").select("id").in("status", ["OPEN", "CALCULATED", "UNDER_REVIEW", "SENT"]).limit(1).maybeSingle();
    if (error) return { error: "Não foi possível verificar o fechamento atual antes de habilitar a empresa." };
    if (openPeriod) return { error: "Existe um fechamento global em andamento. Salve como planejamento e habilite este novo ciclo somente após concluir o Fiscal atual." };
  }
  const { error } = await context.supabase.from("company_billing_cycles").upsert({ company_id: companyId.data, cycle_start_day: cycleStartDay.data, scheduled_send_day: scheduledSendDay.data, scheduled_send_month_offset: scheduledSendMonthOffset.data, contestation_hours: contestationHours.data, effective_from: effectiveFromRaw || null, enabled, created_by: context.user.id, updated_by: context.user.id }, { onConflict: "company_id" });
  if (error) return { error: "Não foi possível salvar a política de faturamento da empresa." };
  revalidatePath("/cadastros"); revalidatePath("/cobrancas"); revalidatePath("/cobrancas/gerar");
  return { success: enabled ? "Novo ciclo por empresa habilitado para os próximos fechamentos." : "Política salva em planejamento; o fluxo atual permanece inalterado." };
}

export async function saveCompanyContract(_: RegistryActionState, formData: FormData): Promise<RegistryActionState> {
  const context = await authorizedClient();
  if (!context) return { error: "Seu perfil não permite configurar contratos." };
  const companyId = z.string().uuid().safeParse(formData.get("companyId"));
  const contractIdRaw = String(formData.get("contractId") ?? "").trim();
  const contractId = contractIdRaw ? z.string().uuid().safeParse(contractIdRaw) : null;
  const reference = String(formData.get("reference") ?? "").trim();
  const startedAt = String(formData.get("startedAt") ?? "").trim();
  const endsAt = String(formData.get("endsAt") ?? "").trim();
  const contractedMonths = z.coerce.number().int().min(1).max(240).safeParse(formData.get("contractedMonths"));
  const adjustmentIndex = z.enum(["IGPM", "IPCA", "FIXED", "NONE", "OTHER"]).safeParse(formData.get("adjustmentIndex"));
  const adjustmentFrequencyMonths = z.coerce.number().int().min(1).max(60).safeParse(formData.get("adjustmentFrequencyMonths"));
  const adjustmentBaseDateRaw = String(formData.get("adjustmentBaseDate") ?? "").trim();
  const renewalNoticeMonths = z.coerce.number().int().min(1).max(12).safeParse(formData.get("renewalNoticeMonths"));
  const terminationRule = z.enum(["PENDING_DEFINITION", "MANUAL", "NO_PENALTY"]).safeParse(formData.get("terminationRule"));
  const notificationRecipientsRaw = String(formData.get("notificationRecipients") ?? "");
  const notesRaw = String(formData.get("notes") ?? "").trim();
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!companyId.success || (contractId && !contractId.success) || reference.length < 2 || reference.length > 120 || !validDate(startedAt) || !validDate(endsAt) || endsAt <= startedAt || !contractedMonths.success || !adjustmentIndex.success || !adjustmentFrequencyMonths.success || !renewalNoticeMonths.success || !terminationRule.success || notesRaw.length > 4000) return { error: "Revise a referência, vigência e parâmetros do contrato." };
  if (adjustmentIndex.data !== "NONE" && !validDate(adjustmentBaseDateRaw)) return { error: "Informe a data-base quando houver reajuste contratual." };
  let notificationRecipients: string[];
  try { notificationRecipients = parseContractRecipients(notificationRecipientsRaw); } catch (error) { return { error: error instanceof Error ? error.message : "Revise os destinatários de alertas." }; }
  const values = { company_id: companyId.data, reference, started_at: startedAt, ends_at: endsAt, contracted_months: contractedMonths.data, status: "DRAFT" as const, adjustment_index: adjustmentIndex.data, adjustment_frequency_months: adjustmentFrequencyMonths.data, adjustment_base_date: adjustmentIndex.data === "NONE" ? null : adjustmentBaseDateRaw, renewal_notice_months: renewalNoticeMonths.data, notification_recipients: notificationRecipients, termination_rule: terminationRule.data, notes: notesRaw || null, updated_by: context.user.id };
  const result = contractId ? await context.supabase.from("company_contracts").update(values).eq("id", contractId.data) : await context.supabase.from("company_contracts").insert({ ...values, created_by: context.user.id });
  if (result.error) return { error: "Não foi possível salvar o contrato em planejamento. Confirme se a estrutura de contratos já foi aplicada no banco." };
  revalidatePath("/cadastros");
  return { success: "Contrato salvo em planejamento. Nenhum alerta, reajuste ou cálculo foi ativado." };
}

export async function setUnitBilling(formData: FormData) {
  const context = await authorizedClient(); if (!context) return;
  const id = z.string().uuid().safeParse(formData.get("id")); if (!id.success) return;
  await context.supabase.from("billing_units").update({ billing_enabled: formData.get("enabled") === "true" }).eq("id", id.data);
  revalidatePath("/cadastros"); revalidatePath("/cobrancas");
}

export async function saveDepartmentSettings(_: RegistryActionState, formData: FormData): Promise<RegistryActionState> {
  const context = await authorizedClient(); if (!context) return { error: "Seu perfil não permite editar departamentos." };
  const unitId = z.string().uuid().safeParse(formData.get("unitId")); if (!unitId.success) return { error: "Departamento inválido." };
  const enabled = formData.get("billingEnabled") === "yes";
  const name = String(formData.get("contactName") ?? "").trim(); const email = String(formData.get("contactEmail") ?? "").trim().toLowerCase();
  const type = z.enum(["TO", "CC", "BCC"]).safeParse(formData.get("contactType"));
  if (enabled && (name.length < 2 || !z.string().email().safeParse(email).success || !type.success)) return { error: "Para cobrar, informe o nome e um e-mail válido do responsável." };
  const unit = await context.supabase.from("billing_units").select("id,company_id").eq("id", unitId.data).maybeSingle();
  if (!unit.data) return { error: "Departamento não encontrado." };
  const updated = await context.supabase.from("billing_units").update({ billing_enabled: enabled }).eq("id", unitId.data);
  if (updated.error) return { error: "Não foi possível atualizar o departamento." };
  if (enabled) await context.supabase.from("companies").update({ billing_enabled: true }).eq("id", unit.data.company_id);
  const contactIdRaw = String(formData.get("contactId") ?? ""); const contactId = z.string().uuid().safeParse(contactIdRaw);
  if (email && name.length >= 2 && type.success) {
    const values = { billing_unit_id: unitId.data, name, email, type: type.data, active: true, send_measurement: true };
    const contactResult = contactId.success ? await context.supabase.from("billing_contacts").update(values).eq("id", contactId.data) : await context.supabase.from("billing_contacts").insert(values);
    if (contactResult.error) return { error: contactResult.error.code === "23505" ? "Este e-mail já está cadastrado no departamento." : "A configuração do boletim foi atualizada, mas o responsável não pôde ser salvo." };
  }
  revalidatePath("/cadastros"); revalidatePath("/cobrancas");
  return { success: enabled ? "Departamento habilitado e responsável salvo." : "Departamento definido como não faturável." };
}

export async function createMappingRule(_: RegistryActionState, formData: FormData): Promise<RegistryActionState> {
  const context = await authorizedClient();
  if (!context) return { error: "Seu perfil não permite mapear o inventário." };
  const billingUnitValue = String(formData.get("billingUnitId") ?? "").trim();
  const input = mappingRuleSchema.safeParse({ field: formData.get("field"), sourceValue: formData.get("sourceValue"), companyId: formData.get("companyId"), billingUnitId: billingUnitValue || null });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Dados inválidos." };
  const sourceColumn = input.data.field === "COMPANY" ? "source_company_name" : "source_department_name";
  const targetColumn = input.data.field === "COMPANY" ? "company_id" : "billing_unit_id";
  const { data: sourceAsset } = await context.supabase.from("assets").select("id").eq(sourceColumn, input.data.sourceValue).is(targetColumn, null).limit(1).maybeSingle();
  if (!sourceAsset) return { error: "O texto selecionado não possui ativos pendentes para esse tipo de mapeamento." };
  if (input.data.billingUnitId) {
    const { data: validUnit } = await context.supabase.from("billing_units").select("id").eq("id", input.data.billingUnitId).eq("company_id", input.data.companyId).maybeSingle();
    if (!validUnit) return { error: "A unidade selecionada não pertence à empresa informada." };
  }
  const { data: rule, error } = await context.supabase.from("inventory_mapping_rules").insert({ field: input.data.field, source_value: input.data.sourceValue, source_value_normalized: normalizeMappingSource(input.data.sourceValue), company_id: input.data.companyId, billing_unit_id: input.data.billingUnitId, created_by: context.user.id }).select("id").single();
  if (error) return { error: error.code === "23505" ? "Esse texto de origem já possui um mapeamento." : "Não foi possível criar o mapeamento." };
  const { data: affected, error: applyError } = await context.supabase.rpc("apply_inventory_mapping_rule", { p_rule_id: rule.id });
  if (applyError) return { error: "A regra foi salva, mas não pôde ser aplicada aos ativos. Consulte os logs." };
  revalidatePath("/cadastros");
  revalidatePath("/inventario");
  return { success: `Mapeamento aplicado a ${affected ?? 0} ativo(s).` };
}
