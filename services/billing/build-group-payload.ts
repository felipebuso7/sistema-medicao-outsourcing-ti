import type { BillingPreview, PreviewAdjustment, PreviewRule } from "./build-preview";

type Contact = { id: string; billing_unit_id: string; name: string; email: string; type: string };
type AdjustmentPayload = { id:string; type:string; reason:string; description:string; amount:number; quantity:number; total:number };

export function adjustmentPayload(a: PreviewAdjustment): AdjustmentPayload {
  return { id:a.id,type:a.type,reason:a.reason??"Ajuste",description:a.description,amount:a.amountCents,quantity:a.quantity,total:a.amountCents*a.quantity };
}

export function buildGroupPayload(input:{group:BillingPreview["groups"][number];rules:Map<string,PreviewRule>;adjustments:PreviewAdjustment[];contacts:Contact[]}) {
  const {group,rules,adjustments,contacts}=input;
  const assetIds=new Set(group.items.map(item=>item.asset.id));
  const items=group.items.map(({asset,charge})=>({
    assetId:asset.id,pricingRuleId:rules.get(asset.assetTypeId)?.id,externalAssetId:asset.externalAssetId,
    hostname:asset.hostname,serial:asset.serial,employee:asset.employeeName,assetType:asset.assetTypeName,
    manufacturer:asset.manufacturer,model:asset.model,patrimony:asset.patrimony,deliveryDate:asset.deliveredAt,
    monthlyPrice:charge.baseMonthlyPriceCents,billableStartDate:charge.billableStartDate,billableEndDate:charge.billableEndDate,
    billableDays:charge.billableDays,periodDays:charge.totalDaysInPeriod,proportionalAmount:charge.proportionalBaseAmountCents,
    adjustmentAmount:charge.adjustmentsTotalCents,finalAmount:charge.finalAmountCents,debitsAmount:charge.debitsAmountCents,
    creditsAmount:charge.creditsAmountCents,discountAmount:charge.discountAmountCents,roundingDelta:0,
    calculationDetails:{reason:charge.calculationReason,version:charge.calculationVersion,cappedCreditCents:charge.cappedCreditCents},
    adjustments:adjustments.filter(a=>a.scope==="ASSET"&&a.assetId===asset.id&&a.companyId===group.companyId&&a.billingUnitId===group.billingUnitId).map(adjustmentPayload),
  }));
  const groupAdjustments=adjustments.filter(a=>a.companyId===group.companyId&&a.billingUnitId===group.billingUnitId&&(a.scope!=="ASSET"||!assetIds.has(a.assetId??""))).map(adjustmentPayload);
  const recipients=contacts.filter(c=>c.billing_unit_id===group.billingUnitId).map(c=>({sourceContactId:c.id,type:c.type,name:c.name,email:c.email}));
  return {items,groupAdjustments,recipients};
}
