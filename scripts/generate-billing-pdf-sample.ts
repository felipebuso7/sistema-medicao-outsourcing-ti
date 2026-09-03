import {mkdir, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {renderBillingPdf, type BillingPdfData} from "../features/billing/pdf/render-billing-pdf";

const assetTypes=["Notebook Corporativo","Desktop de Engenharia","Monitor 24 polegadas","Smartphone Executivo"];
const items:BillingPdfData["items"]=Array.from({length:53},(_,index)=>{
 const monthly=assetTypes[index%assetTypes.length].startsWith("Notebook")?289.9:assetTypes[index%assetTypes.length].startsWith("Desktop")?345:assetTypes[index%assetTypes.length].startsWith("Monitor")?79.9:119.5;
 const days=index%7===0?17:31;const proportional=Math.round(monthly*days/31*100)/100;const adjustment=index%13===0?25:0;
 return {employee:`Colaborador ${String(index+1).padStart(2,"0")} - Operacoes`,hostname:`SRV-SP-${String(index+1).padStart(3,"0")}`,serial:`SN26${String(81000+index)}`,assetType:assetTypes[index%assetTypes.length],deliveryDate:index%7===0?"2026-08-15":"2025-11-03",billableDays:days,periodDays:31,monthlyPrice:monthly,proportionalAmount:proportional,adjustmentAmount:adjustment,finalAmount:proportional+adjustment};
});
const base=items.reduce((sum,item)=>sum+item.proportionalAmount,0);const debits=items.reduce((sum,item)=>sum+item.adjustmentAmount,0);
const data:BillingPdfData={billingNumber:"BM-2026-08-0042",version:2,companyName:"Empresa Demonstracao de Operacoes Integradas S.A.",unitName:"Unidade Sao Paulo - Centro de Servicos Compartilhados",referenceYear:2026,referenceMonth:8,baseAmount:base,debitsAmount:debits,creditsAmount:180,discountAmount:95.5,finalAmount:base+debits-275.5,calculationHash:"6f2a1a4682dc4f81ceac460134808330c531613bc9e461a02108121fc3ff82b1",items};
async function main(){const outputDirectory=join(process.cwd(),"output","pdf");await mkdir(outputDirectory,{recursive:true});const output=join(outputDirectory,"boletim-medicao-prototipo.pdf");await writeFile(output,await renderBillingPdf(data));console.log(output);}
void main();
