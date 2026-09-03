import { formatBrl } from "../pricing/domain/pricing";
import { DEFAULT_BM_TEMPLATE, renderEmailTemplate, type EmailTemplate } from "./template";

export function buildBillingEmail(input:{unitName:string;month:number;year:number;finalAmount:number;debitsAmount:number;creditsAmount:number;discountAmount:number}, template: EmailTemplate = DEFAULT_BM_TEMPLATE) {
  const reference=`${String(input.month).padStart(2,"0")}/${input.year}`; const adjustments=input.debitsAmount+input.creditsAmount+input.discountAmount;
  return renderEmailTemplate(template, { departamento: input.unitName, competencia: reference, total: formatBrl(input.finalAmount), ajustes: adjustments > 0 ? `Ajustes, créditos e descontos: ${formatBrl(adjustments)}` : "Não há ajustes para o período." });
}
