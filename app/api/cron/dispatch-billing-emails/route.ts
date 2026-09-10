import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEmailProvider } from "@/features/email/email-provider";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

type Schedule = { id:string; billing_id:string; to_addresses:string[]; cc_addresses:string[]; bcc_addresses:string[]; subject:string; body_snapshot:string; document_id:string; idempotency_key:string; billing_documents:{storage_path:string}|{storage_path:string}[]|null; };
const documentPath=(value:Schedule["billing_documents"])=>Array.isArray(value)?value[0]?.storage_path:value?.storage_path;

export async function GET(request:NextRequest){
  const secret=process.env.CRON_SECRET;
  if(!secret||request.headers.get("authorization")!==`Bearer ${secret}`)return Response.json({error:"unauthorized"},{status:401});
  const admin=createAdminClient();
  const due=await admin.from("billing_email_schedules").select("id,billing_id,to_addresses,cc_addresses,bcc_addresses,subject,body_snapshot,document_id,idempotency_key,billing_documents(storage_path)").eq("status","PENDING").lte("scheduled_for",new Date().toISOString()).order("scheduled_for").limit(20);
  if(due.error)return Response.json({error:"could_not_load_schedules"},{status:500});
  let sent=0,failed=0,skipped=0;
  for(const schedule of (due.data??[]) as unknown as Schedule[]){
    const claim=await admin.from("billing_email_schedules").update({status:"PROCESSING",failure_reason:null}).eq("id",schedule.id).eq("status","PENDING").select("id").maybeSingle();
    if(claim.error||!claim.data){skipped++;continue;}
    try{
      const path=documentPath(schedule.billing_documents);if(!path)throw new Error("PDF do BM não encontrado no agendamento.");
      const downloaded=await admin.storage.from("billing-documents").download(path);if(downloaded.error||!downloaded.data)throw new Error("Não foi possível carregar o PDF agendado.");
      const content=new Uint8Array(await downloaded.data.arrayBuffer());
      const result=await getEmailProvider().send({to:schedule.to_addresses,cc:schedule.cc_addresses??[],bcc:schedule.bcc_addresses??[],subject:schedule.subject,text:schedule.body_snapshot,attachments:[{filename:`${schedule.billing_id}.pdf`,content,contentType:"application/pdf"}],idempotencyKey:schedule.idempotency_key});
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
