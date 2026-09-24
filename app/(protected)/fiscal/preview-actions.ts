"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { buildFiscalPreviewSnapshot, fiscalPreviewHash, type FiscalPreviewBilling } from "@/features/fiscal/fiscal-preview";
export type FiscalPreviewState={error?:string;success?:string};
export async function generateFiscalPreview(_:FiscalPreviewState,data:FormData):Promise<FiscalPreviewState>{
 const user=await getCurrentUser();if(!user?.roles.some(role=>role==="ADMIN"||role==="FISCAL"))return{error:"Perfil sem permissão para gerar a prévia fiscal."};const parsed=z.string().uuid().safeParse(data.get("periodId"));if(!parsed.success)return{error:"Competência fiscal inválida."};
 const admin=createAdminClient();const result=await admin.from("billings").select("id,billing_number,status,final_amount,calculation_hash,companies(name),billing_units(name),billing_items(count)").eq("billing_period_id",parsed.data).eq("is_active_version",true).neq("status","CANCELLED").order("billing_number");if(result.error)return{error:"Não foi possível carregar os BMs da competência."};
 const billings=(result.data??[]).map(row=>({id:row.id,billingNumber:row.billing_number,status:row.status,company:(Array.isArray(row.companies)?row.companies[0]:row.companies)?.name??"Empresa",billingUnit:(Array.isArray(row.billing_units)?row.billing_units[0]:row.billing_units)?.name??"Departamento",assetCount:row.billing_items?.[0]?.count??0,finalAmount:Number(row.final_amount),calculationHash:row.calculation_hash})) as FiscalPreviewBilling[];
 if(!billings.length)return{error:"Não há BMs ativos para esta competência."};const snapshot=buildFiscalPreviewSnapshot(billings);const saved=await admin.rpc("create_fiscal_preview",{p_period_id:parsed.data,p_actor_id:user.id,p_idempotency_key:randomUUID(),p_snapshot_hash:fiscalPreviewHash(snapshot),p_snapshot:snapshot,p_billing_count:snapshot.billingCount,p_asset_count:snapshot.assetCount,p_final_amount:snapshot.finalAmount});if(saved.error)return{error:"Não foi possível registrar a prévia fiscal."};revalidatePath("/fiscal");return{success:"Prévia fiscal consolidada e registrada. Ela deverá ser atualizada caso algum BM seja recalculado ou mude de status."};
}
