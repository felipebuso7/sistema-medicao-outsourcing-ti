"use server";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { loadBillingPreview } from "@/services/billing/load-billing-preview";
import { buildGroupPayload } from "@/services/billing/build-group-payload";
import { prepareRevisionAdjustments } from "@/services/billing/prepare-revision";
import { decimalToCents } from "@/features/billing/domain/billing-engine";
import type { PreviewAdjustment } from "@/services/billing/build-preview";

export type RevisionState={error?:string;success?:string;billingId?:string};
function stable(value:unknown):string { if(Array.isArray(value))return`[${value.map(stable).join(",")}]`;if(value&&typeof value==="object")return`{${Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;return JSON.stringify(value); }

export async function reviseBilling(_:RevisionState,data:FormData):Promise<RevisionState>{
 const user=await getCurrentUser();if(!user?.roles.some(r=>r==="ADMIN"||r==="TI_BILLING"))return{error:"Perfil sem permissão para recalcular o BM."};
 const parsed=z.object({id:z.string().uuid(),idempotencyKey:z.string().uuid(),reason:z.string().trim().min(10).max(2000),confirmed:z.literal("yes")}).safeParse({id:data.get("id"),idempotencyKey:data.get("idempotencyKey"),reason:data.get("reason"),confirmed:data.get("confirmed")});
 if(!parsed.success)return{error:"Confirme a revisão e informe um motivo de 10 a 2.000 caracteres."};
 try{
  const client=await createClient();
  const source=await client.from("billings").select("id,status,is_active_version,company_id,billing_unit_id,billing_periods(reference_year,reference_month,status)").eq("id",parsed.data.id).maybeSingle();
  if(source.error||!source.data)return{error:"BM não encontrado."};
  if(source.data.status!=="CONTESTED"||!source.data.is_active_version)return{error:"Somente o BM ativo em contestação pode ser recalculado."};
  const period=Array.isArray(source.data.billing_periods)?source.data.billing_periods[0]:source.data.billing_periods;
  if(!period||!["OPEN","CALCULATED","UNDER_REVIEW"].includes(period.status))return{error:"A competência não permite revisão."};
  const billing=source.data;const competence=`${period.reference_year}-${String(period.reference_month).padStart(2,"0")}`;
  const applied=await client.from("billing_applied_adjustments").select("adjustment_id,billing_item_id,type_snapshot,reason_snapshot,description_snapshot,amount_snapshot,quantity_snapshot,total_snapshot").eq("billing_id",parsed.data.id).is("released_at",null);if(applied.error)throw applied.error;
  const itemIds=(applied.data??[]).map(a=>a.billing_item_id).filter(Boolean) as string[];
  const oldItems=itemIds.length?await client.from("billing_items").select("id,asset_id").in("id",itemIds):{data:[],error:null};if(oldItems.error)throw oldItems.error;
  const adjustmentIds=(applied.data??[]).map(a=>a.adjustment_id);
  const definitions=adjustmentIds.length?await client.from("billing_adjustments").select("id,scope,asset_id,company_id,billing_unit_id").in("id",adjustmentIds):{data:[],error:null};if(definitions.error)throw definitions.error;
  const assetByItem=new Map((oldItems.data??[]).map(i=>[i.id,i.asset_id]));const definitionById=new Map((definitions.data??[]).map(a=>[a.id,a]));
  const retained=(applied.data??[]).map(a=>{const definition=definitionById.get(a.adjustment_id);if(!definition)throw new Error("Ajuste anterior sem definição");return{id:a.adjustment_id,type:a.type_snapshot,reason:a.reason_snapshot,description:a.description_snapshot,amountCents:decimalToCents(a.amount_snapshot),quantity:a.quantity_snapshot,scope:definition.scope,assetId:a.billing_item_id?assetByItem.get(a.billing_item_id)??definition.asset_id:definition.asset_id,companyId:definition.company_id??billing.company_id,billingUnitId:definition.billing_unit_id??billing.billing_unit_id} as PreviewAdjustment;});
  const loaded=await loadBillingPreview(client,competence,retained);if(!loaded)return{error:"Competência não encontrada."};
  const group=loaded.preview.groups.find(g=>g.companyId===billing.company_id&&g.billingUnitId===billing.billing_unit_id);
  if(!group)return{error:"A prévia corrigida não contém este departamento. Confira inventário, cobrança e vigências."};
  const blockers=loaded.preview.issues.filter(i=>i.blocking&&(!i.assetId||group.items.some(x=>x.asset.id===i.assetId)));if(blockers.length)return{error:`Revisão bloqueada por ${blockers.length} pendência(s) no departamento.`};
  const safeAdjustments=prepareRevisionAdjustments({source:{id:billing.id,status:billing.status,isActiveVersion:billing.is_active_version,periodStatus:period.status,companyId:billing.company_id,billingUnitId:billing.billing_unit_id},reason:parsed.data.reason,assetIds:group.items.map(i=>i.asset.id),previouslyApplied:retained,approved:loaded.adjustments});
  const payload=buildGroupPayload({group,rules:loaded.rules,adjustments:safeAdjustments,contacts:loaded.contacts});
  if(!payload.recipients.some(r=>r.type==="TO"))return{error:"O departamento não possui destinatário principal ativo."};
  const calculationHash=createHash("sha256").update(stable({source:parsed.data.id,...payload})).digest("hex");
  const result=await createAdminClient().rpc("revise_billing_transaction",{p_billing_id:parsed.data.id,p_created_by:user.id,p_idempotency_key:parsed.data.idempotencyKey,p_reason:parsed.data.reason,p_calculation_hash:calculationHash,p_items:payload.items,p_recipients:payload.recipients,p_group_adjustments:payload.groupAdjustments});
  if(result.error){if(result.error.code==="42883"||result.error.code==="PGRST202")return{error:"A revisão depende da migração 016 no banco."};throw result.error;}
  const created=Array.isArray(result.data)?result.data[0]:result.data;if(!created?.billing_id)throw new Error("Revisão sem confirmação");
  revalidatePath(`/cobrancas/${parsed.data.id}`);revalidatePath(`/cobrancas/${created.billing_id}`);revalidatePath("/cobrancas/historico");
  return{success:`Versão corrigida ${created.billing_number} criada. Revise e gere o novo PDF; nenhum e-mail foi enviado.`,billingId:created.billing_id};
 }catch{return{error:"Não foi possível concluir a revisão. O BM original foi preservado; confira os dados e tente novamente."};}
}
