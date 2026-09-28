import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFPage, StandardFonts } from "pdf-lib";
import { BILLING_PDF_TEMPLATE_VERSION, renderBillingPdf, wrapPdfText } from "./render-billing-pdf";

describe("Boletim de Medição PDF", () => {
  it("quebra nomes e identificadores sem perder caracteres e respeita a largura", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (const value of ["Maria Aparecida de Oliveira dos Santos", "SERIAL123456789012345678901234567890", "Notebook de uso profissional"]) {
      const lines = wrapPdfText(value, 65, font, 7);
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.join("")).toBe(value);
      for (const line of lines) expect(font.widthOfTextAtSize(line, 7)).toBeLessThanOrEqual(65);
    }
  });
  it("preserva todos os tipos no resumo e pagina o detalhamento", async () => {
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    try {
      const items = Array.from({length: 45}, (_, i) => ({employee: `Pessoa ${i}`, hostname: `NB-${i}`, serial: `S-${i}`, assetType: `Tipo ${String(i % 25 + 1).padStart(2, "0")} - Equipamento`, deliveryDate: "2026-08-01", billableDays: 31, periodDays: 31, monthlyPrice: 179, proportionalAmount: 179, adjustmentAmount: 0, finalAmount: 179}));
      const bytes = await renderBillingPdf({billingNumber: "BM-TESTE", version: 1, companyName: "Teste", unitName: "Teste", referenceYear: 2026, referenceMonth: 8, baseAmount: 8055, debitsAmount: 0, creditsAmount: 0, discountAmount: 0, finalAmount: 8055, calculationHash: "0".repeat(64), items});
      expect((await PDFDocument.load(bytes)).getPageCount()).toBe(6);
      const texts = drawText.mock.calls.map(([text]) => text);
      for (let i = 1; i <= 25; i++) expect(texts).toContain(`Tipo ${String(i).padStart(2, "0")} - Equipamento`);
      expect(texts.some(text => /^Itens \d+-45 de 45$/.test(text))).toBe(true);
      expect(drawText.mock.calls.filter(([text, options]) => text === "TOTAL MEDIDO" && options?.x === 330)).toHaveLength(1);
    } finally { drawText.mockRestore(); }
  });
  it("gera resumo e detalhamento com metadados oficiais", async () => {
    const drawImage = vi.spyOn(PDFPage.prototype, "drawImage");
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    const bytes = await renderBillingPdf({ billingNumber: "BM-2026-08-0001", version: 1, companyName: "Servícia Teste", unitName: "Departamento de Medição", referenceYear: 2026, referenceMonth: 8, baseAmount: 179, debitsAmount: 0, creditsAmount: 0, discountAmount: 0, finalAmount: 179, calculationHash: "a".repeat(64), items: [{ employee: "Pessoa Teste", hostname: "NB-001", serial: "SERIAL-001", assetType: "Notebook", deliveryDate: "2026-08-01", billableDays: 31, periodDays: 31, monthlyPrice: 179, proportionalAmount: 179, adjustmentAmount: 0, finalAmount: 179 }] });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getTitle()).toBe("Boletim de Medição BM-2026-08-0001");
    expect(pdf.getSubject()).toBe("Boletim de Medição de Outsourcing de TI");
    expect(pdf.getCreator()).toBe(BILLING_PDF_TEMPLATE_VERSION);
    expect(drawText.mock.calls.map(([text]) => text)).toContain("DATA DA MEDIÇÃO");
    expect(drawImage.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(drawImage).toHaveBeenCalledTimes(2);
    for (const [image, options] of drawImage.mock.calls) {
      expect(options?.width).toBeDefined();
      expect(options?.height).toBeDefined();
      expect(options!.width! / options!.height!).toBeCloseTo(image.width / image.height, 8);
    }
    drawImage.mockRestore();
    drawText.mockRestore();
  });
});
