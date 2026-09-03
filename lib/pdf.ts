import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { money } from "@/lib/domain";

type Snapshot = {
  competence: string;
  company: { tradeName: string };
  unit: { name: string };
  items: Array<{
    hostname: string | null;
    userName: string | null;
    catalogCode: string;
    description: string;
    quantity: number;
    unitCents: number;
    totalCents: number;
    nature: string;
  }>;
  recurringCents: number;
  extraCents: number;
  totalCents: number;
};

export async function renderMeasurementPdf(snapshot: Snapshot) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595.28, 841.89]);
  const blue = rgb(0.04, 0.2, 0.33);
  const orange = rgb(0.94, 0.45, 0.14);
  const gray = rgb(0.35, 0.4, 0.45);
  let y = 784;
  page.drawRectangle({ x: 0, y: 808, width: 595, height: 34, color: blue });
  page.drawText("SERVICIA  |  GESTÃO DE TI", { x: 42, y: 820, size: 11, font: bold, color: rgb(1, 1, 1) });
  page.drawText("BOLETIM DE MEDIÇÃO", { x: 42, y, size: 20, font: bold, color: blue });
  y -= 24;
  page.drawText("Locação de equipamentos de TI", { x: 42, y, size: 10, font: regular, color: gray });
  y -= 32;
  const [year, month] = snapshot.competence.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const period = `01/${String(month).padStart(2, "0")}/${year} a ${lastDay}/${String(month).padStart(2, "0")}/${year}`;
  const meta = [
    ["Empresa", snapshot.company.tradeName],
    ["Obra / departamento", snapshot.unit.name],
    ["Período medido", period],
    ["Data da medição", new Date().toLocaleDateString("pt-BR")]
  ];
  for (const [label, value] of meta) {
    page.drawText(label.toUpperCase(), { x: 42, y, size: 7, font: bold, color: orange });
    page.drawText(value, { x: 150, y: y - 1, size: 10, font: regular, color: blue });
    y -= 22;
  }
  y -= 12;
  const grouped = new Map<string, { quantity: number; unit: number; total: number }>();
  for (const item of snapshot.items.filter((i) => i.catalogCode !== "EXTRA")) {
    const entry = grouped.get(item.description) ?? { quantity: 0, unit: item.unitCents, total: 0 };
    entry.quantity += item.quantity;
    entry.total += item.totalCents;
    grouped.set(item.description, entry);
  }
  drawTableHeader(page, y, ["TIPO DE EQUIPAMENTO", "QTD.", "VALOR UNIT.", "TOTAL"], bold);
  y -= 24;
  for (const [name, value] of grouped) {
    page.drawText(name.slice(0, 48), { x: 48, y, size: 9, font: regular, color: blue });
    page.drawText(String(value.quantity), { x: 350, y, size: 9, font: regular, color: blue });
    page.drawText(money(value.unit), { x: 405, y, size: 9, font: regular, color: blue });
    page.drawText(money(value.total), { x: 500, y, size: 9, font: bold, color: blue });
    y -= 21;
  }
  y -= 12;
  page.drawRectangle({ x: 330, y: y - 14, width: 223, height: 70, color: rgb(0.95, 0.97, 0.98) });
  page.drawText("RECORRENTE", { x: 345, y: y + 37, size: 7, font: bold, color: gray });
  page.drawText(money(snapshot.recurringCents), { x: 465, y: y + 35, size: 10, font: bold, color: blue });
  page.drawText("AJUSTES", { x: 345, y: y + 16, size: 7, font: bold, color: gray });
  page.drawText(money(snapshot.extraCents), { x: 465, y: y + 14, size: 10, font: bold, color: blue });
  page.drawText("TOTAL MEDIDO", { x: 345, y: y - 6, size: 8, font: bold, color: orange });
  page.drawText(money(snapshot.totalCents), { x: 465, y: y - 8, size: 12, font: bold, color: orange });
  page.drawText("Solicitamos a conferência deste boletim. Divergências devem ser informadas ao setor de TI em até 3 dias úteis.", {
    x: 42, y: 105, size: 8, font: regular, color: gray, maxWidth: 500
  });
  page.drawText("Servicia Facilities Services", { x: 42, y: 52, size: 8, font: bold, color: blue });

  const details = pdf.addPage([595.28, 841.89]);
  details.drawRectangle({ x: 0, y: 808, width: 595, height: 34, color: blue });
  details.drawText("RELATÓRIO DE ATIVOS", { x: 42, y: 770, size: 18, font: bold, color: blue });
  details.drawText(snapshot.unit.name, { x: 42, y: 750, size: 10, font: regular, color: gray });
  let detailY = 710;
  drawTableHeader(details, detailY, ["HOSTNAME", "COLABORADOR", "EQUIPAMENTO", "VALOR"], bold);
  detailY -= 24;
  for (const item of snapshot.items) {
    if (detailY < 70) break;
    details.drawText((item.hostname ?? "-").slice(0, 18), { x: 48, y: detailY, size: 8, font: regular, color: blue });
    details.drawText((item.userName ?? "-").slice(0, 24), { x: 165, y: detailY, size: 8, font: regular, color: blue });
    details.drawText(item.description.slice(0, 28), { x: 305, y: detailY, size: 8, font: regular, color: blue });
    details.drawText(money(item.totalCents), { x: 500, y: detailY, size: 8, font: bold, color: blue });
    detailY -= 20;
  }
  details.drawText("Documento gerado pelo Sistema de Medição de Outsourcing de TI", {
    x: 42, y: 42, size: 7, font: regular, color: gray
  });
  return pdf.save();
}

function drawTableHeader(
  page: import("pdf-lib").PDFPage,
  y: number,
  labels: string[],
  font: import("pdf-lib").PDFFont
) {
  page.drawRectangle({ x: 42, y: y - 7, width: 511, height: 23, color: rgb(0.04, 0.2, 0.33) });
  const xs = labels.length === 4 ? [48, 345, 405, 500] : [48, 165, 305, 500];
  labels.forEach((label, index) =>
    page.drawText(label, { x: xs[index], y, size: 7, font, color: rgb(1, 1, 1) })
  );
}
