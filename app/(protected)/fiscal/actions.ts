"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getEmailProvider, type EmailResult } from "@/features/email/email-provider";
import { renderFiscalXlsx } from "@/features/fiscal/render-fiscal-xlsx";
import { renderFiscalPdf } from "@/features/fiscal/render-fiscal-pdf";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { createOrGetFiscalGoogleSheet } from "@/lib/google/fiscal-sheets";
import { googleSheetDeliveryMessage } from "@/lib/google/sheets";
import { buildFiscalPreviewSnapshot, fiscalPreviewHash, type FiscalPreviewAdjustment, type FiscalPreviewAsset, type FiscalPreviewBilling } from "@/features/fiscal/fiscal-preview";

const createSchema = z.object({ periodId: z.string().uuid(), idempotencyKey: z.string().uuid() });
const batchSchema = z.object({ batchId: z.string().uuid() });
const closeSchema = z.object({ batchId: z.string().uuid(), idempotencyKey: z.string().uuid(), confirmation: z.literal("CLOSE") });
const cancelBatchSchema = z.object({ batchId: z.string().uuid(), reason: z.string().trim().min(10).max(2000) });
const sendSchema = z.object({ batchId: z.string().uuid(), idempotencyKey: z.string().uuid(), to: z.string().min(3), cc: z.string(), subject: z.string().trim().min(5).max(240), body: z.string().trim().min(20).max(10_000) });
const addresses = (value: string) => value.split(/[,;\n]/).map((item) => item.trim().toLowerCase()).filter(Boolean);
export type FiscalEmailState = { error?: string; success?: string };

async function authorized() {
  const user = await getCurrentUser();
  return user?.roles.some((role) => role === "ADMIN" || role === "FISCAL") ? user : null;
}

export async function createFiscalBatch(formData: FormData) {
  const user = await authorized(); if (!user) return;
  const parsed = createSchema.safeParse({ periodId: formData.get("periodId"), idempotencyKey: formData.get("idempotencyKey") }); if (!parsed.success) return;
  const admin = createAdminClient();
  const [{ data, error }, { data: activeBillings, error: activeError }] = await Promise.all([
    admin.from("billings").select("id,billing_number,company_id,billing_unit_id,base_amount,debits_amount,credits_amount,discount_amount,final_amount,calculation_hash,companies(name),billing_units(name),billing_items(count)").eq("billing_period_id", parsed.data.periodId).eq("is_active_version", true).eq("status", "APPROVED").order("billing_number"),
    admin.from("billings").select("id,status").eq("billing_period_id", parsed.data.periodId).eq("is_active_version", true).neq("status", "CANCELLED"),
  ]);
  if (error || !data?.length) throw new Error("Não há boletins de medição aprovados para consolidar.");
  if (activeError || !activeBillings?.length || activeBillings.some((billing) => billing.status !== "APPROVED")) throw new Error("O lote fiscal só pode ser criado quando todos os BMs ativos da competência estiverem liberados para o Fiscal.");
  const previewBillings=(data??[]).map(row=>({id:row.id,billingNumber:row.billing_number,status:"APPROVED",company:(Array.isArray(row.companies)?row.companies[0]:row.companies)?.name??"Empresa",billingUnit:(Array.isArray(row.billing_units)?row.billing_units[0]:row.billing_units)?.name??"Departamento",assetCount:row.billing_items?.[0]?.count??0,finalAmount:Number(row.final_amount),calculationHash:row.calculation_hash})) as FiscalPreviewBilling[];
  const [{data:assetRows,error:assetsError},{data:adjustmentRows,error:adjustmentsError}]=await Promise.all([
    admin.from("billing_items").select("billing_id,hostname_snapshot,serial_snapshot,employee_snapshot,patrimony_snapshot,model_snapshot,final_amount").in("billing_id",previewBillings.map(item=>item.id)),
    admin.from("billing_applied_adjustments").select("billing_id,type_snapshot,reason_snapshot,total_snapshot").in("billing_id",previewBillings.map(item=>item.id)).is("billing_item_id",null).is("released_at",null),
  ]);
  if(assetsError||adjustmentsError)throw new Error("Não foi possível validar os ativos e ajustes da prévia fiscal.");
  const previewAssets=(assetRows??[]).map(item=>({billingId:item.billing_id,hostname:item.hostname_snapshot,serial:item.serial_snapshot,employee:item.employee_snapshot,patrimony:item.patrimony_snapshot,model:item.model_snapshot,finalAmount:Number(item.final_amount)})) as FiscalPreviewAsset[];
  const previewAdjustments=(adjustmentRows??[]).map(item=>({billingId:item.billing_id,type:item.type_snapshot,reason:item.reason_snapshot,totalAmount:Number(item.total_snapshot)})) as FiscalPreviewAdjustment[];
  const preview=buildFiscalPreviewSnapshot(previewBillings,previewAssets,previewAdjustments);
  if(!preview.reconciled)throw new Error("O total detalhado de ativos e ajustes não confere com os BMs. Revise os ajustes antes de criar o lote fiscal.");
  const snapshotHash=fiscalPreviewHash(preview);
  const result = await admin.rpc("create_fiscal_batch", { p_period_id: parsed.data.periodId, p_actor_id: user.id, p_idempotency_key: parsed.data.idempotencyKey, p_snapshot_hash: snapshotHash });
  if (result.error) throw new Error("Não foi possível criar o lote fiscal.");
  revalidatePath("/fiscal");
}

export async function generateFiscalDocument(formData: FormData) {
  const user = await authorized(); if (!user) return;
  const parsed = batchSchema.safeParse({ batchId: formData.get("batchId") }); if (!parsed.success) return;
  const admin = createAdminClient();
  const [{ data: batch }, { data: items }] = await Promise.all([
    admin.from("fiscal_batches").select("id,batch_number,status,billing_period_id,snapshot_hash,final_amount,billing_count,asset_count").eq("id", parsed.data.batchId).maybeSingle(),
    admin.from("fiscal_batch_items").select("billing_number_snapshot,company_snapshot,billing_unit_snapshot,asset_count_snapshot,base_amount_snapshot,debits_amount_snapshot,credits_amount_snapshot,discount_amount_snapshot,final_amount_snapshot,calculation_hash_snapshot").eq("fiscal_batch_id", parsed.data.batchId).order("company_snapshot").order("billing_unit_snapshot"),
  ]);
  if (!batch || !["DRAFT", "READY"].includes(batch.status) || !items?.length) throw new Error("O lote fiscal não está disponível para geração.");
  const { data: period } = await admin.from("billing_periods").select("reference_year,reference_month").eq("id", batch.billing_period_id).maybeSingle();
  if (!period) throw new Error("A competência do lote não foi localizada.");
  const bytes = await renderFiscalXlsx({
    batchNumber: batch.batch_number, referenceYear: period.reference_year, referenceMonth: period.reference_month, snapshotHash: batch.snapshot_hash,
    items: items.map((item) => ({
      billingNumber: item.billing_number_snapshot, company: item.company_snapshot, billingUnit: item.billing_unit_snapshot, assetCount: item.asset_count_snapshot,
      baseAmount: Number(item.base_amount_snapshot), debitsAmount: Number(item.debits_amount_snapshot), creditsAmount: Number(item.credits_amount_snapshot),
      discountAmount: Number(item.discount_amount_snapshot), finalAmount: Number(item.final_amount_snapshot), calculationHash: item.calculation_hash_snapshot,
    })),
  });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const path = `${period.reference_year}/${String(period.reference_month).padStart(2, "0")}/${batch.id}/${sha256}.xlsx`;
  const upload = await admin.storage.from("fiscal-documents").upload(path, bytes, { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", upsert: false });
  if (upload.error && !upload.error.message.toLowerCase().includes("exist")) throw new Error("Não foi possível armazenar o XLSX fiscal.");
  const registered = await admin.rpc("register_fiscal_document", { p_batch_id: batch.id, p_document_type: "XLSX", p_storage_path: path, p_sha256: sha256, p_size_bytes: bytes.length, p_actor_id: user.id });
  if (registered.error) throw new Error("Não foi possível registrar o boletim de faturamento.");
  const pdfBytes = await renderFiscalPdf({ batchNumber: batch.batch_number, referenceYear: period.reference_year, referenceMonth: period.reference_month, snapshotHash: batch.snapshot_hash, finalAmount: Number(batch.final_amount), billingCount: batch.billing_count, assetCount: batch.asset_count, items: items.map(item => ({ company: item.company_snapshot, billingUnit: item.billing_unit_snapshot, assetCount: item.asset_count_snapshot, finalAmount: Number(item.final_amount_snapshot) })) });
  const pdfSha256 = createHash("sha256").update(pdfBytes).digest("hex");
  const pdfPath = `${period.reference_year}/${String(period.reference_month).padStart(2, "0")}/${batch.id}/${pdfSha256}.pdf`;
  const pdfUpload = await admin.storage.from("fiscal-documents").upload(pdfPath, pdfBytes, { contentType: "application/pdf", upsert: false });
  if (pdfUpload.error && !pdfUpload.error.message.toLowerCase().includes("exist")) throw new Error("O XLSX foi gerado, mas não foi possível armazenar o PDF consolidado.");
  const pdfRegistered = await admin.rpc("register_fiscal_document", { p_batch_id: batch.id, p_document_type: "PDF", p_storage_path: pdfPath, p_sha256: pdfSha256, p_size_bytes: pdfBytes.length, p_actor_id: user.id });
  if (pdfRegistered.error) throw new Error("O XLSX foi gerado, mas o PDF consolidado não pôde ser registrado.");
  revalidatePath("/fiscal");
}

async function sendFiscalEmailOrThrow(formData: FormData) {
  const user = await authorized(); if (!user) throw new Error("Perfil sem permissão para enviar o faturamento ao Fiscal.");
  const parsed = sendSchema.safeParse({ batchId: formData.get("batchId"), idempotencyKey: formData.get("idempotencyKey"), to: formData.get("to"), cc: formData.get("cc") ?? "", subject: formData.get("subject"), body: formData.get("body") });
  if (!parsed.success) throw new Error("Revise destinatários, assunto e mensagem do envio fiscal.");
  const to = addresses(parsed.data.to), cc = addresses(parsed.data.cc), all = [...to, ...cc];
  if (!to.length || all.some((value) => !z.string().email().safeParse(value).success)) throw new Error("Há um endereço de e-mail inválido.");
  const admin = createAdminClient();
  const [{ data: batch }, { data: document }, { data: pdfDocument }, { data: priorLog }] = await Promise.all([
    admin.from("fiscal_batches").select("batch_number,status").eq("id", parsed.data.batchId).maybeSingle(),
    admin.from("fiscal_documents").select("id,storage_path").eq("fiscal_batch_id", parsed.data.batchId).eq("document_type", "XLSX").eq("is_current", true).maybeSingle(),
    admin.from("fiscal_documents").select("storage_path").eq("fiscal_batch_id", parsed.data.batchId).eq("document_type", "PDF").eq("is_current", true).maybeSingle(),
    admin.from("fiscal_email_logs").select("id,fiscal_batch_id").eq("idempotency_key", parsed.data.idempotencyKey).maybeSingle(),
  ]);
  if (priorLog) { if (priorLog.fiscal_batch_id !== parsed.data.batchId) throw new Error("Chave de envio já utilizada."); revalidatePath("/fiscal"); return; }
  if (!batch || batch.status !== "READY") throw new Error("O lote fiscal precisa estar pronto para envio.");
  if (!document || !pdfDocument) throw new Error("Gere o XLSX e o PDF consolidado antes do envio.");
  const downloadedPdf = await admin.storage.from("fiscal-documents").download(pdfDocument.storage_path);
  if (downloadedPdf.error || !downloadedPdf.data) throw new Error("Não foi possível carregar o PDF fiscal.");
  let sheetUrl: string;
  try {
    sheetUrl = (await createOrGetFiscalGoogleSheet({ batchId: parsed.data.batchId, actorId: user.id, recipients: [...to, ...cc] })).url;
  } catch (error) {
    console.error("fiscal_google_sheet_delivery_failed", { batchId: parsed.data.batchId, error: error instanceof Error ? error.message : "unknown" });
    throw new Error(googleSheetDeliveryMessage(error));
  }
  const body=`${parsed.data.body.trimEnd()}\n\nPlanilha consolidada do faturamento (somente leitura): ${sheetUrl}`;
  let result: EmailResult;
  try {
    result = await getEmailProvider().send({
      to, cc, bcc: [], subject: parsed.data.subject, text: body,
      attachments: [{ filename: `${batch.batch_number}.pdf`, content: new Uint8Array(await downloadedPdf.data.arrayBuffer()), contentType: "application/pdf" }],
      idempotencyKey: parsed.data.idempotencyKey,
    });
  } catch (error) {
    await admin.from("email_delivery_attempts").insert({ fiscal_batch_id: parsed.data.batchId, provider: "unconfirmed", outcome: "FAILED", error_message: (error instanceof Error ? error.message : "Falha desconhecida no provedor.").slice(0, 1000) });
    throw error;
  }
  await admin.from("email_delivery_attempts").insert({ fiscal_batch_id: parsed.data.batchId, provider: result.provider, outcome: "SUCCESS", provider_message_id: result.messageId });
  if (result.provider === "dry-run") {
    const simulated = await admin.from("fiscal_email_logs").insert({ fiscal_batch_id: parsed.data.batchId, idempotency_key: parsed.data.idempotencyKey, to_addresses: to, cc_addresses: cc, subject: parsed.data.subject, body_snapshot: body, xlsx_document_id: document.id, status: "SUCCESS", provider: result.provider, provider_message_id: result.messageId, requested_by: user.id, sent_at: result.acceptedAt });
    if (simulated.error) throw new Error("A simulação ocorreu, mas a evidência não pôde ser registrada.");
  } else {
    const recorded = await admin.rpc("record_fiscal_email_success", { p_batch_id: parsed.data.batchId, p_idempotency_key: parsed.data.idempotencyKey, p_to: to, p_cc: cc, p_subject: parsed.data.subject, p_body: body, p_xlsx_document_id: document.id, p_provider: result.provider, p_message_id: result.messageId, p_actor_id: user.id });
    if (recorded.error) throw new Error("O provedor confirmou o envio, mas a evidência não pôde ser registrada. Verifique o log antes de reenviar.");
  }
  revalidatePath("/fiscal");
}

export async function sendFiscalEmail(_: FiscalEmailState, formData: FormData): Promise<FiscalEmailState> {
  try {
    await sendFiscalEmailOrThrow(formData);
    return { success: "Faturamento enviado ao Fiscal e registrado no histórico." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Não foi possível enviar o faturamento ao Fiscal." };
  }
}

export async function closeFiscalPeriod(formData: FormData) {
  const user = await authorized(); if (!user) return;
  const parsed = closeSchema.safeParse({ batchId: formData.get("batchId"), idempotencyKey: formData.get("idempotencyKey"), confirmation: formData.get("confirmation") });
  if (!parsed.success) throw new Error("Confirme conscientemente o encerramento da competência.");
  const result = await createAdminClient().rpc("close_fiscal_period", { p_batch_id: parsed.data.batchId, p_actor_id: user.id, p_idempotency_key: parsed.data.idempotencyKey });
  if (result.error) throw new Error("A competência não pôde ser encerrada. Confirme se o lote fiscal foi enviado e se todos os BMs ativos estão aprovados e incluídos no lote.");
  revalidatePath("/fiscal"); revalidatePath("/cobrancas/historico");
}

export async function cancelFiscalBatch(formData: FormData) {
  const user = await authorized(); if (!user) return;
  const parsed = cancelBatchSchema.safeParse({ batchId: formData.get("batchId"), reason: formData.get("reason") });
  if (!parsed.success) throw new Error("Informe um motivo com pelo menos 10 caracteres para cancelar o lote fiscal.");
  const result = await createAdminClient().rpc("cancel_fiscal_batch", { p_batch_id: parsed.data.batchId, p_actor_id: user.id, p_reason: parsed.data.reason });
  if (result.error) throw new Error(result.error.message.includes("enviado") ? "O lote já foi enviado ao Fiscal e não pode ser cancelado." : "O lote fiscal não pôde ser cancelado.");
  revalidatePath("/fiscal"); revalidatePath("/cobrancas/historico");
}
