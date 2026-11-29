import { adjustmentEffect, type AdjustmentType } from "../../features/adjustments/domain/adjustments";
import { calculateAssetCharge, type BillingAdjustmentInput, type BillingPeriod } from "../../features/billing/domain/billing-engine";
import { normalizeBillingDeliveryDate } from "../../features/billing/domain/delivery-date";

export type PreviewAsset = { id:string;enabled:boolean;externalAssetId?:string|null;hostname:string|null;serial:string|null;employeeName:string|null;deliveredAt:string|null;billingEndsAt?:string|null;companyId:string|null;companyName:string|null;companyBillingEnabled?:boolean;billingUnitId:string|null;billingUnitName:string|null;billingUnitBillingEnabled?:boolean;assetTypeId:string;assetTypeName?:string;manufacturer?:string|null;model?:string|null;patrimony?:string|null };
export type PreviewRule = {id:string;assetTypeId:string;billingEnabled:boolean;monthlyPriceCents:number;pricingIssue?:string};
export type PreviewAdjustment = BillingAdjustmentInput & {reason?:string;scope:"ASSET"|"BILLING_UNIT"|"BILLING";assetId:string|null;companyId:string|null;billingUnitId:string|null;companyName?:string|null;billingUnitName?:string|null};
export type PreviewIssue={code:string;message:string;assetId?:string;blocking:boolean};
export type BillingPreview={analyzed:number;charged:number;issues:PreviewIssue[];groups:Array<{companyId:string;companyName:string;billingUnitId:string;billingUnitName:string;baseCents:number;adjustmentsCents:number;totalCents:number;items:Array<{asset:PreviewAsset;charge:NonNullable<ReturnType<typeof calculateAssetCharge>>}>}>};

function physicalIdentity(asset: PreviewAsset) {
 const serial=asset.serial?.trim().toLocaleUpperCase("pt-BR").replace(/\s+/g," ");
 const hostname=asset.hostname?.trim().toLocaleUpperCase("pt-BR").replace(/\s+/g," ");
 return serial&&hostname?`${serial}:${hostname}`:null;
}

// The Milldesk connector originally stored assets by serial and now receives a
// stable external ID. During that one-time identifier migration both records
// may exist. Prefer the current external-ID record, but never merge assets
// merely by serial: a serial can be reused with a different hostname.
export function excludeLegacyDuplicateAssets(assets: PreviewAsset[]) {
 const authoritative=new Set(assets.filter(asset=>Boolean(asset.externalAssetId)).map(physicalIdentity).filter((identity):identity is string=>Boolean(identity)));
 return assets.filter(asset=>Boolean(asset.externalAssetId)||!physicalIdentity(asset)||!authoritative.has(physicalIdentity(asset)!));
}

export function buildBillingPreview(input:{period:BillingPeriod;assets:PreviewAsset[];rules:Map<string,PreviewRule>;adjustments:PreviewAdjustment[]}):BillingPreview{
 const issues:PreviewIssue[]=[];const groups=new Map<string,BillingPreview["groups"][number]>();let charged=0;
 const assets=excludeLegacyDuplicateAssets(input.assets);
 for(const asset of assets){
  if(!asset.enabled||asset.companyBillingEnabled===false||asset.billingUnitBillingEnabled===false)continue;
  if(!asset.companyId){issues.push({code:"MISSING_COMPANY",message:"Ativo sem empresa.",assetId:asset.id,blocking:true});continue}
  if(!asset.billingUnitId){issues.push({code:"MISSING_UNIT",message:"Ativo sem obra/departamento.",assetId:asset.id,blocking:true});continue}
  const rule=input.rules.get(asset.assetTypeId);
  if(!rule){issues.push({code:"MISSING_PRICE",message:"Tipo sem política comercial vigente; ativo desconsiderado no BM.",assetId:asset.id,blocking:false});continue}
  // A policy marked as non-billable is intentionally outside the BM. Its
  // dates may be partial or overlap while the inventory is being catalogued;
  // that must not block billable assets in the same department.
  if(!rule.billingEnabled)continue;
  if(rule.pricingIssue){issues.push({code:"INVALID_PRICE_PERIOD",message:rule.pricingIssue,assetId:asset.id,blocking:true});continue}
  const billableAsset: PreviewAsset={...asset,deliveredAt:normalizeBillingDeliveryDate(asset.deliveredAt)};
  // An asset can move after a billing error. In that case an asset-level
  // adjustment belongs to the financial destination selected by the user,
  // not to the asset's current department.
  const adjustments=input.adjustments.filter(a=>a.scope==="ASSET"&&a.assetId===asset.id&&a.companyId===asset.companyId&&a.billingUnitId===asset.billingUnitId);
  try{
   const charge=calculateAssetCharge({asset:{id:billableAsset.id,enabled:billableAsset.enabled,deliveredAt:billableAsset.deliveredAt!,billingEndsAt:billableAsset.billingEndsAt},period:input.period,pricingRule:{id:rule.id,billingEnabled:rule.billingEnabled,monthlyPriceCents:rule.monthlyPriceCents},adjustments});
   if(!charge)continue;
   const key=`${asset.companyId}:${asset.billingUnitId}`;let group=groups.get(key);
   if(!group){group={companyId:asset.companyId,companyName:asset.companyName??"Empresa",billingUnitId:asset.billingUnitId,billingUnitName:asset.billingUnitName??"Unidade",baseCents:0,adjustmentsCents:0,totalCents:0,items:[]};groups.set(key,group)}
   group.baseCents+=charge.proportionalBaseAmountCents;group.adjustmentsCents+=charge.adjustmentsTotalCents;group.totalCents+=charge.finalAmountCents;group.items.push({asset:billableAsset,charge});charged+=1;
  }catch(error){issues.push({code:"CALCULATION_ERROR",message:error instanceof Error?error.message:"Erro de cálculo.",assetId:asset.id,blocking:true})}
 }
 const assetById=new Map(assets.map(asset=>[asset.id,asset]));
 for(const adjustment of input.adjustments){
  const currentAsset=adjustment.assetId?assetById.get(adjustment.assetId):undefined;
  const key=`${adjustment.companyId}:${adjustment.billingUnitId}`;
  const isAlreadyAppliedToAsset=adjustment.scope==="ASSET"&&currentAsset?.companyId===adjustment.companyId&&currentAsset?.billingUnitId===adjustment.billingUnitId&&groups.has(key);
  if(isAlreadyAppliedToAsset)continue;
  if(!adjustment.companyId||!adjustment.billingUnitId){issues.push({code:"ORPHAN_ADJUSTMENT",message:"Ajuste sem destino financeiro válido.",blocking:true});continue}
  let group=groups.get(key);
  if(!group){
   group={companyId:adjustment.companyId,companyName:adjustment.companyName??currentAsset?.companyName??"Empresa",billingUnitId:adjustment.billingUnitId,billingUnitName:adjustment.billingUnitName??currentAsset?.billingUnitName??"Obra / departamento",baseCents:0,adjustmentsCents:0,totalCents:0,items:[]};
   groups.set(key,group);
  }
  const effect=adjustmentEffect(adjustment.type as AdjustmentType,adjustment.amountCents,adjustment.quantity);
  group.adjustmentsCents+=effect;group.totalCents=Math.max(0,group.totalCents+effect);
 }
 return{analyzed:assets.length,charged,issues,groups:[...groups.values()]};
}
