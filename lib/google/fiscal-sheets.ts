import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { googleAccessToken, googleFetch, shareGoogleReadOnly } from "@/lib/google/sheets";
import { extractCostCenter, extractItem, extractModel, extractPatrimony, formatBrazilDate } from "@/lib/google/asset-field-format";

const project = (value: string) => value.match(/\(\s*Projeto\s+([^\)]+)\)/i)?.[1]?.trim() ?? value;
const currencyFormat = { type: "CURRENCY", pattern: "R$ #,##0.00" };

type FiscalItem = {
  company_snapshot: string; billing_unit_snapshot: string; employee_snapshot: string | null; hostname_snapshot: string | null; serial_snapshot: string | null;
  patrimony_snapshot: string | null; manufacturer_snapshot: string | null; model_snapshot: string | null; asset_type_snapshot: string;
  delivery_date_snapshot: string; billable_days: number; monthly_price_snapshot: string | number; proportional_amount: string | number; final_amount: string | number;
};

export async function createOrGetFiscalGoogleSheet(input: { batchId: string; actorId: string; recipients: string[] }) {
  const admin = createAdminClient();
  const prior = await admin.from("fiscal_google_sheets").select("spreadsheet_id,spreadsheet_url").eq("fiscal_batch_id", input.batchId).maybeSingle();
  if (prior.data) { await shareGoogleReadOnly(prior.data.spreadsheet_id, await googleAccessToken(), input.recipients); return { id: prior.data.spreadsheet_id, url: prior.data.spreadsheet_url }; }

  const [{ data: batch }, { data: batchItems }] = await Promise.all([
    admin.from("fiscal_batches").select("batch_number,billing_periods(reference_year,reference_month)").eq("id", input.batchId).maybeSingle(),
    admin.from("fiscal_batch_items").select("billing_id").eq("fiscal_batch_id", input.batchId),
  ]);
  if (!batch || !batchItems?.length) throw new Error("Lote fiscal sem BMs para gerar a planilha.");
  const period = Array.isArray(batch.billing_periods) ? batch.billing_periods[0] : batch.billing_periods;
  if (!period) throw new Error("Lote fiscal sem competência.");
  const { data } = await admin.from("billing_items").select("company_snapshot,billing_unit_snapshot,employee_snapshot,hostname_snapshot,serial_snapshot,patrimony_snapshot,manufacturer_snapshot,model_snapshot,asset_type_snapshot,delivery_date_snapshot,billable_days,monthly_price_snapshot,proportional_amount,final_amount").in("billing_id", batchItems.map(row => row.billing_id)).order("company_snapshot").order("billing_unit_snapshot").order("employee_snapshot");
  const items = (data ?? []) as FiscalItem[];
  if (!items.length) throw new Error("Lote fiscal sem itens para detalhar.");

  const title = `Faturamento - ${batch.batch_number} - ${String(period.reference_month).padStart(2, "0")}-${period.reference_year}`;
  const token = await googleAccessToken();
  const created = await googleFetch("https://sheets.googleapis.com/v4/spreadsheets", token, { method: "POST", body: JSON.stringify({ properties: { title, locale: "pt_BR" }, sheets: [{ properties: { title: "Faturamento" } }, { properties: { title: "Detalhamento" } }] }) });
  const id = String(created.spreadsheetId), url = String(created.spreadsheetUrl);
  const createdSheets = (created.sheets as Array<{ properties?: { sheetId?: number; title?: string } }> | undefined) ?? [];
  const invoiceSheetId = createdSheets.find(sheet => sheet.properties?.title === "Faturamento")?.properties?.sheetId;
  const detailSheetId = createdSheets.find(sheet => sheet.properties?.title === "Detalhamento")?.properties?.sheetId;
  if (invoiceSheetId === undefined || detailSheetId === undefined) throw new Error("O Google não retornou as abas da planilha fiscal criada.");

  // Aba operacional para o Fiscal: um centro de custo por ativo, agrupado por filial e projeto.
  const grouped = new Map<string, FiscalItem[]>();
  for (const item of items) { const key = `${item.company_snapshot}\u0000${project(item.billing_unit_snapshot)}`; grouped.set(key, [...(grouped.get(key) ?? []), item]); }
  const invoiceRows: (string | number)[][] = [[title], []];
  const subtotalRows: number[] = [];
  for (const [key, group] of [...grouped].sort(([a], [b]) => a.localeCompare(b, "pt-BR"))) {
    const [company, projectCode] = key.split("\u0000");
    invoiceRows.push([`FILIAL: ${company}  |  PROJETO: ${projectCode}`], ["EMPRESA", "OBRA / DEPARTAMENTO", "CENTRO DE CUSTO", "ITEM", "VALOR UNITÁRIO", "TOTAL"]);
    const firstDataRow = invoiceRows.length + 1;
    for (const item of group) invoiceRows.push([company, project(item.billing_unit_snapshot), extractCostCenter(item.patrimony_snapshot) ? `CC ${extractCostCenter(item.patrimony_snapshot)}` : "", extractItem(item.model_snapshot) ? `Item ${extractItem(item.model_snapshot)}` : "", Number(item.final_amount), Number(item.final_amount)]);
    const lastDataRow = invoiceRows.length;
    invoiceRows.push(["", "", "", "", "TOTAL PROJETO:", `=SUM(F${firstDataRow}:F${lastDataRow})`], []);
    subtotalRows.push(invoiceRows.length - 1);
  }
  invoiceRows.push(["TOTAL GERAL", "", "", "", "", `=SUM(${subtotalRows.map(row => `F${row}`).join(",")})`]);
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/Faturamento!A1:F${invoiceRows.length}?valueInputOption=USER_ENTERED`, token, { method: "PUT", body: JSON.stringify({ values: invoiceRows }) });

  const detailHeaders = ["Filial", "Projeto", "Centro de custo", "Item", "Patrimônio", "Marca", "Modelo", "Colaborador", "Ativo", "Serial", "Data de entrega", "Dias cobrados", "Valor integral", "Valor proporcional", "Valor cobrado"];
  const detailRows = items.map(item => [item.company_snapshot, project(item.billing_unit_snapshot), extractCostCenter(item.patrimony_snapshot), extractItem(item.model_snapshot), extractPatrimony(item.patrimony_snapshot), item.manufacturer_snapshot ?? "", extractModel(item.model_snapshot), item.employee_snapshot ?? "", item.hostname_snapshot ?? "", item.serial_snapshot ?? "", formatBrazilDate(item.delivery_date_snapshot), item.billable_days, Number(item.monthly_price_snapshot), Number(item.proportional_amount), Number(item.final_amount)]);
  const detailEnd = detailRows.length + 2;
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/Detalhamento!A1:O${detailEnd + 1}?valueInputOption=USER_ENTERED`, token, { method: "PUT", body: JSON.stringify({ values: [[title], detailHeaders, ...detailRows, ["TOTAL", "", "", "", "", "", "", "", "", "", "", "", "", `=SUM(N3:N${detailEnd})`, `=SUM(O3:O${detailEnd})`]] }) });

  const fiscalHeaderRows = new Set<number>(); const fiscalTitleRows = new Set<number>(); const fiscalTotalRows = new Set<number>();
  invoiceRows.forEach((row, index) => {
    if (row.length === 1 && typeof row[0] === "string" && (row[0] === title || row[0].startsWith("FILIAL:"))) fiscalTitleRows.add(index);
    if (row[0] === "EMPRESA") fiscalHeaderRows.add(index);
    if (row[4] === "TOTAL PROJETO:" || row[0] === "TOTAL GERAL") fiscalTotalRows.add(index);
  });
  const requests: Record<string, unknown>[] = [
    { repeatCell: { range: { sheetId: invoiceSheetId, startRowIndex: 0, endRowIndex: invoiceRows.length, startColumnIndex: 0, endColumnIndex: 6 }, cell: { userEnteredFormat: { textFormat: { fontFamily: "Poppins" } } }, fields: "userEnteredFormat.textFormat.fontFamily" } },
    { repeatCell: { range: { sheetId: detailSheetId, startRowIndex: 0, endRowIndex: detailEnd + 1, startColumnIndex: 0, endColumnIndex: 15 }, cell: { userEnteredFormat: { textFormat: { fontFamily: "Poppins" } } }, fields: "userEnteredFormat.textFormat.fontFamily" } },
    { updateSheetProperties: { properties: { sheetId: invoiceSheetId, gridProperties: { frozenRowCount: 1 } }, fields: "gridProperties.frozenRowCount" } },
    { updateSheetProperties: { properties: { sheetId: detailSheetId, gridProperties: { frozenRowCount: 2 } }, fields: "gridProperties.frozenRowCount" } },
    { repeatCell: { range: { sheetId: invoiceSheetId, startRowIndex: 0, endRowIndex: invoiceRows.length, startColumnIndex: 4, endColumnIndex: 6 }, cell: { userEnteredFormat: { numberFormat: currencyFormat } }, fields: "userEnteredFormat.numberFormat" } },
    { repeatCell: { range: { sheetId: detailSheetId, startRowIndex: 2, startColumnIndex: 10, endColumnIndex: 11 }, cell: { userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd/MM/yyyy" } } }, fields: "userEnteredFormat.numberFormat" } },
    { repeatCell: { range: { sheetId: detailSheetId, startRowIndex: 2, startColumnIndex: 12, endColumnIndex: 15 }, cell: { userEnteredFormat: { numberFormat: currencyFormat } }, fields: "userEnteredFormat.numberFormat" } },
    { repeatCell: { range: { sheetId: detailSheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { backgroundColor: { red: .2, green: .2, blue: .2 }, horizontalAlignment: "CENTER", textFormat: { bold: true, fontSize: 14, foregroundColor: { red: 1, green: 1, blue: 1 } } } }, fields: "userEnteredFormat(backgroundColor,horizontalAlignment,textFormat)" } },
    { repeatCell: { range: { sheetId: detailSheetId, startRowIndex: 1, endRowIndex: 2 }, cell: { userEnteredFormat: { backgroundColor: { red: .9, green: .9, blue: .9 }, textFormat: { bold: true, foregroundColor: { red: .12, green: .12, blue: .12 } } } }, fields: "userEnteredFormat(backgroundColor,textFormat)" } },
    { repeatCell: { range: { sheetId: detailSheetId, startRowIndex: detailEnd, endRowIndex: detailEnd + 1 }, cell: { userEnteredFormat: { backgroundColor: { red: .82, green: .82, blue: .82 }, textFormat: { bold: true, foregroundColor: { red: .12, green: .12, blue: .12 } } } }, fields: "userEnteredFormat(backgroundColor,textFormat)" } },
    { autoResizeDimensions: { dimensions: { sheetId: invoiceSheetId, dimension: "COLUMNS", startIndex: 0, endIndex: 6 } } },
    { autoResizeDimensions: { dimensions: { sheetId: detailSheetId, dimension: "COLUMNS", startIndex: 0, endIndex: 15 } } },
    { updateBorders: { range: { sheetId: invoiceSheetId, startRowIndex: 0, endRowIndex: invoiceRows.length, startColumnIndex: 0, endColumnIndex: 6 }, top: { style: "SOLID", color: { red: .55, green: .55, blue: .55 } }, bottom: { style: "SOLID", color: { red: .55, green: .55, blue: .55 } }, left: { style: "SOLID", color: { red: .55, green: .55, blue: .55 } }, right: { style: "SOLID", color: { red: .55, green: .55, blue: .55 } }, innerHorizontal: { style: "SOLID", color: { red: .75, green: .75, blue: .75 } }, innerVertical: { style: "SOLID", color: { red: .75, green: .75, blue: .75 } } } },
    { updateBorders: { range: { sheetId: detailSheetId, startRowIndex: 1, endRowIndex: detailEnd + 1, startColumnIndex: 0, endColumnIndex: 15 }, top: { style: "SOLID", color: { red: .55, green: .55, blue: .55 } }, bottom: { style: "SOLID", color: { red: .55, green: .55, blue: .55 } }, left: { style: "SOLID", color: { red: .55, green: .55, blue: .55 } }, right: { style: "SOLID", color: { red: .55, green: .55, blue: .55 } }, innerHorizontal: { style: "SOLID", color: { red: .75, green: .75, blue: .75 } }, innerVertical: { style: "SOLID", color: { red: .75, green: .75, blue: .75 } } } },
  ];
  for (const row of fiscalTitleRows) requests.push({ mergeCells: { range: { sheetId: invoiceSheetId, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: 0, endColumnIndex: 6 }, mergeType: "MERGE_ALL" } }, { repeatCell: { range: { sheetId: invoiceSheetId, startRowIndex: row, endRowIndex: row + 1 }, cell: { userEnteredFormat: { backgroundColor: { red: .2, green: .2, blue: .2 }, horizontalAlignment: "CENTER", textFormat: { bold: true, fontSize: 14, foregroundColor: { red: 1, green: 1, blue: 1 } } } }, fields: "userEnteredFormat(backgroundColor,horizontalAlignment,textFormat)" } });
  for (const row of fiscalHeaderRows) requests.push({ repeatCell: { range: { sheetId: invoiceSheetId, startRowIndex: row, endRowIndex: row + 1 }, cell: { userEnteredFormat: { backgroundColor: { red: .9, green: .9, blue: .9 }, textFormat: { bold: true, foregroundColor: { red: .12, green: .12, blue: .12 } } } }, fields: "userEnteredFormat(backgroundColor,textFormat)" } });
  for (const row of fiscalTotalRows) requests.push({ repeatCell: { range: { sheetId: invoiceSheetId, startRowIndex: row, endRowIndex: row + 1 }, cell: { userEnteredFormat: { backgroundColor: { red: .82, green: .82, blue: .82 }, textFormat: { bold: true, foregroundColor: { red: .12, green: .12, blue: .12 } } } }, fields: "userEnteredFormat(backgroundColor,textFormat)" } });
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`, token, { method: "POST", body: JSON.stringify({ requests }) });
  await shareGoogleReadOnly(id, token, input.recipients);
  const saved = await admin.from("fiscal_google_sheets").insert({ fiscal_batch_id: input.batchId, spreadsheet_id: id, spreadsheet_url: url, title, created_by: input.actorId });
  if (saved.error) throw new Error("Planilha fiscal criada, mas não foi possível salvar o link.");
  return { id, url };
}
