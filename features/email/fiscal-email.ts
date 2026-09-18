import {formatBrl} from "../pricing/domain/pricing";

export function buildFiscalEmail(input:{month:number;year:number;assetCount:number;billingCount:number;finalAmount:number}){
 const reference=`${String(input.month).padStart(2,"0")}/${input.year}`;
 return {subject:`Boletim de Faturamento Outsourcing - ${reference}`,body:[
  "Fiscal,","","Segue o boletim de faturamento referente à locação dos equipamentos da Servicia para emissão da cobrança.","",
  `Competência: ${reference}`,`Cobranças aprovadas: ${input.billingCount}`,`Quantidade de equipamentos processados: ${input.assetCount}`,
  `Valor total do boletim: ${formatBrl(input.finalAmount)}`,"","A planilha consolidada, em modo somente leitura, será disponibilizada por link neste e-mail.","",
  "Atenciosamente,","GESTÃO DE OUTSOURCING | SERVICIA",
 ].join("\n")};
}
