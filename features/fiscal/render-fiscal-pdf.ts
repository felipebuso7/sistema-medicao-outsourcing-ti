import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, StandardFonts, clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb, type PDFImage, type PDFPage } from "pdf-lib";

export type FiscalPdfInput = { batchNumber:string; referenceYear:number; referenceMonth:number; finalAmount:number; billingCount:number; assetCount:number; snapshotHash:string; items:Array<{company:string;billingUnit:string;assetCount:number;finalAmount:number}> };
const brl=(value:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(value);
const navy=rgb(.035,.18,.29),orange=rgb(.94,.37,.12),slate=rgb(.34,.39,.44),pale=rgb(.95,.97,.98),white=rgb(1,1,1);

export async function renderFiscalPdf(input:FiscalPdfInput){
 const pdf=await PDFDocument.create();pdf.setTitle(`Boletim de Faturamento ${input.batchNumber}`);pdf.setAuthor("Servicia Facilities Services");pdf.setSubject("Consolidado fiscal de outsourcing");
 const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);const logo=await pdf.embedPng(await readFile(join(process.cwd(),"public","images","servicia-facilities-logo.png")));
 let page=pdf.addPage([595.28,841.89]);let y=734;const header=()=>{page.drawRectangle({x:0,y:805,width:595.28,height:36,color:navy});drawServiciaLogo(page,logo,42,811,112,18);page.drawText("GESTÃO DE OUTSOURCING",{x:170,y:817,size:9,font:bold,color:white});page.drawText("BOLETIM DE FATURAMENTO",{x:42,y:766,size:18,font:bold,color:navy});page.drawText(input.batchNumber,{x:42,y:747,size:9,font:regular,color:slate});};header();
 const lastDay=new Date(Date.UTC(input.referenceYear,input.referenceMonth,0)).getUTCDate(),mm=String(input.referenceMonth).padStart(2,"0");for(const [label,value] of [["COMPETÊNCIA",`01/${mm}/${input.referenceYear} a ${lastDay}/${mm}/${input.referenceYear}`],["DATA DA MEDIÇÃO",`${lastDay}/${mm}/${input.referenceYear}`],["BOLETINS CONSOLIDADOS",String(input.billingCount)],["ATIVOS FATURADOS",String(input.assetCount)]]){page.drawText(label,{x:42,y,size:7,font:bold,color:orange});page.drawText(value,{x:185,y:y-1,size:10,font:regular,color:navy});y-=24;}
 y-=14;page.drawText("CONSOLIDADO POR EMPRESA E DEPARTAMENTO",{x:42,y,size:11,font:bold,color:navy});y-=25;const table=()=>{page.drawRectangle({x:42,y:y-7,width:511,height:21,color:navy});[["EMPRESA",48],["DEPARTAMENTO",215],["ATIVOS",390],["VALOR",454]].forEach(([text,x])=>page.drawText(String(text),{x:Number(x),y,size:7,font:bold,color:white}));y-=23;};table();
 for(const item of input.items){if(y<115){page=pdf.addPage([595.28,841.89]);y=748;header();page.drawText("CONSOLIDADO - CONTINUAÇÃO",{x:42,y:718,size:11,font:bold,color:navy});y=688;table();}page.drawText(fit(item.company,25),{x:48,y,size:8,font:regular,color:navy});page.drawText(fit(item.billingUnit,26),{x:215,y,size:8,font:regular,color:navy});page.drawText(String(item.assetCount),{x:397,y,size:8,font:regular,color:navy});const total=brl(item.finalAmount);page.drawText(total,{x:545-bold.widthOfTextAtSize(total,8),y,size:8,font:bold,color:navy});page.drawLine({start:{x:42,y:y-8},end:{x:553,y:y-8},thickness:.4,color:rgb(.84,.87,.89)});y-=21;}
 page.drawRectangle({x:315,y:55,width:238,height:40,color:pale});page.drawText("TOTAL A FATURAR",{x:330,y:80,size:8,font:bold,color:orange});const total=brl(input.finalAmount);page.drawText(total,{x:540-bold.widthOfTextAtSize(total,13),y:63,size:13,font:bold,color:orange});for(const [index,p] of pdf.getPages().entries())p.drawText(`Página ${index+1} de ${pdf.getPageCount()} · SHA-256 ${input.snapshotHash.slice(0,16)}…`,{x:42,y:25,size:7,font:regular,color:slate});return pdf.save();
}
function fit(value:string,max:number){return value.length<=max?value:`${value.slice(0,max-3)}...`;}

function drawServiciaLogo(page: PDFPage, logo: PDFImage, x: number, y: number, width: number, height: number) {
 const source={width:3508,height:2481,left:520,top:1038,right:2812,bottom:1444};const scale=Math.min(width/(source.right-source.left),height/(source.bottom-source.top));const contentHeight=(source.bottom-source.top)*scale;const targetY=y+(height-contentHeight)/2;
 page.pushOperators(pushGraphicsState(),rectangle(x,y,width,height),clip(),endPath());page.drawImage(logo,{x:x-source.left*scale,y:targetY-(source.height-source.bottom)*scale,width:source.width*scale,height:source.height*scale});page.pushOperators(popGraphicsState());
}
