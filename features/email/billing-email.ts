import { formatBrl } from "../pricing/domain/pricing";
import { DEFAULT_BM_TEMPLATE, renderEmailTemplate, type EmailTemplate } from "./template";

export function buildBillingEmail(input:{companyName:string;unitName:string;month:number;year:number;assetCount:number;finalAmount:number;debitsAmount:number;creditsAmount:number;discountAmount:number}, template: EmailTemplate = DEFAULT_BM_TEMPLATE) {
  const reference=`${String(input.month).padStart(2,"0")}/${input.year}`; const adjustments=input.debitsAmount+input.creditsAmount+input.discountAmount; const lastDay=new Date(Date.UTC(input.year,input.month,0)).getUTCDate(); const period=`01/${String(input.month).padStart(2,"0")}/${input.year} a ${String(lastDay).padStart(2,"0")}/${String(input.month).padStart(2,"0")}/${input.year}`;
  const values={ empresa:input.companyName, departamento: input.unitName, competencia: reference, periodo_medicao:period, quantidade_ativos:String(input.assetCount), total: formatBrl(input.finalAmount), ajustes: adjustments > 0 ? `Ajustes, créditos e descontos: ${formatBrl(adjustments)}` : "Não há ajustes para o período." };
  const rendered=renderEmailTemplate(template, values);
  // Templates antigos continuam válidos, mas recebem o bloco operacional obrigatório.
  if(rendered.body.includes("Empresa:"))return rendered;
  const summary=`Empresa: ${values.empresa}\nObra / Depto: ${values.departamento}\nPeríodo da medição: ${values.periodo_medicao}\nValor total medido: ${values.total}\nTotal de ativos: ${values.quantidade_ativos}`;
  return {...rendered,body:rendered.body.replace(/\n*Atenciosamente,/,"\n\n"+summary+"\n\nAtenciosamente,")};
}
