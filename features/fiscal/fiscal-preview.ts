import { createHash } from "node:crypto";

export type FiscalPreviewBilling = { id:string; billingNumber:string; status:string; company:string; billingUnit:string; assetCount:number; finalAmount:number; calculationHash:string };
const stable=(value:unknown):string=>Array.isArray(value)?`[${value.map(stable).join(",")}]`:value&&typeof value==="object"?`{${Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>`${JSON.stringify(key)}:${stable(item)}`).join(",")}}`:JSON.stringify(value);
export function buildFiscalPreviewSnapshot(billings:FiscalPreviewBilling[]){const ordered=[...billings].sort((a,b)=>a.company.localeCompare(b.company,"pt-BR")||a.billingUnit.localeCompare(b.billingUnit,"pt-BR")||a.billingNumber.localeCompare(b.billingNumber));return {billings:ordered,billingCount:ordered.length,assetCount:ordered.reduce((sum,item)=>sum+item.assetCount,0),finalAmount:ordered.reduce((sum,item)=>sum+item.finalAmount,0)};}
export function fiscalPreviewHash(snapshot:ReturnType<typeof buildFiscalPreviewSnapshot>){return createHash("sha256").update(stable(snapshot)).digest("hex");}
