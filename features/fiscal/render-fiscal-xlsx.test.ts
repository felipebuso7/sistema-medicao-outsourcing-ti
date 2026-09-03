import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { renderFiscalXlsx } from "./render-fiscal-xlsx";

describe("renderFiscalXlsx", () => {
  it("gera um XLSX válido com snapshot, itens e totais", async () => {
    const bytes = await renderFiscalXlsx({
      batchNumber: "LF-2026-09-001",
      referenceYear: 2026,
      referenceMonth: 9,
      snapshotHash: "a".repeat(64),
      items: [{ billingNumber: "BM-001", company: "Empresa A", billingUnit: "Obra Centro", assetCount: 2, baseAmount: 250, debitsAmount: 20, creditsAmount: 10, discountAmount: 5, finalAmount: 255, calculationHash: "b".repeat(64) }],
    });
    expect(bytes.length).toBeGreaterThan(1_000);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes.buffer as ArrayBuffer);
    const sheet = workbook.getWorksheet("Faturamento");
    expect(sheet?.getCell("A1").value).toBe("BOLETIM DE FATURAMENTO · OUTSOURCING");
    expect(sheet?.getCell("A6").value).toBe("BM-001");
    expect(sheet?.getCell("I6").value).toBe(255);
    expect(sheet?.getCell("A7").value).toBe("TOTAL");
    expect(sheet?.getCell("I7").value).toBe(255);
  });
});
