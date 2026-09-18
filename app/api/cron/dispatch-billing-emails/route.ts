import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEmailProvider } from "@/features/email/email-provider";
import { createOrGetBillingGoogleSheet, isGoogleSheetsDeliveryReady } from "@/lib/google/sheets";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

type Schedule = { id:string; billing_id:string; scheduled_by:string; to_addresses:string[]; cc_addresses:string[]; bcc_addresses:string[]; subject:string; body_snapshot:string; document_id:string; idempotency_key:string; billing_documents:{storage_path:string}|{storage_path:string}[]|null; };
const documentPath=(value:Schedule["billing_documents"])=>Array.isArray(value)?value[0]?.storage_path:value?.storage_path;
const withGoogleSheetLink=(body:string,url:string)=>{const link=`Link da planilha: ${url}`;return body.includes(link)?body:body.replace(/\n*Atenciosamente,\nGESTÃO DE OUTSOURCING \| SERVICIA\s*$/i,`\n\n${link}\n\nAtenciosamente,\nGESTÃO DE OUTSOURCING | SERVICIA`);};

export async function GET(request:NextRequest){
  const secret=process.env.CRON_SECRET;
  if(!secret||request.headers.get("authorization")!==`Bearer ${secret}`)return Response.json({error:"unauthorized"},{status:401});
  const admin=createAdminClient();
  const due=await admin.from("billing_email_schedules").select("id,billing_id,scheduled_by,to_addresses,cc_addresses,bcc_addresses,subject,body_snapshot,document_id,idempotency_key,billing_documents(storage_path)").eq("status","PENDING").lte("scheduled_for",new Date().toISOString()).order("scheduled_for").limit(20);
  if(due.error)return Response.json({error:"could_not_load_schedules"},{status:500});
  let sent=0,failed=0,skipped=0;
  for(const schedule of (due.data??[]) as unknown as Schedule[]){
    const claim=await admin.from("billing_email_schedules").update({status:"PROCESSING",failure_reason:null}).eq("id",schedule.id).eq("status","PENDING").select("id").maybeSingle();
    if(claim.error||!claim.data){skipped++;continue;}
    try{
      const path=documentPath(schedule.billing_documents);if(!path)throw new Error("PDF do BM não encontrado no agendamento.");
      const downloaded=await admin.storage.from("billing-documents").download(path);if(downloaded.error||!downloaded.data)throw new Error("Não foi possível carregar o PDF agendado.");
      const content=new Uint8Array(await downloaded.data.arrayBuffer());
      let body=schedule.body_snapshot;
      try{
        if(await isGoogleSheetsDeliveryReady()){
          const sheet=await createOrGetBillingGoogleSheet({billingId:schedule.billing_id,actorId:schedule.scheduled_by,recipients:[...schedule.to_addresses,...(schedule.cc_addresses??[]),...(schedule.bcc_addresses??[])]});
          body=withGoogleSheetLink(body,sheet.url);
        }
      }catch(error){
        // A indisponibilidade do Google Sheets não pode impedir a entrega do PDF, mas fica registrada no log da plataforma.
        console.error("scheduled_billing_google_sheet_delivery_failed",{billingId:schedule.billing_id,scheduleId:schedule.id,error:error instanceof Error?error.message:"unknown"});
      }
      if(body!==schedule.body_snapshot){
        const update=await admin.from("billing_email_schedules").update({body_snapshot:body}).eq("id",schedule.id).eq("status","PROCESSING");
        if(update.error)throw new Error("Não foi possível registrar o link da planilha no agendamento.");
      }
      const result=await getEmailProvider().send({to:schedule.to_addresses,cc:schedule.cc_addresses??[],bcc:schedule.bcc_addresses??[],subject:schedule.subject,text:body,attachments:[{filename:`${schedule.billing_id}.pdf`,content,contentType:"application/pdf"}],idempotencyKey:schedule.idempotency_key});
      if(result.provider==="dry-run")throw new Error("O ambiente de produção está em modo de simulação.");
      const recorded=await admin.rpc("record_scheduled_billing_email_success",{p_schedule_id:schedule.id,p_provider:result.provider,p_message_id:result.messageId});if(recorded.error)throw new Error("O provedor aceitou o e-mail, mas a evidência não foi registrada.");
      sent++;
    }catch(error){
      failed++;const reason=error instanceof Error?error.message:"Falha desconhecida no envio agendado.";
      await admin.from("billing_email_schedules").update({status:"FAILED",failure_reason:reason.slice(0,500),processed_at:new Date().toISOString()}).eq("id",schedule.id);
    }
  }
  return Response.json({processed:(due.data??[]).length,sent,failed,skipped});
}
