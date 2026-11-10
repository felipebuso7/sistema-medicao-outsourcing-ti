import Link from "next/link";
import { formatBrl } from "@/features/pricing/domain/pricing";
import { createClient } from "@/lib/supabase/server";
import { DiscardPeriodButton } from "@/components/billing/discard-period-button";
import { CancelBillingForm } from "@/components/billing/cancel-billing-form";
import { HideCancelledBillingButton } from "@/components/billing/hide-cancelled-billing-button";
import { SendAllBillingsButton } from "@/components/billing/send-all-billings-button";
import { ScheduleAllBillingsForm } from "@/components/billing/schedule-all-billings-form";
import { ForceFiscalButton } from "@/components/billing/force-fiscal-button";
import { FiscalPreviewButton } from "@/components/fiscal/fiscal-preview-button";
import { resolveCompanyBillingCycle } from "@/features/billing/domain/company-billing-cycle";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { BillingStatusChip } from "@/components/billing/billing-status-chip";

type Relation<T> = T | T[] | null;
type Billing = {
  id: string; billing_number: string; version: number; status: string;
  base_amount: number | string; debits_amount: number | string;
  credits_amount: number | string; discount_amount: number | string; final_amount: number | string;
  companies: Relation<{ name: string }>;
  billing_units: Relation<{ name: string }>;
  billing_periods: Relation<{ id: string; reference_year: number; reference_month: number }>;
};
type Period = { id: string; reference_year: number; reference_month: number; start_date: string; end_date: string; status: string; company_id: string | null; companies: Relation<{ name: string }> };
function related<T>(value: Relation<T>): T | null { return Array.isArray(value) ? value[0] ?? null : value; }

function nextAction(status: string) {
  if (status === "CALCULATED") return "Gerar PDF e preparar envio";
  if (status === "READY") return "Enviar Boletim de Medição";
  if (status === "SENT") return "Acompanhar ou pausar para correção";
  if (status === "CONTESTED") return "Corrigir BM pausado";
  if (status === "APPROVED") return "Disponível no Fiscal";
  if (status === "INVOICED") return "Consultar BM faturado";
  return "Abrir boletim";
}
const canDiscardBilling = (status: string) => ["CALCULATED", "READY", "SCHEDULED", "SENT", "CONTESTED"].includes(status);

export default async function BillingHistoryPage({ searchParams }: { searchParams: Promise<{ competencia?: string; periodId?: string }> }) {
  const params = await searchParams;
  const currentCompetence = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date());
  const competence = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.competencia ?? "") ? params.competencia! : currentCompetence;
  const periodId = /^[0-9a-f-]{36}$/i.test(params.periodId ?? "") ? params.periodId! : null;
  const client = await createClient();
  const [referenceYear, referenceMonth] = competence.split("-").map(Number);
  let periodQuery = client.from("billing_periods").select("id,reference_year,reference_month,start_date,end_date,status,company_id,companies(name)").neq("status", "CANCELLED");
  periodQuery = periodId ? periodQuery.eq("id", periodId) : periodQuery.eq("reference_year", referenceYear).eq("reference_month", referenceMonth);
  const { data: periodData } = await periodQuery.order("start_date", { ascending: false });
  const periodIds = (periodData ?? []).map(period => period.id);
  const [{ data, error }, { data: hiddenData }, { data: cycleData }] = await Promise.all([
    periodIds.length ? client.from("billings").select("id,billing_number,version,status,base_amount,debits_amount,credits_amount,discount_amount,final_amount,companies(name),billing_units(name),billing_periods(id,reference_year,reference_month)").in("billing_period_id", periodIds).order("created_at", { ascending: false }).order("id", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    client.from("billing_display_exclusions").select("billing_id"),
    client.from("company_billing_cycles").select("company_id,cycle_start_day,scheduled_send_day,scheduled_send_month_offset,contestation_hours").eq("enabled", true),
  ]);
  const hidden=new Set((hiddenData??[]).map(row=>row.billing_id));const allBillings = ((data ?? []) as unknown as Billing[]).filter(billing=>!hidden.has(billing.id));
  const billings = periodId ? allBillings.filter((billing) => related(billing.billing_periods)?.id === periodId) : allBillings;
  const periods = (periodData ?? []) as Period[];
  const statusCount = (status: string) => billings.filter((billing) => billing.status === status).length;
  const pendingCount = statusCount("CALCULATED") + statusCount("READY");
  const awaitingCount = statusCount("SENT");
  const correctionCount = statusCount("CONTESTED");
  const fiscalCount = statusCount("APPROVED");
  const selectedPeriod = periodId ? periods.find(period => period.id === periodId) ?? null : periods.find(period => !period.company_id) ?? null;
  const selectedCycle = selectedPeriod?.company_id ? (cycleData ?? []).find(cycle => cycle.company_id === selectedPeriod.company_id) ?? null : null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const tomorrow = new Date(`${today}T00:00:00Z`); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const schedulePreview = selectedPeriod && selectedCycle ? resolveCompanyBillingCycle(selectedPeriod.end_date, { cycleStartDay: selectedCycle.cycle_start_day, scheduledSendDay: selectedCycle.scheduled_send_day, scheduledSendMonthOffset: selectedCycle.scheduled_send_month_offset as 0 | 1, contestationHours: selectedCycle.contestation_hours }) : null;
  const suggestedScheduleDate = schedulePreview && schedulePreview.scheduledSendDate > today ? schedulePreview.scheduledSendDate : tomorrow.toISOString().slice(0, 10);
  const forceFiscalEligible = Boolean(selectedPeriod && awaitingCount > 0 && pendingCount === 0 && correctionCount === 0 && billings.filter(billing => billing.status !== "CANCELLED").every(billing => ["SENT", "APPROVED"].includes(billing.status)));
  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHeader eyebrow="Boletim de medição" title={selectedPeriod ? `Central do fechamento · ${String(selectedPeriod.reference_month).padStart(2,"0")}/${selectedPeriod.reference_year}${selectedPeriod.company_id ? ` · ${related(selectedPeriod.companies)?.name ?? "Empresa"}` : ""}` : "Boletins de medição"} description={selectedPeriod ? "Acompanhe a próxima ação de cada departamento e preserve o histórico do fechamento." : "Boletins da competência selecionada, com empresa e departamento."} context={`Competência ${competence.split("-").reverse().join("/")}`} action={<div className="flex flex-wrap items-end gap-2"><form className="flex min-h-11 items-end gap-2 rounded-lg border bg-white p-2"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Competência<input name="competencia" type="month" defaultValue={competence} className="mt-1 block rounded border px-2 py-1.5 text-sm font-medium text-slate-800"/></label><button className="min-h-11 rounded bg-[#ef762f] px-3 py-2 text-xs font-bold text-white">Filtrar</button></form><Link href="/cobrancas/gerar" className="inline-flex min-h-11 items-center rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white">Iniciar novo fechamento</Link></div>}/>
    {selectedPeriod && pendingCount ? <section className="flex flex-wrap items-end justify-end gap-3 rounded-xl border bg-white p-4"><div className="mr-auto"><strong className="text-sm text-[#0c2c3d]">Envio dos BMs pendentes</strong><p className="mt-1 text-xs text-slate-500">O envio imediato é manual. Para empresas com agenda individual, você também pode deixar todos os BMs programados para 09h (Brasília).</p></div><SendAllBillingsButton competence={competence ?? undefined} periodId={selectedPeriod.company_id ? selectedPeriod.id : undefined} count={pendingCount}/>{selectedPeriod.company_id && selectedCycle ? <ScheduleAllBillingsForm periodId={selectedPeriod.id} count={pendingCount} suggestedDate={suggestedScheduleDate}/> : null}</section> : null}
    <section className="rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm text-blue-950">
      <h3 className="font-bold">Fluxo mensal persistente</h3>
      <p className="mt-2">1. Iniciar e calcular · 2. Gerar e salvar · 3. Gerar PDF e enviar · 4. Corrigir e reenviar, se necessário · 5. Após 72 horas do último envio real, liberar para o Fiscal — ou dispensar o prazo em lote, mediante confirmação · 6. Enviar o consolidado e encerrar a competência.</p>
      <p className="mt-2 text-xs">Cada BM salvo permanece nesta tela. A segunda via e a correção reiniciam o prazo de 72 horas.</p>
    </section>
    {selectedPeriod ? <section className="rounded-xl border bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><h3 className="font-bold">Situação por departamento</h3><p className="mt-1 text-sm text-slate-500">Cada BM é independente: uma contestação pausa somente o departamento correspondente, sem bloquear os demais.</p><p className="mt-1 text-xs text-slate-400">Primeiro gere/atualize os dados congelados; depois abra a prévia fiscal para conferir o e-mail, as obras e os ativos.</p></div><div className="flex flex-wrap gap-2"><Link href={periodId ? `/cobrancas?periodId=${periodId}` : `/cobrancas?competencia=${competence}`} className="rounded-lg border px-3 py-2 text-xs font-bold text-[#0c2c3d]">Voltar à prévia</Link><FiscalPreviewButton periodId={selectedPeriod.id} stale={false}/>{forceFiscalEligible ? <ForceFiscalButton periodId={selectedPeriod.id} count={awaitingCount}/> : null}{(fiscalCount || awaitingCount) ? <Link href={selectedPeriod.company_id ? `/fiscal?periodId=${selectedPeriod.id}` : `/fiscal?competence=${competence}`} className="rounded-lg bg-[#0c2c3d] px-3 py-2 text-xs font-bold text-white">Abrir tela da prévia fiscal</Link> : null}</div></div><div className="mt-4 grid gap-3 sm:grid-cols-4">{[["Pendente de emissão/envio", pendingCount, "Gere o PDF e envie o BM."], ["Aguardando 72 horas", awaitingCount, "Pode pausar para correção se houver contestação."], ["Liberado ao Fiscal", fiscalCount, "Pronto para entrar no lote fiscal."], ["Pausado para correção", correctionCount, "Recalcule e reenvie apenas este departamento."]].map(([label, count, detail]) => <article className="rounded-lg border bg-slate-50 p-4" key={String(label)}><strong className="block text-2xl text-[#0c2c3d]">{count}</strong><span className="mt-1 block text-xs font-bold">{label}</span><p className="mt-1 text-xs text-slate-500">{detail}</p></article>)}</div>{!billings.length ? <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Ainda não há BMs salvos neste período. Volte à prévia, resolva as pendências bloqueadoras e use “Gerar BMs por departamento”.</p> : null}</section> : null}
    {periods.length ? <section className="rounded-xl border bg-white p-5"><h3 className="font-bold">Fechamentos iniciados</h3><div className="mt-3 flex flex-wrap gap-2">{periods.map(period => { const periodCompetence = `${period.reference_year}-${String(period.reference_month).padStart(2,"0")}`; const periodBillings = allBillings.filter(b => related(b.billing_periods)?.id === period.id); const count = periodBillings.length; const onlyBilling = periodBillings.length === 1 ? periodBillings[0] : null; const href = period.company_id ? `/cobrancas/historico?periodId=${period.id}` : `/cobrancas/historico?competencia=${periodCompetence}`; const companyName = related(period.companies)?.name; return <div key={period.id} className="flex items-center rounded-lg border bg-slate-50"><Link href={href} className="px-4 py-3 text-xs"><strong>{String(period.reference_month).padStart(2,"0")}/{period.reference_year}{companyName ? ` · ${companyName}` : ""}</strong><span className="ml-2 text-slate-500">{period.status} · {count} BM(s)</span><span className="ml-3 font-bold text-[#0c2c3d] underline">Abrir central</span></Link>{!period.company_id ? <DiscardPeriodButton competence={periodCompetence} billingCount={count} status={period.status}/> : null}{onlyBilling ? <span className="mr-2"><CancelBillingForm id={onlyBilling.id} enabled={canDiscardBilling(onlyBilling.status)} compact defaultReason="BM descartado pelo usuário antes da conclusão do fechamento."/></span> : null}</div>; })}</div></section> : null}
    {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900">Não foi possível consultar os boletins. Atualize a página para tentar novamente.</p> :
      <section className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-3">Número do BM</th><th className="hidden px-3 py-3 2xl:table-cell">Versão</th><th className="hidden px-3 py-3 xl:table-cell">Competência</th><th className="hidden px-3 py-3 lg:table-cell">Empresa</th><th className="hidden px-3 py-3 md:table-cell">Departamento</th><th className="hidden px-3 py-3 xl:table-cell">Base</th><th className="hidden px-3 py-3 2xl:table-cell">Débitos</th><th className="hidden px-3 py-3 2xl:table-cell">Créditos/Desc.</th><th className="hidden px-3 py-3 xl:table-cell">Total</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Próxima ação</th><th className="sticky right-0 z-10 w-14 bg-slate-50 px-2 py-3 text-center shadow-[-4px_0_6px_-5px_rgba(15,23,42,0.45)]">Excluir</th></tr></thead>
          <tbody>{billings.map(billing => {
            const period = related(billing.billing_periods);
            return <tr key={billing.id} className="border-t">
              <td className="break-words px-3 py-3"><Link className="font-bold text-[#0c2c3d] underline" href={`/cobrancas/${billing.id}`}>{billing.billing_number}</Link></td>
              <td className="hidden px-3 py-3 2xl:table-cell">{billing.version}</td>
              <td className="hidden px-3 py-3 xl:table-cell">{period ? `${String(period.reference_month).padStart(2, "0")}/${period.reference_year}` : "—"}</td>
              <td className="hidden break-words px-3 py-3 lg:table-cell">{related(billing.companies)?.name ?? "—"}</td>
              <td className="hidden break-words px-3 py-3 md:table-cell">{related(billing.billing_units)?.name ?? "—"}</td>
              <td className="hidden px-3 py-3 xl:table-cell">{formatBrl(Number(billing.base_amount))}</td>
              <td className="hidden px-3 py-3 2xl:table-cell">{formatBrl(Number(billing.debits_amount))}</td>
              <td className="hidden px-3 py-3 2xl:table-cell">{formatBrl(Number(billing.credits_amount) + Number(billing.discount_amount))}</td>
              <td className="hidden px-3 py-3 font-bold xl:table-cell">{formatBrl(Number(billing.final_amount))}</td>
              <td className="break-words px-3 py-3"><BillingStatusChip status={billing.status}/></td>
              <td className="px-3 py-3"><Link className="inline-block max-w-full rounded-lg bg-[#0c2c3d] px-3 py-2 text-center text-xs font-bold leading-4 text-white" href={billing.status === "APPROVED" ? "/fiscal" : `/cobrancas/${billing.id}`}>{nextAction(billing.status)}</Link></td>
              <td className="sticky right-0 z-10 bg-white px-2 py-3 text-center shadow-[-4px_0_6px_-5px_rgba(15,23,42,0.45)]"><span className="inline-flex">{billing.status==="CANCELLED"?<HideCancelledBillingButton id={billing.id}/>:<CancelBillingForm id={billing.id} enabled={canDiscardBilling(billing.status)} compact defaultReason="BM descartado pelo usuário antes da conclusão do fechamento."/>}</span></td>
            </tr>;
          })}{!billings.length && <tr><td colSpan={12}><EmptyState title="Nenhum boletim de medição gerado" description="Selecione outra competência ou volte à prévia para gerar os BMs deste período." /></td></tr>}</tbody>
        </table>
      </section>}
  </div>;
}
