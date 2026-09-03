import ExcelJS from "exceljs";

export type FiscalXlsxItem = {
  billingNumber: string;
  company: string;
  billingUnit: string;
  assetCount: number;
  baseAmount: number;
  debitsAmount: number;
  creditsAmount: number;
  discountAmount: number;
  finalAmount: number;
  calculationHash: string;
};

export async function renderFiscalXlsx(input: {
  batchNumber: string;
  referenceYear: number;
  referenceMonth: number;
  snapshotHash: string;
  items: FiscalXlsxItem[];
}) {
  const workbook = new ExcelJS.Workbook();
  const documentDate = new Date(Date.UTC(input.referenceYear, input.referenceMonth - 1, 1));
  workbook.creator = "Servicia · Gestão de Outsourcing";
  workbook.created = documentDate;
  workbook.modified = documentDate;
  workbook.subject = `Boletim de faturamento ${input.batchNumber}`;
  workbook.title = input.batchNumber;

  const sheet = workbook.addWorksheet("Faturamento", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });
  sheet.mergeCells("A1:J1");
  sheet.getCell("A1").value = "BOLETIM DE FATURAMENTO · OUTSOURCING";
  sheet.getCell("A1").font = { bold: true, color: { argb: "FFFFFFFF" }, size: 16 };
  sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B334F" } };
  sheet.getCell("A1").alignment = { vertical: "middle", horizontal: "center" };
  sheet.getRow(1).height = 28;
  sheet.mergeCells("A2:J2");
  sheet.getCell("A2").value = `${input.batchNumber} · Competência ${String(input.referenceMonth).padStart(2, "0")}/${input.referenceYear}`;
  sheet.getCell("A2").font = { bold: true, color: { argb: "FF0B334F" } };
  sheet.mergeCells("A3:J3");
  sheet.getCell("A3").value = `Snapshot SHA-256: ${input.snapshotHash}`;
  sheet.getCell("A3").font = { size: 9, color: { argb: "FF64748B" } };

  const header = sheet.getRow(5);
  header.values = ["Boletim de Medição", "Empresa", "Obra / Departamento", "Ativos", "Base", "Débitos", "Créditos", "Descontos", "Total", "Hash do cálculo"];
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEF762F" } };
  header.alignment = { vertical: "middle" };

  for (const item of input.items) {
    sheet.addRow([item.billingNumber, item.company, item.billingUnit, item.assetCount, item.baseAmount, item.debitsAmount, item.creditsAmount, item.discountAmount, item.finalAmount, item.calculationHash]);
  }

  const totalRow = sheet.addRow([
    "TOTAL", "", "",
    input.items.reduce((sum, item) => sum + item.assetCount, 0),
    input.items.reduce((sum, item) => sum + item.baseAmount, 0),
    input.items.reduce((sum, item) => sum + item.debitsAmount, 0),
    input.items.reduce((sum, item) => sum + item.creditsAmount, 0),
    input.items.reduce((sum, item) => sum + item.discountAmount, 0),
    input.items.reduce((sum, item) => sum + item.finalAmount, 0), "",
  ]);
  totalRow.font = { bold: true, color: { argb: "FF0B334F" } };
  totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };

  [5, 6, 7, 8, 9].forEach((column) => { sheet.getColumn(column).numFmt = 'R$ #,##0.00;[Red]-R$ #,##0.00'; });
  sheet.getColumn(4).numFmt = "0";
  [22, 30, 34, 10, 16, 16, 16, 16, 16, 68].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  sheet.autoFilter = { from: "A5", to: `J${Math.max(5, 5 + input.items.length)}` };

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(Buffer.from(buffer));
}
