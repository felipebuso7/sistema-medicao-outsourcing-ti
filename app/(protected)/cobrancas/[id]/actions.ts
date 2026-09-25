"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { loadBillingPdfData } from "@/features/billing/pdf/load-billing-pdf-data";
import { BILLING_PDF_TEMPLATE_VERSION, renderBillingPdf } from "@/features/billing/pdf/render-billing-pdf";
import { getEmailProvider, type EmailResult } from "@/features/email/email-provider";
import { createOrGetBillingGoogleSheet, isGoogleSheetsDeliveryReady } from "@/lib/google/sheets";
import { canReleaseToFiscal } from "@/features/billing/domain/fiscal-eligibility";

export type BillingEmailActionState = { success?: string; error?: string };

async function authorized() { const user=await getCurrentUser(); return user?.roles.some(role=>role==="ADMIN"||role==="TI_BILLING") ? user : null; }
const cancelSchema=z.object({id:z.string().uuid(),reason:z.string().trim().min(3).max(500)});
export async function cancelBilling(formData:FormData){
  const user=await authorized();if(!user)throw new Error("Perfil sem permissão para excluir o BM.");
  const parsed=cancelSchema.safeParse({id:formData.get("id"),reason:formData.get("reason")});if(!parsed.success)throw new Error("Informe um motivo de ao menos 3 caracteres.");
  const client=await createClient();const result=await client.rpc("cancel_billing",{p_billing_id:parsed.data.id,p_reason:parsed.data.reason});
  if(result.error)throw new Error("Não foi possível excluir este BM. BMs já faturados não podem ser excluídos.");
  revalidatePath(`/cobrancas/${parsed.data.id}`);revalidatePath("/cobrancas/historico");revalidatePath("/fiscal");
}
export async function markBillingReady(formData:FormData){
  const user=await authorized();if(!user)return;const id=z.string().uuid().safeParse(formData.get("id"));if(!id.success)return;const client=await createClient();
  const document=await client.from("billing_documents").select("id").eq("billing_id",id.data).eq("is_current",true).maybeSingle();if(!document.data)throw new Error("Gere e revise o PDF antes de marcar o Boletim de Medição como pronto.");
  const result=await client.rpc("transition_billing_status",{p_billing_id:id.data,p_target:"READY",p_reason:"Revisão do Boletim de Medição e do PDF concluída"});if(result.error)throw new Error("Não foi possível concluir a revisão do Boletim de Medição.");
  revalidatePath(`/cobrancas/${id.data}`);revalidatePath("/cobrancas/historico");
}

export async function generateBillingPdf(formData:FormData){const user=await authorized();if(!user)return;const id=z.string().uuid().safeParse(formData.get("id"));if(!id.success)return;const admin=createAdminClient();const billing=await admin.from("billings").select("status").eq("id",id.data).maybeSingle();if(!billing.data||!["CALCULATED","READY","CONTESTED"].includes(billing.data.status))throw new Error("O PDF não pode ser alterado após o envio ou aprovação do Boletim de Medição.");const data=await loadBillingPdfData(admin,id.data);if(!data)return;const bytes=await renderBillingPdf(data);const sha256=createHash("sha256").update(bytes).digest("hex");const path=`${data.referenceYear}/${String(data.referenceMonth).padStart(2,"0")}/${id.data}/${sha256}.pdf`;const upload=await admin.storage.from("billing-documents").upload(path,bytes,{contentType:"application/pdf",upsert:false});if(upload.error&&!upload.error.message.toLowerCase().includes("exist"))throw new Error("Não foi possível armazenar o PDF.");const registered=await admin.rpc("register_billing_document",{p_billing_id:id.data,p_storage_path:path,p_sha256:sha256,p_size_bytes:bytes.length,p_template_version:BILLING_PDF_TEMPLATE_VERSION,p_created_by:user.id});if(registered.error)throw new Error("Não foi possível registrar o PDF.");if(billing.data.status==="CALCULATED"){const client=await createClient();const released=await client.rpc("transition_billing_status",{p_billing_id:id.data,p_target:"READY",p_reason:"PDF gerado e Boletim de Medição liberado para envio"});if(released.error)throw new Error("O PDF foi gerado, mas o BM não pôde ser liberado para envio. Atualize a página e tente liberar novamente.");}revalidatePath(`/cobrancas/${id.data}`);revalidatePath("/cobrancas/historico")}

const sendSchema=z.object({id:z.string().uuid(),idempotencyKey:z.string().uuid(),to:z.string().min(3),cc:z.string(),bcc:z.string(),subject:z.string().trim().min(5).max(240),body:z.string().trim().min(20).max(10000)});
const addresses=(value:string)=>value.split(/[,;\n]/).map(item=>item.trim().toLowerCase()).filter(Boolean);
const scheduleSchema=sendSchema.extend({scheduledDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)});
function parseBrazilSchedule(value:string){return new Date(`${value}T09:00:00-03:00`);}
function withGoogleSheetLink(body:string,url:string){const link=`Link da planilha: ${url}`;return body.includes(link)?body:body.replace(/\n*Atenciosamente,\nGESTÃO DE OUTSOURCING \| SERVICIA\s*$/i,`\n\n${link}\n\nAtenciosamente,\nGESTÃO DE OUTSOURCING | SERVICIA`);}

async function scheduleBillingEmailOrThrow(formData:FormData){
  const user=await authorized();if(!user)throw new Error("Perfil sem permissão para agendar o BM.");
  const parsed=scheduleSchema.safeParse({id:formData.get("id"),idempotencyKey:formData.get("idempotencyKey"),to:formData.get("to"),cc:formData.get("cc")??"",bcc:formData.get("bcc")??"",subject:formData.get("subject"),body:formData.get("body"),scheduledDate:formData.get("scheduledDate")});
  if(!parsed.success)throw new Error("Revise a data, os destinatários, o assunto e a mensagem do agendamento.");
  const scheduledAt=parseBrazilSchedule(parsed.data.scheduledDate);if(Number.isNaN(scheduledAt.getTime())||scheduledAt.getTime()<=Date.now()+60_000)throw new Error("Escolha uma data futura. O envio automático ocorre às 09h (Brasília).");
  const to=addresses(parsed.data.to),cc=addresses(parsed.data.cc),bcc=addresses(parsed.data.bcc);const all=[...to,...cc,...bcc];if(!to.length||all.some(value=>!z.string().email().safeParse(value).success))throw new Error("Há um endereço de e-mail inválido.");
  const admin=createAdminClient();const[{data:billing},{data:document}]=await Promise.all([admin.from("billings").select("status,is_active_version").eq("id",parsed.data.id).maybeSingle(),admin.from("billing_documents").select("id").eq("billing_id",parsed.data.id).eq("is_current",true).maybeSingle()]);
  if(!billing||billing.status!=="READY"||!billing.is_active_version)throw new Error("Este BM não está pronto para agendamento.");if(!document)throw new Error("Gere o PDF antes de agendar o envio.");
  const scheduled=await admin.rpc("schedule_billing_email",{p_billing_id:parsed.data.id,p_scheduled_for:scheduledAt.toISOString(),p_to:to,p_cc:cc,p_bcc:bcc,p_subject:parsed.data.subject,p_body:parsed.data.body,p_document_id:document.id,p_idempotency_key:parsed.data.idempotencyKey,p_actor_id:user.id});
  if(scheduled.error)throw new Error("Não foi possível agendar o BM. Atualize a página e verifique se já existe um agendamento ativo.");
  revalidatePath(`/cobrancas/${parsed.data.id}`);revalidatePath("/cobrancas/historico");
}
async function sendBillingEmailOrThrow(formData:FormData){
  const user=await authorized();if(!user)throw new Error("Perfil sem permissão para enviar o BM.");
  const parsed=sendSchema.safeParse({id:formData.get("id"),idempotencyKey:formData.get("idempotencyKey"),to:formData.get("to"),cc:formData.get("cc")??"",bcc:formData.get("bcc")??"",subject:formData.get("subject"),body:formData.get("body")});if(!parsed.success)throw new Error("Revise destinatários, assunto e mensagem.");
  const to=addresses(parsed.data.to),cc=addresses(parsed.data.cc),bcc=addresses(parsed.data.bcc);const all=[...to,...cc,...bcc];if(!to.length||all.some(value=>!z.string().email().safeParse(value).success))throw new Error("Há um endereço de e-mail inválido.");
  const admin=createAdminClient();const[{data:billing},{data:document},{data:priorLog}]=await Promise.all([admin.from("billings").select("billing_number,status,is_active_version").eq("id",parsed.data.id).maybeSingle(),admin.from("billing_documents").select("id,storage_path").eq("billing_id",parsed.data.id).eq("is_current",true).maybeSingle(),admin.from("email_logs").select("id,billing_id,status").eq("idempotency_key",parsed.data.idempotencyKey).maybeSingle()]);if(priorLog){if(priorLog.billing_id!==parsed.data.id)throw new Error("Chave de envio já utilizada.");revalidatePath(`/cobrancas/${parsed.data.id}`);return;}if(!billing||billing.status!=="READY"||!billing.is_active_version)throw new Error("Este BM já foi enviado, está em correção ou não está pronto para envio.");if(!document)throw new Error("Gere o PDF antes do envio.");
  const downloaded=await admin.storage.from("billing-documents").download(document.storage_path);if(downloaded.error||!downloaded.data)throw new Error("Não foi possível carregar o PDF.");const content=new Uint8Array(await downloaded.data.arrayBuffer());
  let sheetUrl:string|undefined;
  if(await isGoogleSheetsDeliveryReady()){
    try{sheetUrl=(await createOrGetBillingGoogleSheet({billingId:parsed.data.id,actorId:user.id,recipients:[...to,...cc]})).url;}
    catch(error){console.error("Falha ao criar planilha Google do BM",{billingId:parsed.data.id,detail:error instanceof Error?error.message:"Falha desconhecida"});throw new Error("Não foi possível criar a planilha Google deste BM. O e-mail não foi enviado para evitar uma comunicação incompleta. Reconecte o Google Sheets em Administração e tente novamente.");}
  }
  const body=sheetUrl?withGoogleSheetLink(parsed.data.body,sheetUrl):parsed.data.body;
  let result: EmailResult;
  try{
    result=await getEmailProvider().send({to,cc,bcc,subject:parsed.data.subject,text:body,attachments:[{filename:`${billing.billing_number}.pdf`,content,contentType:"application/pdf"}],idempotencyKey:parsed.data.idempotencyKey});
  }catch(error){
    await admin.from("email_delivery_attempts").insert({billing_id:parsed.data.id,provider:"unconfirmed",outcome:"FAILED",error_message:(error instanceof Error?error.message:"Falha desconhecida no provedor.").slice(0,1000)});
    throw error;
  }
  await admin.from("email_delivery_attempts").insert({billing_id:parsed.data.id,provider:result.provider,outcome:"SUCCESS",provider_message_id:result.messageId});
  if(result.provider==="dry-run"){
    const simulated=await admin.from("email_logs").insert({billing_id:parsed.data.id,idempotency_key:parsed.data.idempotencyKey,to_addresses:to,cc_addresses:cc,bcc_addresses:bcc,subject:parsed.data.subject,body_snapshot:body,attachment_document_id:document.id,status:"SUCCESS",provider:result.provider,provider_message_id:result.messageId,requested_by:user.id,sent_at:new Date().toISOString()});
    if(simulated.error)throw new Error("A simulação ocorreu, mas a evidência não pôde ser registrada.");
  }else{
    const recorded=await admin.rpc("record_billing_email_success",{p_billing_id:parsed.data.id,p_idempotency_key:parsed.data.idempotencyKey,p_to:to,p_cc:cc,p_bcc:bcc,p_subject:parsed.data.subject,p_body:body,p_document_id:document.id,p_provider:result.provider,p_message_id:result.messageId,p_actor_id:user.id});if(recorded.error)throw new Error("O provedor confirmou, mas a evidência não pôde ser registrada. Não reenvie antes de verificar o log.");
  }
  revalidatePath(`/cobrancas/${parsed.data.id}`);revalidatePath("/cobrancas/historico");
}

export async function scheduleBillingEmail(formData:FormData):Promise<BillingEmailActionState>{
  try{await scheduleBillingEmailOrThrow(formData);return{success:"Envio do BM agendado com sucesso."};}
  catch(error){console.error("Falha ao agendar envio de BM",{detail:error instanceof Error?error.message:"Falha desconhecida"});return{error:error instanceof Error?error.message:"Não foi possível concluir o agendamento."};}
}

export async function sendBillingEmail(formData:FormData):Promise<BillingEmailActionState>{
  try{await sendBillingEmailOrThrow(formData);return{success:"BM enviado e registrado no histórico."};}
  catch(error){console.error("Falha ao enviar BM",{detail:error instanceof Error?error.message:"Falha desconhecida"});return{error:error instanceof Error?error.message:"Não foi possível concluir o envio."};}
}

const approveSchema=z.object({id:z.string().uuid(),confirmation:z.literal("APPROVE")});
export async function approveBillingForFiscal(formData:FormData){
  const user=await authorized();if(!user)return;
  const parsed=approveSchema.safeParse({id:formData.get("id"),confirmation:formData.get("confirmation")});if(!parsed.success)throw new Error("Confirme a liberação do BM para o Fiscal.");
  const client=await createClient();
  const[{data:billing},{data:lastSend}]=await Promise.all([
    client.from("billings").select("status,is_active_version").eq("id",parsed.data.id).maybeSingle(),
    client.from("email_logs").select("sent_at,provider").eq("billing_id",parsed.data.id).eq("status","SUCCESS").neq("provider","dry-run").not("sent_at","is",null).order("sent_at",{ascending:false}).limit(1).maybeSingle(),
  ]);
  if(!billing||billing.status!=="SENT"||!billing.is_active_version)throw new Error("Somente a versão ativa enviada pode ser liberada para o Fiscal.");
  if(!lastSend?.sent_at)throw new Error("Nenhum envio real confirmado foi encontrado. Simulações não iniciam o prazo fiscal.");
  if(!canReleaseToFiscal(lastSend.sent_at))throw new Error("Este BM ainda está no prazo de 3 dias para contestação. A liberação fiscal estará disponível após o prazo informado na tela.");
  const result=await createAdminClient().rpc("approve_billing_for_fiscal",{p_billing_id:parsed.data.id,p_actor_id:user.id});
  if(result.error)throw new Error("Não foi possível liberar o BM para o Fiscal. Confirme se o prazo de contestação terminou.");
  revalidatePath(`/cobrancas/${parsed.data.id}`);revalidatePath("/cobrancas/historico");revalidatePath("/fiscal");
}
