import { formatBrl } from "../pricing/domain/pricing";
import { DEFAULT_BM_TEMPLATE, renderEmailTemplate, type EmailTemplate } from "./template";

export type BillingEmailAdjustment = { type: string; reason: string; totalAmount: number };

export function buildBillingEmail(input:{companyName:string;unitName:string;month:number;year:number;assetCount:number;finalAmount:number;debitsAmount:number;creditsAmount:number;discountAmount:number;adjustments?: BillingEmailAdjustment[]}, template: EmailTemplate = DEFAULT_BM_TEMPLATE) {
  const reference=`${String(input.month).padStart(2,"0")}/${input.year}`; const adjustments=input.debitsAmount+input.creditsAmount+input.discountAmount; const lastDay=new Date(Date.UTC(input.year,input.month,0)).getUTCDate(); const period=`01/${String(input.month).padStart(2,"0")}/${input.year} a ${String(lastDay).padStart(2,"0")}/${String(input.month).padStart(2,"0")}/${input.year}`;
  const adjustmentLines = (input.adjustments ?? []).map((adjustment) => {
    const credit = ["CREDIT", "DISCOUNT", "EARLY_RETURN"].includes(adjustment.type);
    return `• ${adjustmentLabel(adjustment.type)} — ${adjustment.reason}: ${credit ? "-" : "+"}${formatBrl(Math.abs(adjustment.totalAmount))}`;
  });
  const values={ empresa:input.companyName, departamento: input.unitName, competencia: reference, periodo_medicao:period, quantidade_ativos:String(input.assetCount), total: formatBrl(input.finalAmount), ajustes: adjustmentLines.length ? `Ajustes, créditos e descontos:\n${adjustmentLines.join("\n")}` : adjustments > 0 ? `Ajustes, créditos e descontos: ${formatBrl(adjustments)}` : "Não há ajustes para o período." };
  const rendered=renderEmailTemplate(template, values);
  // Templates antigos continuam válidos, mas recebem o bloco operacional obrigatório.
  if(rendered.body.includes("Empresa:"))return rendered;
  const summary=`Empresa: ${values.empresa}\nObra / Depto: ${values.departamento}\nPeríodo da medição: ${values.periodo_medicao}\nValor total medido: ${values.total}\nTotal de ativos: ${values.quantidade_ativos}`;
  return {...rendered,body:rendered.body.replace(/\n*Atenciosamente,/,"\n\n"+summary+"\n\nAtenciosamente,")};
}

function adjustmentLabel(type: string) {
  if (type === "CREDIT") return "Crédito";
  if (type === "DISCOUNT") return "Desconto";
  if (type === "DEBIT") return "Débito";
  if (type === "DAMAGE") return "Avaria";
  if (type === "REPLACEMENT") return "Substituição";
  if (type === "EARLY_RETURN") return "Devolução antecipada";
  if (type === "PROPORTIONAL_OVERRIDE") return "Ajuste proporcional";
  return "Ajuste";
}
