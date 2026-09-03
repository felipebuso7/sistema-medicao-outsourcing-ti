import {createClient} from "@/lib/supabase/server";
import {createAdminClient} from "@/lib/supabase/admin";

export async function GET(_:Request,context:{params:Promise<{id:string}>}){
 const{id}=await context.params;const client=await createClient();const{data:claims}=await client.auth.getClaims();
 if(!claims?.claims?.sub)return Response.json({error:"Não autenticado."},{status:401});
 const{data:document}=await client.from("billing_documents").select("storage_path,sha256,billings(billing_number)").eq("billing_id",id).eq("is_current",true).maybeSingle();
 if(!document)return Response.json({error:"PDF ainda não gerado."},{status:404});
 const admin=createAdminClient();const{data,error}=await admin.storage.from("billing-documents").download(document.storage_path);
 if(error||!data)return Response.json({error:"Arquivo indisponível."},{status:404});
 const billing=(document.billings as unknown as Array<{billing_number:string}>)[0];const filename=`${(billing?.billing_number??"boletim").replace(/[^a-zA-Z0-9_-]/g,"_")}.pdf`;
 return new Response(data.stream(),{headers:{"Content-Type":"application/pdf","Content-Disposition":`inline; filename="${filename}"`,"Cache-Control":"private, no-store","X-Content-SHA256":document.sha256}});
}
