"use server";
import {createHash} from "node:crypto";import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {z} from "zod";
import {createAdminClient} from "@/lib/supabase/admin";import {createClient} from "@/lib/supabase/server";import {getCurrentUser} from "@/services/auth/get-current-user";import {loadBillingPreview} from "@/services/billing/load-billing-preview";
import {resolveCompanyBillingCycle} from "@/features/billing/domain/company-billing-cycle";
export type GenerateState={success?:string;error?:string};
function derivedUuid(seed:string){const h=createHash("sha256").update(seed).digest("hex").slice(0,32).split("");h[12]="4";h[16]=((parseInt(h[16],16)&3)|8).toString(16);return`${h.slice(0,8).join("")}-${h.slice(8,12).join("")}-${h.slice(12,16).join("")}-${h.slice(16,20).join("")}-${h.slice(20).join("")}`}
function stable(value:unknown):string{if(Array.isArray(value))return`[${value.map(stable).join(",")}]`;if(value&&typeof value==="object")return`{${Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;return JSON.stringify(value)}
function uniqueRecipients(contacts:Array<{id:string;billing_unit_id:string;type:string;name:string;email:string}>,billingUnitId:string){
 const byAddress=new Map<string,{sourceContactId:string;type:string;name:string;email:string}>();
 for(const contact of contacts){if(contact.billing_unit_id!==billingUnitId)continue;const email=String(contact.email??"").trim().toLowerCase();const type=String(contact.type??"TO").trim().toUpperCase();if(!email||!['TO','CC','BCC'].includes(type))continue;const key=`${type}:${email}`;if(!byAddress.has(key))byAddress.set(key,{sourceContactId:contact.id,type,name:String(contact.name??"").trim()||email,email})}
 return [...byAddress.values()];
}
function generationErrorMessage(error:unknown){
 if(error&&typeof error==="object"&&"message" in error&&typeof error.message==="string")return error.message.slice(0,280);
 if(error instanceof Error)return error.message.slice(0,280);
 return "Falha inesperada ao gravar os dados.";
}
export async function prepareBillingPeriod(formData:FormData){
 const user=await getCurrentUser();if(!user||!user.roles.some(r=>r==="ADMIN"||r==="TI_BILLING"))return;
 const competence=String(formData.get("competence")??"");if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence))return;
 const[y,m]=competence.split("-").map(Number);const start=`${competence}-01`;const end=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);const client=await createClient();const admin=createAdminClient();
 const existing=await admin.from("billing_periods").select("id,status").is("company_id",null).eq("reference_year",y).eq("reference_month",m).maybeSingle();
 if(existing.error)redirect(`/cobrancas/gerar?error=${encodeURIComponent("Não foi possível consultar a competência.")}`);
 if(existing.data?.status==="CLOSED")redirect(`/cobrancas/gerar?error=${encodeURIComponent("Esta competência já foi encerrada pelo Fiscal e não pode ser reaberta.")}`);
 if(existing.data?.status==="SENT")redirect(`/cobrancas/gerar?error=${encodeURIComponent("Esta competência possui envios em andamento. Continue pela central de fechamento.")}`);
 if(existing.data?.status==="CANCELLED"){
  const protectedBillings=await admin.from("billings").select("id",{count:"exact",head:true}).eq("billing_period_id",existing.data.id).in("status",["APPROVED","INVOICED"]);
  if(protectedBillings.error||protectedBillings.count)redirect(`/cobrancas/gerar?error=${encodeURIComponent("Esta competência possui faturamento fiscal e não pode ser reaberta.")}`);
  const reopened=await admin.from("billing_periods").update({status:"OPEN"}).eq("id",existing.data.id).eq("status","CANCELLED");
  if(reopened.error)redirect(`/cobrancas/gerar?error=${encodeURIComponent("Não foi possível reabrir o fechamento cancelado.")}`);
  await admin.from("audit_logs").insert({user_id:user.id,action:"BILLING_PERIOD_REOPENED",entity_type:"billing_periods",entity_id:existing.data.id,metadata:{reference_year:y,reference_month:m,reason:"Novo fechamento iniciado após cancelamento"}});
 }else if(!existing.data){
  const{error}=await client.from("billing_periods").insert({reference_year:y,reference_month:m,start_date:start,end_date:end});if(error)redirect(`/cobrancas/gerar?error=${encodeURIComponent("Não foi possível iniciar esta competência.")}`);
 }
 redirect(`/cobrancas?competencia=${competence}`);
}

/** Creates an isolated period for one enabled customer policy. Legacy monthly
 * periods are intentionally never read or modified by this action. */
export async function prepareCompanyBillingPeriod(formData: FormData) {
 const user=await getCurrentUser();if(!user||!user.roles.some(r=>r==="ADMIN"||r==="TI_BILLING"))return;
 const companyId=z.string().uuid().safeParse(formData.get("companyId")); const referenceDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(formData.get("referenceDate"));
 if(!companyId.success||!referenceDate.success)redirect("/cobrancas/gerar?error=Revise+a+empresa+e+a+data+de+refer%C3%AAncia.");
 const admin=createAdminClient();
 const [companyResult,cycleResult]=await Promise.all([
  admin.from("companies").select("id,name,active,billing_enabled").eq("id",companyId.data).maybeSingle(),
  admin.from("company_billing_cycles").select("cycle_start_day,scheduled_send_day,scheduled_send_month_offset,contestation_hours,effective_from,enabled").eq("company_id",companyId.data).maybeSingle(),
 ]);
 const company=companyResult.data,cycle=cycleResult.data;
 if(companyResult.error||!company?.active||!company.billing_enabled)redirect("/cobrancas/gerar?error=Empresa+inativa+ou+n%C3%A3o+habilitada+para+cobran%C3%A7a.");
 if(cycleResult.error||!cycle?.enabled)redirect("/cobrancas/gerar?error=Esta+empresa+ainda+n%C3%A3o+possui+um+ciclo+individual+habilitado.");
 const window=resolveCompanyBillingCycle(referenceDate.data,{cycleStartDay:cycle.cycle_start_day,scheduledSendDay:cycle.scheduled_send_day,scheduledSendMonthOffset:cycle.scheduled_send_month_offset as 0|1,contestationHours:cycle.contestation_hours});
 if(cycle.effective_from&&window.startDate<cycle.effective_from)redirect("/cobrancas/gerar?error=O+ciclo+individual+ainda+n%C3%A3o+est%C3%A1+vigente+para+esta+data.");
 const [referenceYear,referenceMonth]=window.endDate.split("-").map(Number);
 const existing=await admin.from("billing_periods").select("id,status").eq("company_id",companyId.data).eq("start_date",window.startDate).eq("end_date",window.endDate).maybeSingle();
 if(existing.error)redirect("/cobrancas/gerar?error=N%C3%A3o+foi+poss%C3%ADvel+consultar+o+per%C3%ADodo+da+empresa.");
 let periodId=existing.data?.id;
 if(existing.data?.status==="CLOSED")redirect("/cobrancas/gerar?error=Este+per%C3%ADodo+da+empresa+j%C3%A1+foi+encerrado+no+Fiscal.");
 if(existing.data?.status==="SENT")redirect("/cobrancas/gerar?error=Este+per%C3%ADodo+possui+envios+em+andamento.+Continue+pela+central+da+empresa.");
 if(existing.data?.status==="CANCELLED"){
  const protectedBillings=await admin.from("billings").select("id",{count:"exact",head:true}).eq("billing_period_id",existing.data.id).in("status",["APPROVED","INVOICED"]);
  if(protectedBillings.error||protectedBillings.count)redirect("/cobrancas/gerar?error=Este+per%C3%ADodo+possui+faturamento+fiscal+e+n%C3%A3o+pode+ser+reaberto.");
  const reopened=await admin.from("billing_periods").update({status:"OPEN"}).eq("id",existing.data.id).eq("status","CANCELLED");
  if(reopened.error)redirect("/cobrancas/gerar?error=N%C3%A3o+foi+poss%C3%ADvel+reabrir+o+per%C3%ADodo+cancelado.");
 }else if(!existing.data){
  const created=await admin.from("billing_periods").insert({company_id:companyId.data,reference_year:referenceYear,reference_month:referenceMonth,start_date:window.startDate,end_date:window.endDate}).select("id").single();
  if(created.error||!created.data)redirect("/cobrancas/gerar?error=N%C3%A3o+foi+poss%C3%ADvel+iniciar+o+fechamento+da+empresa.");
  periodId=created.data.id;
 }
 redirect(`/cobrancas?periodId=${periodId}`);
}

export async function discardEmptyBillingPeriod(formData: FormData) {
 const user=await getCurrentUser(); if(!user||!user.roles.some(r=>r==="ADMIN"||r==="TI_BILLING")) throw new Error("Perfil sem permissão para excluir rascunhos.");
 const competence=String(formData.get("competence")??""); if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence)) throw new Error("Competência inválida.");
 const [reference_year,reference_month]=competence.split("-").map(Number); const admin=createAdminClient();
 const {data:period,error:periodError}=await admin.from("billing_periods").select("id,status").is("company_id",null).eq("reference_year",reference_year).eq("reference_month",reference_month).maybeSingle();
 if(periodError||!period) throw new Error("Rascunho não encontrado.");
 if(period.status!=="OPEN") throw new Error("Somente fechamentos em rascunho podem ser excluídos.");
 const {count,error:countError}=await admin.from("billings").select("id",{count:"exact",head:true}).eq("billing_period_id",period.id);
 if(countError) throw new Error("Não foi possível conferir os boletins desta competência.");
 if(count) throw new Error("Este fechamento já possui BMs gerados e não pode ser excluído como rascunho.");
 const removed=await admin.from("billing_periods").delete().eq("id",period.id).eq("status","OPEN");
 if(removed.error) throw new Error("Não foi possível excluir o rascunho do fechamento.");
 revalidatePath("/cobrancas/historico"); revalidatePath("/cobrancas/gerar");
}
export async function discardBillingPeriod(formData: FormData) {
 const user=await getCurrentUser(); if(!user||!user.roles.some(r=>r==="ADMIN"||r==="TI_BILLING")) throw new Error("Perfil sem permissão para excluir fechamentos.");
 const competence=String(formData.get("competence")??""); if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence)) throw new Error("Competência inválida.");
 const [reference_year,reference_month]=competence.split("-").map(Number); const client=await createClient();
 const discarded=await client.rpc("discard_billing_period",{p_reference_year:reference_year,p_reference_month:reference_month,p_reason:"Fechamento descartado pelo usuário antes da conclusão"});
 if(discarded.error) throw new Error("Não foi possível excluir este fechamento. BMs liberados ao Fiscal ou faturados devem ser tratados individualmente.");
 revalidatePath("/cobrancas/historico"); revalidatePath("/cobrancas/gerar");
}
export async function hideCancelledBilling(formData: FormData) {
 const user=await getCurrentUser();if(!user||!user.roles.some(r=>r==="ADMIN"||r==="TI_BILLING"))throw new Error("Perfil sem permissão para ocultar BMs cancelados.");
 const id=String(formData.get("id")??"");if(!/^[0-9a-f-]{36}$/i.test(id))throw new Error("BM inválido.");
 const admin=createAdminClient();const {data:billing}=await admin.from("billings").select("status").eq("id",id).maybeSingle();if(!billing||billing.status!=="CANCELLED")throw new Error("Somente BMs cancelados podem ser ocultados.");
 const result=await admin.from("billing_display_exclusions").upsert({billing_id:id,hidden_by:user.id},{onConflict:"billing_id"});if(result.error)throw new Error("Não foi possível ocultar este BM da listagem.");
 revalidatePath("/cobrancas/historico");
}
export async function generateBillings(_:GenerateState,formData:FormData):Promise<GenerateState>{
 const user=await getCurrentUser();if(!user||!user.roles.some(r=>r==="ADMIN"||r==="TI_BILLING"))return{error:"Perfil sem permissão para gerar boletins de medição."};const competence=String(formData.get("competence")??"");const requestedPeriodId=String(formData.get("periodId")??"");const masterKey=String(formData.get("idempotencyKey")??"");if(!/^[0-9a-f-]{36}$/i.test(masterKey))return{error:"Chave da operação inválida."};if(!requestedPeriodId&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence))return{error:"Competência inválida."};
 try{const client=await createClient();const loaded=await loadBillingPreview(client,requestedPeriodId?{periodId:requestedPeriodId}:competence);if(!loaded)return{error:"Período não encontrado."};if(!["OPEN","CALCULATED","UNDER_REVIEW"].includes(loaded.periodStatus))return{error:loaded.periodStatus==="CLOSED"?"Esta competência já foi encerrada pelo Fiscal e não permite gerar novos BMs.":loaded.periodStatus==="CANCELLED"?"Este fechamento foi cancelado. Inicie o fechamento novamente para reabri-lo antes de gerar os BMs.":"Esta competência possui um fluxo de envio em andamento. Continue pela central de fechamento."};const blockers=loaded.preview.issues.filter(i=>i.blocking);if(blockers.length)return{error:`Geração bloqueada por ${blockers.length} pendência(s).`};if(!loaded.preview.groups.length)return{error:"Nenhum departamento faturável possui itens para este período."};const admin=createAdminClient();let generated=0,skipped=0;
  for(const group of loaded.preview.groups){const existing=await client.from("billings").select("id").eq("billing_period_id",loaded.periodId).eq("company_id",group.companyId).eq("billing_unit_id",group.billingUnitId).eq("is_active_version",true).neq("status","CANCELLED").maybeSingle();if(existing.error)throw existing.error;if(existing.data){skipped++;continue}
   const groupAssetIds=new Set(group.items.map(({asset})=>asset.id));
   const items=group.items.map(({asset,charge})=>{const rule=loaded.rules.get(asset.assetTypeId);const adjustments=loaded.adjustments.filter(a=>a.scope==="ASSET"&&a.assetId===asset.id&&a.companyId===group.companyId&&a.billingUnitId===group.billingUnitId);return{assetId:asset.id,pricingRuleId:rule?.id,externalAssetId:asset.externalAssetId,hostname:asset.hostname,serial:asset.serial,employee:asset.employeeName,assetType:asset.assetTypeName,manufacturer:asset.manufacturer,model:asset.model,patrimony:asset.patrimony,deliveryDate:asset.deliveredAt,monthlyPrice:charge.baseMonthlyPriceCents,billableStartDate:charge.billableStartDate,billableEndDate:charge.billableEndDate,billableDays:charge.billableDays,periodDays:charge.totalDaysInPeriod,proportionalAmount:charge.proportionalBaseAmountCents,adjustmentAmount:charge.adjustmentsTotalCents,finalAmount:charge.finalAmountCents,debitsAmount:charge.debitsAmountCents,creditsAmount:charge.creditsAmountCents,discountAmount:charge.discountAmountCents,roundingDelta:0,calculationDetails:{reason:charge.calculationReason,version:charge.calculationVersion,cappedCreditCents:charge.cappedCreditCents},adjustments:adjustments.map(a=>({id:a.id,type:a.type,reason:a.reason??"Ajuste",description:a.description,amount:a.amountCents,quantity:a.quantity,total:a.amountCents*a.quantity}))}});
   const groupAdjustments=loaded.adjustments.filter(a=>a.companyId===group.companyId&&a.billingUnitId===group.billingUnitId&&(a.scope!=="ASSET"||!groupAssetIds.has(a.assetId??""))).map(a=>({id:a.id,type:a.type,reason:a.reason??"Ajuste",description:a.description,amount:a.amountCents,quantity:a.quantity,total:a.amountCents*a.quantity}));const recipients=uniqueRecipients(loaded.contacts,group.billingUnitId);const payload={periodId:loaded.periodId,companyId:group.companyId,billingUnitId:group.billingUnitId,items,groupAdjustments,recipients};const hash=createHash("sha256").update(stable(payload)).digest("hex");const result=await admin.rpc("generate_billing_transaction",{p_period_id:loaded.periodId,p_company_id:group.companyId,p_billing_unit_id:group.billingUnitId,p_created_by:user.id,p_idempotency_key:derivedUuid(`${masterKey}:${group.companyId}:${group.billingUnitId}`),p_calculation_hash:hash,p_items:items,p_recipients:recipients,p_group_adjustments:groupAdjustments});if(result.error){if(result.error.code==="23505"){const confirmed=await client.from("billings").select("id").eq("billing_period_id",loaded.periodId).eq("company_id",group.companyId).eq("billing_unit_id",group.billingUnitId).eq("is_active_version",true).neq("status","CANCELLED").maybeSingle();if(!confirmed.error&&confirmed.data){skipped++;continue}}throw new Error(`${group.companyName} · ${group.billingUnitName}: ${generationErrorMessage(result.error)}`)}if(!result.data?.length)throw new Error(`${group.companyName} · ${group.billingUnitName}: geração sem confirmação do banco.`);generated++}
  revalidatePath("/cobrancas");revalidatePath("/cobrancas/historico");return{success:`${generated} boletim(ns) de medição gravado(s) no histórico; ${skipped} já existente(s) foram preservados. Abra o boletim para gerar e revisar o PDF. Nenhum e-mail foi enviado.`}
 }catch(error){const detail=generationErrorMessage(error);console.error("Falha na geração de BMs",{competence,detail});revalidatePath("/cobrancas/historico");return{error:`Não foi possível concluir a geração. ${detail} Departamentos concluídos anteriormente são preservados. Nenhum e-mail foi enviado.`}}
}
