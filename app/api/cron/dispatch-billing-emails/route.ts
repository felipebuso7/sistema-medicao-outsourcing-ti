import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEmailProvider } from "@/features/email/email-provider";
import { createOrGetBillingGoogleSheet, isGoogleSheetsDeliveryReady } from "@/lib/google/sheets";
import { nextScheduledEmailAttempt } from "@/features/billing/domain/email-retry";

// Google Sheets, storage and SMTP are external calls. Allow the same execution
// window already used by the inventory job so a normal monthly batch is not
// interrupted halfway through by a short serverless timeout.
export const maxDuration = 300;
export const dynamic = "force-dynamic";

type Schedule = { id:string; billing_id:string; scheduled_by:string; to_addresses:string[]; cc_addresses:string[]; bcc_addresses:string[]; subject:string; body_snapshot:string; document_id:string; idempotency_key:string; attempt_count:number; billing_documents:{storage_path:string}|{storage_path:string}[]|null; };
const documentPath=(value:Schedule["billing_documents"])=>Array.isArray(value)?value[0]?.storage_path:value?.storage_path;
const withGoogleSheetLink=(body:string,url:string)=>{const link=`Link da planilha (acesso restrito): ${url}`;return body.includes(link)?body:body.replace(/\n*(?:Atenciosamente,\s*\n)?(?:gestão de outsourcing\s*\|\s*servicia)\s*$/i,"").trimEnd()+`\n\n${link}`;};

export async function GET(request:NextRequest){
  const secret=process.env.CRON_SECRET;
  if(!secret||request.headers.get("authorization")!==`Bearer ${secret}`)return Response.json({error:"unauthorized"},{status:401});
  const admin=createAdminClient();
  const now=new Date();
  // A timeout must not leave a job blocked forever. The provider remains protected by its idempotency key.
  await admin.from("billing_email_schedules").update({status:"PENDING",processing_started_at:null,next_attempt_at:now.toISOString(),failure_reason:"Processamento anterior recuperado após tempo limite."}).eq("status","PROCESSING").lt("processing_started_at",new Date(now.getTime()-15*60_000).toISOString());
  const due=await admin.from("billing_email_schedules").select("id,billing_id,scheduled_by,to_addresses,cc_addresses,bcc_addresses,subject,body_snapshot,document_id,idempotency_key,attempt_count,billing_documents(storage_path)").eq("status","PENDING").lte("next_attempt_at",now.toISOString()).order("next_attempt_at").limit(50);
  if(due.error)return Response.json({error:"could_not_load_schedules"},{status:500});
  // Leave a safety margin for the platform timeout. Remaining schedules stay
  // PENDING and will be picked up by the next cron run instead of being
  // interrupted during a Google/SMTP call.
  const deadline=Date.now()+250_000;
  let sent=0,failed=0,skipped=0,deferred=0;
  for(const schedule of (due.data??[]) as unknown as Schedule[]){
    if(Date.now()>=deadline){deferred++;continue;}
    const claim=await admin.from("billing_email_schedules").update({status:"PROCESSING",failure_reason:null,processing_started_at:new Date().toISOString()}).eq("id",schedule.id).eq("status","PENDING").select("id").maybeSingle();
    if(claim.error||!claim.data){skipped++;continue;}
    try{
      const path=documentPath(schedule.billing_documents);if(!path)throw new Error("PDF do BM não encontrado no agendamento.");
      const downloaded=await admin.storage.from("billing-documents").download(path);if(downloaded.error||!downloaded.data)throw new Error("Não foi possível carregar o PDF agendado.");
      const content=new Uint8Array(await downloaded.data.arrayBuffer());
      let body=schedule.body_snapshot;
      if(await isGoogleSheetsDeliveryReady()){
        const sheet=await createOrGetBillingGoogleSheet({billingId:schedule.billing_id,actorId:schedule.scheduled_by});
        body=withGoogleSheetLink(body,sheet.url);
      }
      if(body!==schedule.body_snapshot){
        const update=await admin.from("billing_email_schedules").update({body_snapshot:body}).eq("id",schedule.id).eq("status","PROCESSING");
        if(update.error)throw new Error("Não foi possível registrar o link da planilha no agendamento.");
      }
      const result=await getEmailProvider().send({to:schedule.to_addresses,cc:schedule.cc_addresses??[],bcc:schedule.bcc_addresses??[],subject:schedule.subject,text:body,attachments:[{filename:`${schedule.billing_id}.pdf`,content,contentType:"application/pdf"}],idempotencyKey:schedule.idempotency_key});
      if(result.provider==="dry-run")throw new Error("O ambiente de produção está em modo de simulação.");
      const recorded=await admin.rpc("record_scheduled_billing_email_success",{p_schedule_id:schedule.id,p_provider:result.provider,p_message_id:result.messageId});if(recorded.error)throw new Error("O provedor aceitou o e-mail, mas a evidência não foi registrada.");
      await admin.from("email_delivery_attempts").insert({billing_id:schedule.billing_id,schedule_id:schedule.id,provider:result.provider,outcome:"SUCCESS",provider_message_id:result.messageId});
      sent++;
    }catch(error){
      failed++;const reason=error instanceof Error?error.message:"Falha desconhecida no envio agendado.";const deliveryUnconfirmed=reason.includes("provedor aceitou o e-mail");const retry=nextScheduledEmailAttempt(schedule.attempt_count);
      await admin.from("email_delivery_attempts").insert({billing_id:schedule.billing_id,schedule_id:schedule.id,provider:"unconfirmed",outcome:"FAILED",error_message:reason.slice(0,1000)});
      const update=deliveryUnconfirmed?{status:"DELIVERY_UNCONFIRMED" as never,attempt_count:schedule.attempt_count,failure_reason:reason.slice(0,500),processed_at:new Date().toISOString(),processing_started_at:null}:{status:retry.terminal?"FAILED":"PENDING",attempt_count:retry.attemptCount,failure_reason:reason.slice(0,500),...(retry.terminal?{processed_at:new Date().toISOString(),processing_started_at:null}:{next_attempt_at:retry.nextAttemptAt!.toISOString(),processing_started_at:null})};
      await admin.from("billing_email_schedules").update(update).eq("id",schedule.id);
    }
  }
  return Response.json({processed:(due.data??[]).length,sent,failed,skipped,deferred});
}
