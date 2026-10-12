import { AlertTriangle, Calculator, CalendarDays, Search } from "lucide-react";
import { calculateContractTerminationTimeline } from "@/features/contracts/domain/contract-termination-timeline";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { saveTerminationTimeline } from "./actions";

type Contract = { id: string; company_id: string; reference: string; started_at: string; ends_at: string; termination_rule: string; companies: { name: string } | null };
type Asset = { id: string; hostname: string | null; serial: string | null; patrimony: string | null; employee_name: string | null; delivered_at: string | null };
const clean = (value: string | string[] | undefined) => typeof value === "string" ? value.trim().slice(0, 120) : "";
const br = (value: string) => value.split("-").reverse().join("/");
function saoPauloToday() { const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()); const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ""; return `${get("year")}-${get("month")}-${get("day")}`; }

export default async function ContractTerminationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const contractId = clean(params.contrato); const assetId = clean(params.ativo); const returnDate = clean(params.devolucao) || saoPauloToday();
  const saved = clean(params.salvo); const notice = clean(params.erro);
  let contracts: Contract[] = []; let assets: Asset[] = [];
  if (hasSupabaseEnvironment()) {
    const supabase = await createClient();
    const result = await supabase.from("company_contracts").select("id,company_id,reference,started_at,ends_at,termination_rule,companies(name)").in("status", ["DRAFT", "ACTIVE"]).order("ends_at");
    contracts = (result.data ?? []) as unknown as Contract[];
    const selectedContract = contracts.find((contract) => contract.id === contractId);
    if (selectedContract) {
      const inventory = await supabase.from("assets").select("id,hostname,serial,patrimony,employee_name,delivered_at").eq("company_id", selectedContract.company_id).eq("enabled", true).order("employee_name").limit(500);
      assets = (inventory.data ?? []) as Asset[];
    }
  }
  const selectedContract = contracts.find((contract) => contract.id === contractId) ?? null;
  const selectedAsset = assets.find((asset) => asset.id === assetId) ?? null;
  let timeline: ReturnType<typeof calculateContractTerminationTimeline> | null = null; let error = "";
  if (selectedContract && selectedAsset) {
    try { timeline = calculateContractTerminationTimeline({ contractStartsAt: selectedContract.started_at, contractEndsAt: selectedContract.ends_at, deliveredAt: selectedAsset.delivered_at, proposedReturnAt: returnDate }); }
    catch (cause) { error = cause instanceof Error ? cause.message : "Não foi possível calcular a linha do tempo."; }
  }
  return <div className="mx-auto max-w-6xl space-y-6"><section><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Contratos</p><h2 className="mt-2 text-2xl font-bold">Simulador de rescisão por ativo</h2><p className="mt-1 text-sm text-slate-500">Confira a linha do tempo da devolução antes de definir uma multa. Esta tela não cria ajuste, cobrança ou documento fiscal.</p></section>
    <section className="rounded-xl border border-violet-200 bg-violet-50 p-5"><div className="flex items-start gap-3"><Calculator className="mt-0.5 h-5 w-5 text-violet-700"/><div><h3 className="font-bold text-violet-950">Apuração temporal, sem valor financeiro</h3><p className="mt-1 text-sm text-violet-900">A multa permanece em R$ 0,00 enquanto a fórmula e o arredondamento de mês parcial não forem homologados.</p></div></div></section>
    <form className="grid gap-4 rounded-xl border bg-white p-5 md:grid-cols-3"><label className="text-xs font-bold text-slate-600 md:col-span-2">Contrato<select name="contrato" defaultValue={contractId} required className="mt-1 block w-full rounded-lg border bg-white px-3 py-2.5 text-sm"><option value="" disabled>Selecione o contrato</option>{contracts.map((contract) => <option key={contract.id} value={contract.id}>{contract.companies?.name ?? "Empresa"} · {contract.reference} · até {br(contract.ends_at)}</option>)}</select></label><div className="flex items-end"><button className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white"><Search className="h-4 w-4"/>Buscar ativos</button></div>{selectedContract ? <><label className="text-xs font-bold text-slate-600 md:col-span-2">Ativo da empresa<select name="ativo" defaultValue={assetId} required className="mt-1 block w-full rounded-lg border bg-white px-3 py-2.5 text-sm"><option value="" disabled>Selecione o ativo</option>{assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.hostname ?? asset.serial ?? asset.patrimony ?? "Ativo sem identificação"} · {asset.employee_name ?? "Sem responsável"} · entrega: {asset.delivered_at ? br(asset.delivered_at) : "não informada"}</option>)}</select></label><label className="text-xs font-bold text-slate-600">Data prevista de devolução<input name="devolucao" type="date" required defaultValue={returnDate} className="mt-1 block w-full rounded-lg border px-3 py-2.5 text-sm"/></label><div className="md:col-span-3"><button className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-bold text-white"><CalendarDays className="h-4 w-4"/>Calcular linha do tempo</button></div></> : null}</form>
    {!contracts.length ? <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"><strong>Nenhum contrato em planejamento ou ativo.</strong><p className="mt-1">Cadastre a vigência da empresa em Cadastros para iniciar uma simulação.</p></section> : null}
    {notice || error ? <section className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><AlertTriangle className="h-5 w-5 shrink-0"/><div><strong>Simulação indisponível</strong><p className="mt-1">{notice || error}</p></div></section> : null}
    {saved ? <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"><strong>{saved}</strong></section> : null}
    {timeline && selectedAsset && selectedContract ? <section className="rounded-xl border bg-white p-5"><header><p className="text-xs font-bold uppercase tracking-[.18em] text-violet-700">Resultado temporal</p><h3 className="mt-1 text-lg font-bold">{selectedAsset.hostname ?? selectedAsset.serial ?? "Ativo"}</h3><p className="mt-1 text-xs text-slate-500">Devolução prevista: {br(returnDate)} · multa financeira ainda não calculada.</p></header><div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Dias totais do contrato" value={timeline.contractDays}/><Metric label="Dias antes da entrega" value={timeline.contractDaysBeforeDelivery}/><Metric label="Dias efetivos de uso" value={timeline.assetUsageDays}/><Metric label="Saldo após devolução" value={timeline.remainingContractDaysAtReturn}/></div><div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{timeline.returnAfterContractEnd ? "A devolução informada ocorre após o término do contrato; não há saldo contratual para multa." : "O saldo apresentado é temporal. A conversão em meses e valor dependerá da política comercial aprovada."}</div><form action={saveTerminationTimeline} className="mt-4 border-t pt-4"><input type="hidden" name="contractId" value={selectedContract.id}/><input type="hidden" name="assetId" value={selectedAsset.id}/><input type="hidden" name="returnDate" value={returnDate}/><button className="rounded-lg border border-violet-300 bg-violet-50 px-4 py-2.5 text-sm font-bold text-violet-900">Salvar prévia temporal (sem multa)</button><p className="mt-2 text-xs text-slate-500">O registro ficará como simulação auditável, com todos os valores financeiros em R$ 0,00.</p></form></section> : null}
  </div>;
}

function Metric({ label, value }: { label: string; value: number }) { return <article className="rounded-lg border bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-500">{label}</p><strong className="mt-2 block text-2xl text-[#0c2c3d]">{value}</strong><span className="text-xs text-slate-500">dias</span></article>; }
