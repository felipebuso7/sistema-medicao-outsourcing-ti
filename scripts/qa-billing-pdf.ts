import { mkdir, writeFile } from "node:fs/promises";
import { renderBillingPdf, type BillingPdfData } from "../features/billing/pdf/render-billing-pdf";

// Synthetic QA only: no database access, document registration or email delivery.
const items: BillingPdfData["items"] = Array.from({ length: 45 }, (_, index) => ({
  employee: `Colaborador Teste Nome Completo da Silva ${index + 1}`, hostname: `NOTEBOOK-DEPARTAMENTO-${index + 1}`,
  serial: `SERIAL-IDENTIFICADOR-COMPLETO-123456789-${index + 1}`, assetType: `Tipo ${String(index % 25 + 1).padStart(2, "0")} - Equipamento`,
  deliveryDate: "2026-08-01", billableDays: 31, periodDays: 31,
  monthlyPrice: 179, proportionalAmount: 179, adjustmentAmount: 0, finalAmount: 179,
}));
const data: BillingPdfData = {
  billingNumber: "BM-TESTE-SEM-VALIDADE", version: 1, companyName: "Empresa fictícia para homologação",
  unitName: "Departamento de testes - NÃO ENVIAR", referenceYear: 2026, referenceMonth: 8,
  baseAmount: 8055, debitsAmount: 0, creditsAmount: 0, discountAmount: 0, finalAmount: 8055,
  calculationHash: "0".repeat(64), items,
};
async function main() {
  await mkdir("tmp/pdfs", { recursive: true });
  await writeFile("tmp/pdfs/boletim-qa.pdf", await renderBillingPdf(data));
  console.log("PDF sintético criado em tmp/pdfs/boletim-qa.pdf");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
