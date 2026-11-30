import {PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage} from "pdf-lib";
import {loadDocumentLogo} from "@/features/branding/document-logo";

export const BILLING_PDF_TEMPLATE_VERSION = "boletim-medicao-pdf-v6";

export type BillingPdfData = {
  billingNumber: string;
  version: number;
  companyName: string;
  unitName: string;
  referenceYear: number;
  referenceMonth: number;
  baseAmount: number;
  debitsAmount: number;
  creditsAmount: number;
  discountAmount: number;
  finalAmount: number;
  calculationHash: string;
  adjustments?: Array<{ type: string; reason: string; totalAmount: number }>;
  items: Array<{
    employee: string | null;
    hostname: string | null;
    serial: string | null;
    assetType: string;
    deliveryDate: string;
    billableDays: number;
    periodDays: number;
    monthlyPrice: number;
    proportionalAmount: number;
    adjustmentAmount: number;
    finalAmount: number;
  }>;
};

const A4: [number, number] = [595.28, 841.89];
const LANDSCAPE: [number, number] = [841.89, 595.28];
const navy = rgb(0.035, 0.18, 0.29);
const orange = rgb(0.94, 0.37, 0.12);
const slate = rgb(0.34, 0.39, 0.44);
const pale = rgb(0.95, 0.97, 0.98);
const white = rgb(1, 1, 1);

export async function renderBillingPdf(data: BillingPdfData) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Boletim de Medição ${data.billingNumber}`);
  pdf.setAuthor("Servicia Facilities Services");
  pdf.setSubject("Boletim de Medição de Outsourcing de TI");
  pdf.setCreator(BILLING_PDF_TEMPLATE_VERSION);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const sourceLogo = await loadDocumentLogo();
  const logo = await pdf.embedPng(sourceLogo.bytes);

  drawSummary(pdf, data, regular, bold, logo);
  drawAdjustmentDetails(pdf, data, regular, bold, logo);
  drawDetails(pdf, data, regular, bold, logo);

  const pages = pdf.getPages();
  pages.forEach((page, index) => {
    const {width} = page.getSize();
    page.drawText(`Página ${index + 1} de ${pages.length}`, {x: width - 92, y: 25, size: 7, font: regular, color: slate});
  });
  return pdf.save();
}

function drawAdjustmentDetails(pdf: PDFDocument, data: BillingPdfData, regular: PDFFont, bold: PDFFont, logo: PDFImage) {
  const adjustments = data.adjustments ?? [];
  if (!adjustments.length) return;
  let page = pdf.addPage(A4);
  let y = 710;
  const newPage = () => {
    page = pdf.addPage(A4);
    header(page, "AJUSTES APLICADOS", data.billingNumber, bold, regular, logo);
    y = 710;
    tableBar(page, y, ["TIPO", "MOTIVO", "VALOR"], [48, 145, 470], bold);
    y -= 23;
  };
  header(page, "AJUSTES APLICADOS", data.billingNumber, bold, regular, logo);
  tableBar(page, y, ["TIPO", "MOTIVO", "VALOR"], [48, 145, 470], bold);
  y -= 23;
  for (const adjustment of adjustments) {
    const reasonLines = wrapPdfText(adjustment.reason, 300, regular, 8);
    const height = Math.max(22, reasonLines.length * 10 + 10);
    if (y - height < 62) newPage();
    page.drawText(adjustmentTypeLabel(adjustment.type), {x: 48, y, size: 8, font: regular, color: navy});
    reasonLines.forEach((line, index) => page.drawText(line, {x: 145, y: y - index * 10, size: 8, font: regular, color: navy}));
    const signed = ["CREDIT", "DISCOUNT", "EARLY_RETURN"].includes(adjustment.type) ? -Math.abs(adjustment.totalAmount) : Math.abs(adjustment.totalAmount);
    drawAmount(page, signed, 460, 548, y, 8, bold, navy);
    page.drawLine({start: {x: 42, y: y - height + 5}, end: {x: 553, y: y - height + 5}, thickness: 0.4, color: rgb(0.84, 0.87, 0.89)});
    y -= height;
  }
}

function drawSummary(pdf: PDFDocument, data: BillingPdfData, regular: PDFFont, bold: PDFFont, logo: PDFImage) {
  let page = pdf.addPage(A4);
  const {referenceYear: year, referenceMonth: month} = data;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  header(page, "BOLETIM DE MEDIÇÃO", data.billingNumber, bold, regular, logo);
  let y = 735;
  const meta = [
    ["EMPRESA", data.companyName], ["DEPARTAMENTO", data.unitName],
    ["PERÍODO", `01/${mm}/${year} a ${lastDay}/${mm}/${year}`], ["DATA DA MEDIÇÃO", `${lastDay}/${mm}/${year}`], ["VERSÃO", String(data.version)],
  ];
  for (const [label, value] of meta) {
    page.drawText(label, {x: 42, y, size: 7, font: bold, color: orange});
    page.drawText(fit(value, 67), {x: 145, y: y - 1, size: 10, font: regular, color: navy});
    y -= 24;
  }
  y -= 12;
  page.drawText("RESUMO POR TIPO DE EQUIPAMENTO", {x: 42, y, size: 11, font: bold, color: navy});
  y -= 25;
  tableBar(page, y, ["TIPO", "QTD.", "VALOR MENSAL", "PROPORCIONAL", "TOTAL MEDIDO"], [48, 295, 352, 432, 494], bold);
  y -= 22;
  const grouped = new Map<string, {quantity: number; monthly: number; proportional: number; total: number}>();
  for (const item of data.items) {
    const row = grouped.get(item.assetType) ?? {quantity: 0, monthly: 0, proportional: 0, total: 0};
    row.quantity += 1; row.monthly += item.monthlyPrice; row.proportional += item.proportionalAmount; row.total += item.finalAmount;
    grouped.set(item.assetType, row);
  }
  for (const [type, row] of grouped) {
    if (y < 355) {
      page.drawText("Resumo continua na próxima página.", {x: 42, y: 320, size: 8, font: regular, color: slate});
      page = pdf.addPage(A4);
      header(page, "RESUMO POR TIPO - CONTINUAÇÃO", data.billingNumber, bold, regular, logo);
      y = 710;
      tableBar(page, y, ["TIPO", "QTD.", "VALOR MENSAL", "PROPORCIONAL", "TOTAL MEDIDO"], [48, 295, 352, 432, 494], bold);
      y -= 22;
    }
    page.drawText(fit(type, 36), {x: 48, y, size: 8.5, font: regular, color: navy});
    page.drawText(String(row.quantity), {x: 300, y, size: 8.5, font: regular, color: navy});
    drawAmount(page, row.monthly, 350, 424, y, 8.5, regular, navy);
    drawAmount(page, row.proportional, 430, 494, y, 8.5, regular, navy);
    drawAmount(page, row.total, 500, 550, y, 8.5, bold, navy);
    page.drawLine({start: {x: 42, y: y - 8}, end: {x: 553, y: y - 8}, thickness: 0.4, color: rgb(0.84, 0.87, 0.89)});
    y -= 21;
  }
  page.drawRectangle({x: 315, y: 125, width: 238, height: 150, color: pale});
  const totals: Array<[string, number, boolean]> = [
    ["BASE PROPORCIONAL", data.baseAmount, false], ["DÉBITOS", data.debitsAmount, false],
    ["CRÉDITOS", -data.creditsAmount, false], ["DESCONTOS", -data.discountAmount, false], ["TOTAL MEDIDO", data.finalAmount, true],
  ];
  let ty = 250;
  for (const [label, value, total] of totals) {
    page.drawText(label, {x: 330, y: ty, size: total ? 9 : 7, font: bold, color: total ? orange : slate});
    drawAmount(page, value, 445, 540, ty - 1, total ? 12 : 9, bold, total ? orange : navy);
    ty -= total ? 0 : 25;
  }
  page.drawText("Documento gerado exclusivamente a partir do snapshot imutável do Boletim de Medição.", {x: 42, y: 108, size: 8, font: regular, color: slate});
  page.drawText(`Integridade do cálculo: SHA-256 ${data.calculationHash}`, {x: 42, y: 91, size: 7, font: regular, color: slate});
  page.drawText("Servicia Facilities Services", {x: 42, y: 52, size: 8, font: bold, color: navy});
}

function drawDetails(pdf: PDFDocument, data: BillingPdfData, regular: PDFFont, bold: PDFFont, logo: PDFImage) {
  let page: PDFPage;
  let y = 0;
  let first = 0;
  let last = 0;
  const xs = [32, 145, 230, 310, 404, 454, 515, 600, 680, 758];
  const widths = xs.map((x, i) => (xs[i + 1] ?? 812) - x - 7);
  const footer = () => page.drawText(`Itens ${first}-${last} de ${data.items.length}`, {x: 28, y: 25, size: 7, font: regular, color: slate});
  const newPage = (index: number) => {
    page = pdf.addPage(LANDSCAPE);
    first = index + 1;
    last = first;
    header(page, "DETALHAMENTO DOS ATIVOS", `${data.billingNumber} - ${data.unitName}`, bold, regular, logo);
    y = 486;
    tableBar(page, y, ["COLABORADOR", "HOSTNAME", "SERIAL", "TIPO", "ENTREGA", "DIAS", "MENSAL", "PROP.", "AJUSTES", "TOTAL"], xs, bold, 777);
    y -= 22;
  };
  const ordered = [...data.items].sort((a, b) => a.assetType.localeCompare(b.assetType, "pt-BR") || (a.employee ?? "").localeCompare(b.employee ?? "", "pt-BR") || (a.serial ?? "").localeCompare(b.serial ?? "", "pt-BR"));
  let previousType = "";
  newPage(0);
  ordered.forEach((item, index) => {
    if (item.assetType !== previousType) {
      if (y - 22 < 60 && y < 464) { footer(); newPage(index); }
      page.drawRectangle({x: 28, y: y - 5, width: 784, height: 17, color: pale});
      page.drawText(`TIPO DE ATIVO: ${fit(item.assetType, 100)}`, {x: 32, y, size: 8, font: bold, color: navy});
      y -= 22;
      previousType = item.assetType;
    }
    const values = [item.employee ?? "-", item.hostname ?? "-", item.serial ?? "-", item.assetType, dateBr(item.deliveryDate), `${item.billableDays}/${item.periodDays}`, brl(item.monthlyPrice), brl(item.proportionalAmount), brl(item.adjustmentAmount), brl(item.finalAmount)];
    const cells = values.map((value, i) => wrapPdfText(value, widths[i], i === 9 ? bold : regular, 7));
    const lines = Math.max(...cells.map(cell => cell.length));
    const height = Math.max(18, lines * 9 + 9);
    if (y - height < 60 && y < 464) { footer(); newPage(index); }
    for (let line = 0; line < lines; line++) {
      if (y < 78) { footer(); newPage(index); }
      last = index + 1;
      cells.forEach((cell, i) => {
        if (cell[line]) page.drawText(cell[line], {x: xs[i], y, size: 7, font: i === 9 ? bold : regular, color: navy});
      });
      y -= 9;
    }
    page.drawLine({start: {x: 28, y: y + 2}, end: {x: 812, y: y + 2}, thickness: 0.35, color: rgb(0.85, 0.88, 0.9)});
    y -= 9;
  });
  footer();
}

export function wrapPdfText(value: string, width: number, font: PDFFont, size: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const character of value) {
    if (character === "\n") { lines.push(line); line = ""; continue; }
    if (character === "\r") continue;
    if (line && font.widthOfTextAtSize(line + character, size) > width) {
      lines.push(line);
      line = "";
    }
    line += character;
  }
  lines.push(line);
  return lines;
}

function header(page: PDFPage, title: string, subtitle: string, bold: PDFFont, regular: PDFFont, logo: PDFImage) {
  const {width, height} = page.getSize();
  page.drawRectangle({x: 0, y: height - 36, width, height: 36, color: navy});
  drawDocumentLogo(page, logo, 42, height - 30, 112, 22);
  page.drawText("GESTÃO DE OUTSOURCING", {x: 170, y: height - 23, size: 9, font: bold, color: white});
  page.drawText(title, {x: 42, y: height - 75, size: 18, font: bold, color: navy});
  page.drawText(fit(subtitle, 95), {x: 42, y: height - 94, size: 9, font: regular, color: slate});
}

function drawDocumentLogo(page: PDFPage, logo: PDFImage, x: number, y: number, width: number, height: number) {
  const fitted = logo.scaleToFit(width, height);
  page.drawImage(logo, { x, y: y + (height - fitted.height) / 2, width: fitted.width, height: fitted.height });
}

function tableBar(page: PDFPage, y: number, labels: string[], xs: number[], font: PDFFont, width = 511) {
  page.drawRectangle({x: xs[0] - 6, y: y - 7, width, height: 21, color: navy});
  labels.forEach((label, index) => page.drawText(label, {x: xs[index], y, size: 6.5, font, color: white}));
}

function brl(value: number) { return new Intl.NumberFormat("pt-BR", {style: "currency", currency: "BRL"}).format(value); }
function drawAmount(page: PDFPage, value: number, left: number, right: number, y: number, size: number, font: PDFFont, color: ReturnType<typeof rgb>) {
  const text = brl(value);
  const width = font.widthOfTextAtSize(text, size);
  const fittedSize = Math.min(size, size * (right - left) / width);
  page.drawText(text, {x: right - font.widthOfTextAtSize(text, fittedSize), y, size: fittedSize, font, color});
}
function dateBr(value: string) { const [y, m, d] = value.split("-"); return y && m && d ? `${d}/${m}/${y}` : value; }
function fit(value: string, max: number) { return value.length <= max ? value : `${value.slice(0, Math.max(1, max - 3))}...`; }
function adjustmentTypeLabel(type: string) { return ({ CREDIT: "Crédito", DISCOUNT: "Desconto", DEBIT: "Débito", DAMAGE: "Avaria", REPLACEMENT: "Roubo / reposição", EARLY_RETURN: "Devolução antecipada", PROPORTIONAL_OVERRIDE: "Ajuste proporcional" } as Record<string, string>)[type] ?? "Ajuste"; }
