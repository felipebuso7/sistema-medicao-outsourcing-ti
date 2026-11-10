import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptGoogleRefreshToken, getGoogleOAuthConfig, isGoogleOAuthConfigured } from "@/lib/google/oauth";
import { extractCostCenter, extractItem, extractModel, extractPatrimony, formatBrazilDate } from "@/lib/google/asset-field-format";

type BillingItem = { employee_snapshot:string|null; hostname_snapshot:string|null; serial_snapshot:string|null; asset_type_snapshot:string; manufacturer_snapshot:string|null; model_snapshot:string|null; patrimony_snapshot:string|null; delivery_date_snapshot:string; billable_days:number; monthly_price_snapshot:string|number; proportional_amount:string|number; final_amount:string|number };
type Billing = { billing_number:string; companies:{name:string}|{name:string}[]|null; billing_units:{name:string}|{name:string}[]|null; billing_periods:{reference_year:number;reference_month:number}|{reference_year:number;reference_month:number}[]|null };
const related=<T,>(value:T|T[]|null)=>Array.isArray(value)?value[0]:value;

export class GoogleSheetsDeliveryError extends Error {
  constructor(readonly kind: "CONNECTION" | "SHEETS_API" | "DRIVE_API" | "SHARING" | "GOOGLE", message: string) {
    super(message);
    this.name = "GoogleSheetsDeliveryError";
  }
}

function googleError(kind: GoogleSheetsDeliveryError["kind"], message: string) {
  return new GoogleSheetsDeliveryError(kind, message);
}

export function googleSheetDeliveryMessage(error: unknown) {
  if (error instanceof GoogleSheetsDeliveryError) return error.message;
  return "Não foi possível criar a planilha Google deste BM. O e-mail não foi enviado para evitar uma comunicação incompleta. Teste a conexão Google em Administração e tente novamente.";
}

export async function isGoogleSheetsDeliveryReady(){
  if(!isGoogleOAuthConfigured())return false;
  const connection=await createAdminClient().from("google_oauth_connections").select("id").eq("provider","GOOGLE_WORKSPACE").maybeSingle();
  return Boolean(connection.data);
}

export async function googleAccessToken(){
  const admin=createAdminClient();const connection=await admin.from("google_oauth_connections").select("refresh_token_encrypted").eq("provider","GOOGLE_WORKSPACE").maybeSingle();
  if(!connection.data)throw googleError("CONNECTION", "Nenhuma conta Google está conectada. Conecte a conta corporativa em Administração.");
  let refreshToken: string;
  try { refreshToken=decryptGoogleRefreshToken(connection.data.refresh_token_encrypted); }
  catch { throw googleError("CONNECTION", "A credencial Google salva não pode ser lida. Reconecte a conta corporativa em Administração."); }
  const config=getGoogleOAuthConfig();const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,refresh_token:refreshToken,grant_type:"refresh_token"}),cache:"no-store"});
  const payload=await response.json() as {access_token?:string;error?:string;error_description?:string};
  if(!response.ok||!payload.access_token){
    const expired=payload.error==="invalid_grant";
    throw googleError("CONNECTION", expired ? "A autorização Google expirou ou foi revogada. Reconecte a conta corporativa em Administração." : "O Google recusou a atualização da conexão. Teste a conexão em Administração e, se necessário, reconecte a conta corporativa.");
  }
  return payload.access_token;
}
export async function testGoogleSheetsWriteAccess() {
  const token = await googleAccessToken();
  const created = await googleFetch("https://sheets.googleapis.com/v4/spreadsheets", token, { method: "POST", body: JSON.stringify({ properties: { title: `[OneFlow] Teste de conexão ${Date.now()}` } }) });
  const spreadsheetId = String(created.spreadsheetId ?? "");
  if (!spreadsheetId) throw googleError("SHEETS_API", "O Google não retornou o identificador da planilha de teste.");
  try {
    await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/A1?valueInputOption=USER_ENTERED`, token, { method: "PUT", body: JSON.stringify({ values: [["OneFlow"]] }) });
  } finally {
    await googleFetch(`https://www.googleapis.com/drive/v3/files/${spreadsheetId}`, token, { method: "DELETE" });
  }
}
export async function deleteGoogleSpreadsheet(spreadsheetId: string, token: string) {
  await googleFetch(`https://www.googleapis.com/drive/v3/files/${spreadsheetId}`, token, { method: "DELETE" });
}
export async function googleFetch(url:string, token:string, init:RequestInit={}){
  const method = (init.method ?? "GET").toUpperCase();
  const retryable = ["GET", "HEAD", "PUT", "PATCH", "DELETE"].includes(method);
  let response: Response | null = null;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < (retryable ? 3 : 1); attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20_000);
      try {
        response = await fetch(url,{...init,signal:controller.signal,headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json",...init.headers},cache:"no-store"});
      } finally {
        clearTimeout(timeout);
      }
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      lastError = error;
    }
    if (retryable && attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
  }
  if (!response) throw googleError("GOOGLE", `Não foi possível conectar ao Google${retryable ? " após 3 tentativas" : ""}${lastError instanceof Error ? `: ${lastError.message.slice(0,160)}` : "."}`);
  const raw=await response.text();
  if(!response.ok){
    let detail="";
    try{const payload=JSON.parse(raw) as {error?:{message?:string}};detail=payload.error?.message??"";}catch{detail=raw;}
    const endpoint=new URL(url).pathname;
    const detailLower=detail.toLowerCase();
    if(/has not been used|disabled|accessnotconfigured|serviceusage/i.test(detailLower)){
      const kind=endpoint.includes("sheets.googleapis.com") ? "SHEETS_API" : "DRIVE_API";
      const api=kind==="SHEETS_API" ? "Google Sheets API" : "Google Drive API";
      throw googleError(kind, `A ${api} está desativada no projeto Google conectado. Ative-a no Google Cloud Console e tente novamente.`);
    }
    if(endpoint.includes("/permissions") && (response.status===403 || /sharing|share|domain|organization|policy|permission/i.test(detailLower))){
      throw googleError("SHARING", "A política do Google Workspace bloqueou o compartilhamento da planilha. Libere o compartilhamento externo/leitura para os destinatários ou use contas do mesmo domínio.");
    }
    throw googleError("GOOGLE", `O Google recusou a operação ${endpoint} (HTTP ${response.status})${detail?`: ${detail.slice(0,240)}`:"."}`);
  }
  return raw?JSON.parse(raw) as Record<string,unknown>:{};
}
export async function shareGoogleReadOnly(spreadsheetId:string,token:string,recipients:string[]){
  const emails=[...new Set(recipients.map(value=>value.trim().toLowerCase()).filter(Boolean))];
  const existing=await googleFetch(`https://www.googleapis.com/drive/v3/files/${spreadsheetId}/permissions?fields=permissions(id,emailAddress,role,type)`,token);
  const permissions=(existing.permissions as {id?:string;emailAddress?:string;role?:string;type?:string}[]|undefined)??[];
  const granted=new Set(permissions.map(permission=>permission.emailAddress?.toLowerCase()).filter(Boolean));
  for(const email of emails){
    if(granted.has(email))continue;
    await googleFetch(`https://www.googleapis.com/drive/v3/files/${spreadsheetId}/permissions?sendNotificationEmail=false`,token,{method:"POST",body:JSON.stringify({type:"user",role:"reader",emailAddress:email})});
  }
}

async function billingDetailSheetId(spreadsheetId: string, token: string) {
  const metadata = await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title,sheetType,gridProperties),sheets(data.rowData.values.effectiveValue)`, token);
  const sheets = (metadata.sheets as Array<{ properties?: { sheetId?: number; title?: string; sheetType?: string; gridProperties?: unknown } }> | undefined) ?? [];
  const detail = sheets.find((sheet) => sheet.properties?.title === "Detalhamento" && sheet.properties.sheetType === "GRID");
  if (detail?.properties?.sheetId === undefined || !detail.properties.gridProperties) throw googleError("GOOGLE", "A planilha do BM foi criada sem uma aba de detalhamento compatível para formatação.");
  return detail.properties.sheetId;
}

async function formatBillingGoogleSheet(spreadsheetId: string, token: string, rowCount: number) {
  if (rowCount < 3) throw new Error("A planilha do BM não possui linhas suficientes para formatação.");
  const sheetId = await billingDetailSheetId(spreadsheetId, token);
  const lastRowIndex = rowCount - 1;
  const requests = [
    { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: rowCount, startColumnIndex: 0, endColumnIndex: 16 }, cell: { userEnteredFormat: { textFormat: { fontFamily: "Poppins" } } }, fields: "userEnteredFormat.textFormat.fontFamily" } },
    { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 16 }, cell: { userEnteredFormat: { backgroundColor: { red: .2, green: .2, blue: .2 }, horizontalAlignment: "CENTER", textFormat: { fontFamily: "Poppins", bold: true, fontSize: 14, foregroundColor: { red: 1, green: 1, blue: 1 } } } }, fields: "userEnteredFormat(backgroundColor,horizontalAlignment,textFormat)" } },
    { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 16 }, cell: { userEnteredFormat: { backgroundColor: { red: .9, green: .9, blue: .9 }, textFormat: { fontFamily: "Poppins", bold: true, foregroundColor: { red: .12, green: .12, blue: .12 } } } }, fields: "userEnteredFormat(backgroundColor,textFormat)" } },
    { repeatCell: { range: { sheetId, startRowIndex: lastRowIndex, endRowIndex: rowCount, startColumnIndex: 0, endColumnIndex: 16 }, cell: { userEnteredFormat: { backgroundColor: { red: .82, green: .82, blue: .82 }, textFormat: { fontFamily: "Poppins", bold: true, foregroundColor: { red: .12, green: .12, blue: .12 } } } }, fields: "userEnteredFormat(backgroundColor,textFormat)" } },
    { repeatCell: { range: { sheetId, startRowIndex: 2, endRowIndex: rowCount, startColumnIndex: 10, endColumnIndex: 12 }, cell: { userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern: "R$ #,##0.00" } } }, fields: "userEnteredFormat.numberFormat" } },
    { repeatCell: { range: { sheetId, startRowIndex: 2, endRowIndex: rowCount, startColumnIndex: 12, endColumnIndex: 13 }, cell: { userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd/MM/yyyy" } } }, fields: "userEnteredFormat.numberFormat" } },
    { repeatCell: { range: { sheetId, startRowIndex: 2, endRowIndex: rowCount, startColumnIndex: 15, endColumnIndex: 16 }, cell: { userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern: "R$ #,##0.00" } } }, fields: "userEnteredFormat.numberFormat" } },
    { updateBorders: { range: { sheetId, startRowIndex: 0, endRowIndex: rowCount, startColumnIndex: 0, endColumnIndex: 16 }, top: { style: "SOLID", color: { red: .45, green: .45, blue: .45 } }, bottom: { style: "SOLID", color: { red: .45, green: .45, blue: .45 } }, left: { style: "SOLID", color: { red: .45, green: .45, blue: .45 } }, right: { style: "SOLID", color: { red: .45, green: .45, blue: .45 } }, innerHorizontal: { style: "SOLID", color: { red: .72, green: .72, blue: .72 } }, innerVertical: { style: "SOLID", color: { red: .72, green: .72, blue: .72 } } } },
    { autoResizeDimensions: { dimensions: { sheetId, dimension: "COLUMNS", startIndex: 0, endIndex: 16 } } },
    { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 2 } }, fields: "gridProperties.frozenRowCount" } },
  ];
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, token, { method: "POST", body: JSON.stringify({ requests }) });
}

export async function createOrGetBillingGoogleSheet(input:{billingId:string;actorId:string}){
  const admin=createAdminClient();const prior=await admin.from("billing_google_sheets").select("spreadsheet_url,spreadsheet_id").eq("billing_id",input.billingId).maybeSingle();
  if(prior.data){const token=await googleAccessToken();const existing=await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${prior.data.spreadsheet_id}/values/Detalhamento!A:P`,token);const rowCount=Array.isArray(existing.values)?existing.values.length:0;await formatBillingGoogleSheet(prior.data.spreadsheet_id,token,rowCount);return {url:prior.data.spreadsheet_url,id:prior.data.spreadsheet_id};}
  const [{data:billingRow},{data:items}]=await Promise.all([admin.from("billings").select("billing_number,companies(name),billing_units(name),billing_periods(reference_year,reference_month)").eq("id",input.billingId).maybeSingle(),admin.from("billing_items").select("employee_snapshot,hostname_snapshot,serial_snapshot,asset_type_snapshot,manufacturer_snapshot,model_snapshot,patrimony_snapshot,delivery_date_snapshot,billable_days,monthly_price_snapshot,proportional_amount,final_amount").eq("billing_id",input.billingId).order("employee_snapshot")]);
  if(!billingRow||!items?.length)throw new Error("BM sem itens para gerar a planilha.");const billing=billingRow as Billing;const company=related(billing.companies)?.name??"Empresa";const unit=related(billing.billing_units)?.name??"Departamento";const period=related(billing.billing_periods);if(!period)throw new Error("BM sem competência.");const token=await googleAccessToken();const title=`BM - ${company} - ${unit} - ${String(period.reference_month).padStart(2,"0")}-${period.reference_year}`;
  const created=await googleFetch("https://sheets.googleapis.com/v4/spreadsheets",token,{method:"POST",body:JSON.stringify({properties:{title,locale:"pt_BR"},sheets:[{properties:{title:"Detalhamento"}}]})});const spreadsheetId=String(created.spreadsheetId);const url=String(created.spreadsheetUrl);
  const headers=["Empresa","Departamento","Colaborador","Ativo","Serial","Centro de custo","Patrimônio","Marca","Modelo","Item","Valor integral","Valor proporcional","Data de entrega","Dias cobrados","Tipo de equipamento","Valor cobrado"];
  const rows=(items as BillingItem[]).map(item=>[company,unit,item.employee_snapshot??"",item.hostname_snapshot??"",item.serial_snapshot??"",extractCostCenter(item.patrimony_snapshot),extractPatrimony(item.patrimony_snapshot),item.manufacturer_snapshot??"",extractModel(item.model_snapshot),extractItem(item.model_snapshot),Number(item.monthly_price_snapshot),Number(item.proportional_amount),formatBrazilDate(item.delivery_date_snapshot),item.billable_days,item.asset_type_snapshot,Number(item.final_amount)]);
  const totalRow=["TOTAL","","","","","","","","","","",`=SUM(L3:L${rows.length+2})`,"","","",`=SUM(P3:P${rows.length+2})`];
  try {
    await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Detalhamento!A1:P${rows.length+3}?valueInputOption=USER_ENTERED`,token,{method:"PUT",body:JSON.stringify({values:[[title],headers,...rows,totalRow]})});
    await formatBillingGoogleSheet(spreadsheetId,token,rows.length+3);
    const saved=await admin.from("billing_google_sheets").insert({billing_id:input.billingId,spreadsheet_id:spreadsheetId,spreadsheet_url:url,title,created_by:input.actorId});
    if(saved.error) throw new Error("Planilha criada, mas não foi possível registrar o link no BM.");
  } catch (error) {
    try { await deleteGoogleSpreadsheet(spreadsheetId,token); } catch { /* limpeza compensatória é best-effort */ }
    throw error;
  }
  return {url,id:spreadsheetId};
}
