import { randomUUID } from "node:crypto";
import { Download, Mail } from "lucide-react";
import Link from "next/link";
import { cancelFiscalBatch, closeFiscalPeriod, createFiscalBatch, generateFiscalDocument } from "./actions";
import { buildFiscalEmail } from "@/features/email/fiscal-email";
import { formatBrl } from "@/features/pricing/domain/pricing";
import { currentCompetence } from "@/lib/domain";
import { FiscalEmailForm } from "@/components/fiscal/fiscal-email-form";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { getEmailConfiguration } from "@/features/email/email-provider";
import { buildFiscalPreviewSnapshot, fiscalPreviewHash, type FiscalPreviewAdjustment, type FiscalPreviewAsset as FrozenFiscalPreviewAsset, type FiscalPreviewBilling } from "@/features/fiscal/fiscal-preview";
import { FiscalPreviewButton } from "@/components/fiscal/fiscal-preview-button";
import { extractCostCenter, extractItem, extractModel, extractPatrimony } from "@/lib/google/asset-field-format";
import { BulkRevertFiscalForm } from "@/components/fiscal/bulk-revert-fiscal-form";
import { BillingStatusChip } from "@/components/billing/billing-status-chip";
import { PageHeader } from "@/components/layout/page-header";

type FiscalRow = { id: string; billing_number: string; final_amount: string | number; companies: unknown; billing_units: unknown; billing_items: Array<{ count: number }> };
type Batch = { id: string; batch_number: string; status: string; billing_count: number; asset_count: number; final_amount: string | number; snapshot_hash: string; created_at: string };
type Document = { id: string; version: number; sha256: string; size_bytes: number; created_at: string };
type EmailLog = { id: string; to_addresses: string[]; status: string; provider: string; provider_message_id: string | null; sent_at: string | null; delivery_status: string | null; delivery_event_at: string | null };
type Closure = { id: string; billing_count: number; closed_at: string };
type BillingStatusRow = { status: string };
type PreviewRow = FiscalRow & { status:string; calculation_hash:string };
type Preview = { id:string; version:number; snapshot_hash:string; snapshot:unknown; billing_count:number; asset_count:number; final_amount:string|number; created_at:string };
type PreviewAsset = { billing_id:string; hostname_snapshot:string|null; serial_snapshot:string|null; employee_snapshot:string|null; patrimony_snapshot:string|null; model_snapshot:string|null; final_amount:string|number };
type PreviewAdjustment = { billing_id:string; type_snapshot:string; reason_snapshot:string; total_snapshot:string|number };

export default async function FiscalPage({ searchParams }: { searchParams: Promise<{ competence?: string; periodId?: string }> }) {
  const query = await searchParams;
  const competence = query.competence ?? currentCompetence();
  const requestedPeriodId = /^[0-9a-f-]{36}$/i.test(query.periodId ?? "") ? query.periodId! : null;
  let [referenceYear, referenceMonth] = competence.split("-").map(Number);
  let rows: FiscalRow[] = [], previewRows: PreviewRow[] = [], previewAssets: PreviewAsset[] = [], previewAdjustments: PreviewAdjustment[] = [], statusRows: BillingStatusRow[] = [], preview: Preview | null = null, periodId: string | null = null, periodStatus: string | null = null, periodCompanyName: string | null = null, batch: Batch | null = null, document: Document | null = null, pdfDocument: Document | null = null, closure: Closure | null = null, emailLogs: EmailLog[] = []; let fiscalTo: string[] = [], fiscalCc: string[] = [];

  if (hasSupabaseEnvironment()) {
    const client = await createClient();
    let periodQuery = client.from("billing_periods").select("id,status,reference_year,reference_month,company_id,companies(name)");
    periodQuery = requestedPeriodId ? periodQuery.eq("id", requestedPeriodId) : periodQuery.is("company_id", null).eq("reference_year", referenceYear).eq("reference_month", referenceMonth);
    const [{ data: period }, { data: recipients }] = await Promise.all([periodQuery.maybeSingle(), client.from("fiscal_email_settings").select("to_addresses,cc_addresses").eq("singleton", true).maybeSingle()]);
    fiscalTo = recipients?.to_addresses ?? []; fiscalCc = recipients?.cc_addresses ?? [];
    if (period) {
      periodId = period.id; periodStatus = period.status; referenceYear = period.reference_year; referenceMonth = period.reference_month;
      const company = Array.isArray(period.companies) ? period.companies[0] : period.companies;
      periodCompanyName = company?.name ?? null;
      const [bulletins, allBillings, batches, previews] = await Promise.all([
        client.from("billings").select("id,billing_number,final_amount,companies(name),billing_units(name),billing_items(count)").eq("billing_period_id", period.id).eq("status", "APPROVED").order("billing_number"),
        client.from("billings").select("id,billing_number,status,final_amount,calculation_hash,companies(name),billing_units(name),billing_items(count)").eq("billing_period_id", period.id).eq("is_active_version", true).neq("status", "CANCELLED").order("billing_number"),
        client.from("fiscal_batches").select("id,batch_number,status,billing_count,asset_count,final_amount,snapshot_hash,created_at").eq("billing_period_id", period.id).neq("status", "CANCELLED").maybeSingle(),
        client.from("fiscal_previews").select("id,version,snapshot_hash,snapshot,billing_count,asset_count,final_amount,created_at").eq("billing_period_id",period.id).eq("status","CURRENT").maybeSingle(),
      ]);
      rows = (bulletins.data ?? []) as unknown as FiscalRow[];
      previewRows = (allBillings.data ?? []) as unknown as PreviewRow[];
      statusRows = previewRows.map(row=>({status:row.status}));
      preview = previews.data;
      if(previewRows.length){const [assetsResult,adjustmentsResult]=await Promise.all([client.from("billing_items").select("billing_id,hostname_snapshot,serial_snapshot,employee_snapshot,patrimony_snapshot,model_snapshot,final_amount").in("billing_id",previewRows.map(row=>row.id)).order("employee_snapshot"),client.from("billing_applied_adjustments").select("billing_id,type_snapshot,reason_snapshot,total_snapshot").in("billing_id",previewRows.map(row=>row.id)).is("billing_item_id",null).is("released_at",null)]);previewAssets=(assetsResult.data??[]) as PreviewAsset[];previewAdjustments=(adjustmentsResult.data??[]) as PreviewAdjustment[];}
      batch = batches.data;
      if (batch) {
        const [documents, pdfDocuments, logs, closures] = await Promise.all([
          client.from("fiscal_documents").select("id,version,sha256,size_bytes,created_at").eq("fiscal_batch_id", batch.id).eq("document_type", "XLSX").eq("is_current", true).maybeSingle(),
          client.from("fiscal_documents").select("id,version,sha256,size_bytes,created_at").eq("fiscal_batch_id", batch.id).eq("document_type", "PDF").eq("is_current", true).maybeSingle(),
          client.from("fiscal_email_logs").select("id,to_addresses,status,provider,provider_message_id,sent_at,delivery_status,delivery_event_at").eq("fiscal_batch_id", batch.id).order("requested_at", { ascending: false }).limit(10),
          client.from("fiscal_period_closures").select("id,billing_count,closed_at").eq("fiscal_batch_id", batch.id).maybeSingle(),
        ]);
        document = documents.data; pdfDocument = pdfDocuments.data;
        emailLogs = (logs.data ?? []) as EmailLog[];
        closure = closures.data;
      }
    }
  }

  const finalized = Boolean(closure || periodStatus === "CLOSED");
  const finalRows: FiscalRow[] = finalized ? previewRows : rows;
  const total = finalized && batch ? Number(batch.final_amount) : rows.reduce((sum, row) => sum + Number(row.final_amount), 0);
  const assets = finalized && batch ? batch.asset_count : rows.reduce((sum, row) => sum + (row.billing_items?.[0]?.count ?? 0), 0);
  const email = batch ? buildFiscalEmail({ month: referenceMonth, year: referenceYear, assetCount: batch.asset_count, billingCount: batch.billing_count, finalAmount: Number(batch.final_amount) }) : null;
  const emailConfiguration = getEmailConfiguration();
  const statusCount = (status: string) => statusRows.filter(row => row.status === status).length;
  const awaiting = statusRows.length - statusCount("APPROVED") - statusCount("INVOICED");
  const previewBillings: FiscalPreviewBilling[] = previewRows.map(row=>{const company=(Array.isArray(row.companies)?row.companies[0]:row.companies) as {name?:string}|null;const unit=(Array.isArray(row.billing_units)?row.billing_units[0]:row.billing_units) as {name?:string}|null;return{id:row.id,billingNumber:row.billing_number,status:row.status,company:company?.name??"Empresa",billingUnit:unit?.name??"Departamento",assetCount:row.billing_items?.[0]?.count??0,finalAmount:Number(row.final_amount),calculationHash:row.calculation_hash};});
  const livePreviewAssets:FrozenFiscalPreviewAsset[]=previewAssets.map(asset=>({billingId:asset.billing_id,hostname:asset.hostname_snapshot,serial:asset.serial_snapshot,employee:asset.employee_snapshot,patrimony:asset.patrimony_snapshot,model:asset.model_snapshot,finalAmount:Number(asset.final_amount)}));
  const livePreviewAdjustments:FiscalPreviewAdjustment[]=previewAdjustments.map(adjustment=>({billingId:adjustment.billing_id,type:adjustment.type_snapshot,reason:adjustment.reason_snapshot,totalAmount:Number(adjustment.total_snapshot)}));
  const livePreview=buildFiscalPreviewSnapshot(previewBillings,livePreviewAssets,livePreviewAdjustments);const previewStale=Boolean(preview&&preview.snapshot_hash!==fiscalPreviewHash(livePreview));
  const frozenAssets=preview&&preview.snapshot&&typeof preview.snapshot==="object"&&Array.isArray((preview.snapshot as {assets?:unknown}).assets)?(preview.snapshot as {assets:FrozenFiscalPreviewAsset[]}).assets:[];
  const detailAssets=!previewStale&&frozenAssets.length?frozenAssets.map(asset=>({billing_id:asset.billingId,hostname_snapshot:asset.hostname,serial_snapshot:asset.serial,employee_snapshot:asset.employee,patrimony_snapshot:asset.patrimony,model_snapshot:asset.model,final_amount:asset.finalAmount})):previewAssets;

  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHeader eyebrow="Fiscal" title={`Consolidado fiscal${periodCompanyName ? ` · ${periodCompanyName}` : ""}`} description={periodCompanyName ? "Consolidação exclusiva da empresa, com PDF e planilha Google para faturamento." : "Consolidação imutável dos boletins aprovados, PDF e planilha Google para faturamento."} context={`Competência ${String(referenceMonth).padStart(2,"0")}/${referenceYear}`} action={requestedPeriodId ? <Link href="/fiscal" className="inline-flex min-h-11 items-center rounded-lg border border-[#0b334f] px-4 py-2 text-sm font-bold text-[#0b334f]">Consultar outra competência</Link> : <form className="flex min-h-11 gap-2"><input aria-label="Competência" className="min-h-11 rounded-lg border bg-white px-3 py-2 text-sm" name="competence" type="month" defaultValue={competence}/><button className="min-h-11 rounded-lg bg-[#0b334f] px-4 py-2 text-sm font-bold text-white">Consultar</button></form>}/>

    <section className="grid gap-4 sm:grid-cols-3">{[[finalized ? "Boletins faturados" : "Boletins aprovados", finalized && batch ? batch.billing_count : rows.length], ["Equipamentos", assets], ["Total geral", formatBrl(total)]].map(([label, value]) => <article className="rounded-xl border bg-white p-5" key={label}><span className="text-xs text-slate-500">{label}</span><strong className="mt-2 block text-2xl">{value}</strong></article>)}</section>

    {periodId&&previewRows.length&&!finalized?<section className={`rounded-xl border p-5 ${previewStale?"border-amber-200 bg-amber-50":"border-blue-200 bg-blue-50"}`}><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-wider text-[#ef762f]">Prévia de faturamento</p><h3 className="mt-1 text-lg font-bold text-[#0b334f]">Consolidado em lote antes do envio ao Fiscal</h3><p className="mt-1 text-xs text-slate-600">{preview?previewStale?"Há alterações nos BMs desde a última prévia. Atualize antes de enviar ao Fiscal.":`Versão ${preview.version} gerada em ${new Date(preview.created_at).toLocaleString("pt-BR")} com ativos congelados.`:"Gere a prévia para registrar a posição atual de todas as obras."}</p></div><FiscalPreviewButton periodId={periodId} stale={Boolean(preview&&previewStale)}/></div><div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-lg bg-white/70 p-3 text-xs"><span className="text-slate-500">BMs na prévia</span><strong className="mt-1 block text-lg">{livePreview.billingCount}</strong></div><div className="rounded-lg bg-white/70 p-3 text-xs"><span className="text-slate-500">Ativos apurados</span><strong className="mt-1 block text-lg">{livePreview.assetCount}</strong></div><div className="rounded-lg bg-white/70 p-3 text-xs"><span className="text-slate-500">Valor estimado</span><strong className="mt-1 block text-lg">{formatBrl(livePreview.finalAmount)}</strong></div></div><div className="mt-4 overflow-x-auto rounded-lg border bg-white"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-slate-100"><tr>{["BM","Empresa","Obra / departamento","Status","Ativos","Valor"].map(label=><th className="px-3 py-2 font-bold" key={label}>{label}</th>)}</tr></thead><tbody>{previewBillings.map(item=><tr className="border-t" key={item.id}><td className="px-3 py-2 font-bold"><Link className="underline" href={`/cobrancas/${item.id}`}>{item.billingNumber}</Link></td><td className="px-3 py-2">{item.company}</td><td className="px-3 py-2">{item.billingUnit}</td><td className="px-3 py-2"><BillingStatusChip status={item.status}/></td><td className="px-3 py-2">{item.assetCount}</td><td className="px-3 py-2 font-bold">{formatBrl(item.finalAmount)}</td></tr>)}</tbody></table></div><details className="mt-4 rounded-lg border bg-white p-4"><summary className="cursor-pointer text-sm font-bold text-[#0b334f]">Ver relação detalhada dos {detailAssets.length} ativos da prévia</summary><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[1100px] text-left text-xs"><thead className="bg-slate-100"><tr>{["Empresa","Obra / departamento","Ativo","Serial","Colaborador","Centro de custo","Patrimônio","Modelo","Item","Valor"].map(label=><th className="px-3 py-2 font-bold" key={label}>{label}</th>)}</tr></thead><tbody>{detailAssets.map((asset,index)=>{const billing=previewBillings.find(item=>item.id===asset.billing_id);return <tr className="border-t" key={`${asset.billing_id}-${asset.serial_snapshot??index}`}><td className="px-3 py-2">{billing?.company}</td><td className="px-3 py-2">{billing?.billingUnit}</td><td className="px-3 py-2">{asset.hostname_snapshot??"—"}</td><td className="px-3 py-2">{asset.serial_snapshot??"—"}</td><td className="px-3 py-2">{asset.employee_snapshot??"—"}</td><td className="px-3 py-2">{extractCostCenter(asset.patrimony_snapshot)||"—"}</td><td className="px-3 py-2">{extractPatrimony(asset.patrimony_snapshot)||"—"}</td><td className="px-3 py-2">{extractModel(asset.model_snapshot)||"—"}</td><td className="px-3 py-2">{extractItem(asset.model_snapshot)||"—"}</td><td className="px-3 py-2 font-bold">{formatBrl(asset.final_amount)}</td></tr>})}</tbody></table></div></details><p className="mt-3 text-xs text-slate-600">A prévia não envia e-mail. O envio fiscal permanece único e só deve ser feito após todos os BMs estarem prontos para faturamento.</p></section>:null}

    {periodId && !finalized && !rows.length && statusRows.length ? <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><h3 className="font-bold">O faturamento ainda não está liberado</h3><p className="mt-2">Há {statusRows.length} BM(s) nesta competência e {awaiting} ainda aguardando PDF, envio, correção ou liberação manual ao Fiscal.</p><div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded bg-white px-3 py-2">Calculados: {statusCount("CALCULATED")}</span><span className="rounded bg-white px-3 py-2">Prontos para envio: {statusCount("READY")}</span><span className="rounded bg-white px-3 py-2">Enviados/aguardando: {statusCount("SENT")}</span><span className="rounded bg-white px-3 py-2">Pausados para correção: {statusCount("CONTESTED")}</span></div><Link href="/cobrancas/historico" className="mt-4 inline-block rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-xs font-bold text-white">Voltar aos BMs e continuar</Link></section> : null}

    {!finalized && periodId && previewRows.length && !livePreview.reconciled ? <section className="rounded-xl border border-red-300 bg-red-50 p-5 text-sm text-red-950"><strong>Consolidação fiscal bloqueada por divergência.</strong><p className="mt-1">Ativos: {formatBrl(livePreview.assetTotal)} · Ajustes sem ativo: {formatBrl(livePreview.adjustmentTotal)} · BMs: {formatBrl(livePreview.finalAmount)}. Revise os ajustes antes de gerar o lote fiscal.</p></section> : null}
    {batch ? <section className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
      <div className="flex flex-wrap items-center justify-between gap-3"><span>{finalized ? <><strong>Faturamento final consolidado</strong><br/></> : null}<strong>{batch.batch_number}</strong> · {batch.status} · {batch.billing_count} boletins · {batch.asset_count} ativos · {formatBrl(batch.final_amount)}</span><div className="flex items-center gap-3"><span className="font-mono text-[10px]">SHA-256 {batch.snapshot_hash.slice(0, 16)}…</span>{!finalized && (batch.status === "DRAFT" || batch.status === "READY") ? <details className="relative"><summary className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-2 text-xs font-bold text-amber-800">Cancelar lote fiscal</summary><form action={cancelFiscalBatch} className="absolute right-0 z-10 mt-2 w-80 rounded-lg border bg-white p-3 shadow-lg"><input type="hidden" name="batchId" value={batch.id}/><label className="text-xs font-bold text-slate-700">Motivo do cancelamento<textarea name="reason" required minLength={10} maxLength={2000} className="mt-2 min-h-20 w-full rounded border p-2 text-xs" placeholder="Ex.: ajustes precisam ser corrigidos antes do envio"/></label><button className="mt-2 w-full rounded bg-amber-700 px-3 py-2 text-xs font-bold text-white">Confirmar cancelamento</button></form></details> : null}</div></div>
      <div className="flex flex-wrap gap-2">
        {batch.status === "DRAFT" || batch.status === "READY" ? <form action={generateFiscalDocument}><input type="hidden" name="batchId" value={batch.id}/><button className="rounded-lg bg-[#0b334f] px-4 py-2 text-xs font-bold text-white">{document ? "Gerar nova versão do faturamento consolidado" : "Gerar faturamento consolidado"}</button></form> : null}
        {document ? <a className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-4 py-2 text-xs font-bold" href={`/api/fiscal/${batch.id}/xlsx`}><Download className="h-4 w-4"/>Baixar XLSX v{document.version}</a> : null}
        {pdfDocument ? <a className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-4 py-2 text-xs font-bold" href={`/api/fiscal/${batch.id}/pdf`}><Download className="h-4 w-4"/>Baixar PDF v{pdfDocument.version}</a> : null}
      </div>
    </section> : periodId && rows.length && awaiting===0 && preview && !previewStale && livePreview.reconciled ? <form action={createFiscalBatch} className="flex items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50 p-5"><input type="hidden" name="periodId" value={periodId}/><input type="hidden" name="idempotencyKey" value={randomUUID()}/><p className="text-sm text-blue-950"><strong>Criar lote fiscal consolidado</strong><br/><span className="text-xs">Inclui todos os BMs ativos da competência em um único faturamento, a partir da prévia fiscal atual.</span></p><button className="rounded-lg bg-[#0b334f] px-4 py-2.5 text-sm font-bold text-white">Criar lote consolidado</button></form> : periodId && rows.length && awaiting===0 ? <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><strong>Prévia fiscal obrigatória.</strong><p className="mt-1">Após liberar/forçar os BMs, a prévia anterior fica desatualizada. Clique em <strong>Atualizar dados da prévia</strong> no painel acima; depois o botão <strong>Criar lote consolidado</strong> será liberado para gerar o envio ao Fiscal.</p>{periodId ? <div className="mt-3"><FiscalPreviewButton periodId={periodId} stale={Boolean(preview&&previewStale)}/></div> : null}</section> : periodId && rows.length ? <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><strong>Faturamento consolidado bloqueado.</strong><p className="mt-1">Há {awaiting} BM(s) ainda sem liberação fiscal. Libere ou corrija todos os departamentos antes de criar o lote único.</p><Link href="/cobrancas/historico" className="mt-3 inline-block font-bold underline">Ver pendências dos BMs</Link></section> : null}

    {batch?.status === "READY" && document && pdfDocument && email ? <section className="rounded-xl border bg-white p-5">
      <header className="mb-4 flex items-center gap-2"><Mail className="h-5 w-5 text-[#ef762f]"/><div><h3 className="font-bold">Enviar boletim ao fiscal</h3><p className="text-xs text-slate-500">O PDF consolidado será anexado e o link da planilha Google, em modo somente leitura, seguirá no corpo do e-mail.</p></div></header>
      {!emailConfiguration.ready ? <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><strong>Modo de simulação ativo:</strong> o envio será registrado, mas nenhum e-mail real sairá até um provedor ser configurado e testado.</p> : <p className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"><strong>Envio real ativo:</strong> {emailConfiguration.provider}. Confira os destinatários antes de continuar.</p>}
      <FiscalEmailForm batchId={batch.id} idempotencyKey={randomUUID()} subject={email.subject} body={email.body} to={fiscalTo.join(", ")} cc={fiscalCc.join(", ")}/>
    </section> : null}

    {batch?.status === "SENT" && !closure ? <section className="rounded-xl border border-blue-200 bg-blue-50 p-5">
      <h3 className="font-bold text-blue-950">Encerrar competência após liberação fiscal</h3>
      <p className="mt-1 text-xs leading-5 text-blue-900">Esta ação confere se todos os BMs ativos estão aprovados e pertencem ao lote enviado. Em seguida, marca os BMs como faturados e fecha a competência de forma auditável.</p>
      <form action={closeFiscalPeriod} className="mt-4 flex flex-wrap items-center justify-between gap-4"><input type="hidden" name="batchId" value={batch.id}/><input type="hidden" name="idempotencyKey" value={randomUUID()}/><label className="flex items-center gap-2 text-xs font-bold text-blue-950"><input type="checkbox" name="confirmation" value="CLOSE" required/>Confirmo o encerramento definitivo desta competência</label><button className="rounded-lg bg-[#0b334f] px-5 py-2.5 text-sm font-bold text-white">Encerrar competência</button></form>
    </section> : null}
    {closure ? <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950"><strong>Competência encerrada com rastreabilidade.</strong><p className="mt-1 text-xs">{closure.billing_count} BM(s) marcados como faturados em {new Date(closure.closed_at).toLocaleString("pt-BR")}.</p></section> : periodStatus === "CLOSED" ? <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950"><strong>Competência encerrada.</strong></section> : null}

    {emailLogs.length ? <section className="rounded-xl border bg-white p-5"><h3 className="mb-3 font-bold">Histórico de envio fiscal</h3><div className="space-y-2">{emailLogs.map((log) => <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs" key={log.id}><span><strong>{log.status}</strong> · {log.to_addresses.join(", ")} · {log.provider}{log.delivery_status ? <span className="ml-2 rounded bg-blue-100 px-2 py-1 font-bold text-blue-900">{deliveryLabel(log.delivery_status)}</span> : null}</span><span>{log.delivery_event_at || log.sent_at ? new Date(log.delivery_event_at ?? log.sent_at!).toLocaleString("pt-BR") : "Pendente"}</span></div>)}</div></section> : null}

    <BulkRevertFiscalForm readOnly={finalized} rows={finalRows.map(row => { const company = (Array.isArray(row.companies) ? row.companies[0] : row.companies) as { name?: string } | null, unit = (Array.isArray(row.billing_units) ? row.billing_units[0] : row.billing_units) as { name?: string } | null; return { id: row.id, number: row.billing_number, company: company?.name ?? "—", unit: unit?.name ?? "—", items: row.billing_items?.[0]?.count ?? 0, total: formatBrl(row.final_amount) }; })}/>
  </div>;
}

function deliveryLabel(value: string) {
  return ({ "email.sent": "Enviado", "email.delivered": "Entregue", "email.delivery_delayed": "Entrega atrasada", "email.bounced": "E-mail devolvido", "email.failed": "Falha na entrega", "email.complained": "Marcado como spam" } as Record<string, string>)[value] ?? value;
}
