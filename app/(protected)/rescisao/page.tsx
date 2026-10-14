import { AlertTriangle, Calculator, Search } from "lucide-react";
import Link from "next/link";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { TerminationAssetSelector } from "@/components/contracts/termination-asset-selector";

type Contract = { id: string; company_id: string; reference: string; started_at: string; ends_at: string; termination_rule: string; companies: { name: string } | null };
type Asset = { id: string; hostname: string | null; serial: string | null; patrimony: string | null; employee_name: string | null; delivered_at: string | null };
type SimulationItem = { serial_snapshot: string | null; hostname_snapshot: string | null; calculation_snapshot: { contractDays?: number; usageDays?: number; remainingContractDays?: number; contractDaysBeforeDelivery?: number; deliveredDuringContract?: boolean; returnAfterContractEnd?: boolean; financialCalculation?: string } | null };
type Simulation = { id: string; return_date: string; status: string; created_at: string; company_contracts: { reference: string } | null; companies: { name: string } | null; contract_termination_simulation_items: SimulationItem[] | null };
const clean = (value: string | string[] | undefined) => typeof value === "string" ? value.trim().slice(0, 120) : "";
const br = (value: string) => value.split("-").reverse().join("/");
function saoPauloToday() { const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()); const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ""; return `${get("year")}-${get("month")}-${get("day")}`; }

export default async function ContractTerminationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const contractId = clean(params.contrato); const returnDate = clean(params.devolucao) || saoPauloToday();
  const saved = clean(params.salvo); const notice = clean(params.erro); const simulationId = clean(params.simulacao);
  let contracts: Contract[] = []; let assets: Asset[] = []; let simulations: Simulation[] = [];
  if (hasSupabaseEnvironment()) {
    const supabase = await createClient();
    const [result, history] = await Promise.all([
      supabase.from("company_contracts").select("id,company_id,reference,started_at,ends_at,termination_rule,companies(name)").in("status", ["DRAFT", "ACTIVE"]).order("ends_at"),
      supabase.from("contract_termination_simulations").select("id,return_date,status,created_at,company_contracts(reference),companies(name),contract_termination_simulation_items(serial_snapshot,hostname_snapshot,calculation_snapshot)").eq("status", "SIMULATED").order("created_at", { ascending: false }).limit(20),
    ]);
    contracts = (result.data ?? []) as unknown as Contract[];
    simulations = (history.data ?? []) as unknown as Simulation[];
    const selectedContract = contracts.find((contract) => contract.id === contractId);
    if (selectedContract) {
      const inventory = await supabase.from("assets").select("id,hostname,serial,patrimony,employee_name,delivered_at").eq("company_id", selectedContract.company_id).eq("enabled", true).order("employee_name").limit(500);
      assets = (inventory.data ?? []) as Asset[];
    }
  }
  const selectedContract = contracts.find((contract) => contract.id === contractId) ?? null;
  const selectedSimulation = simulations.find((simulation) => simulation.id === simulationId) ?? null;
  return <div className="mx-auto max-w-6xl space-y-6"><section><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Contratos</p><h2 className="mt-2 text-2xl font-bold">Boletim de rescisão</h2><p className="mt-1 text-sm text-slate-500">Monte a prévia de devolução por contrato, selecione os ativos e confira o saldo de tempo antes de definir a multa.</p></section>
    <section className="rounded-xl border border-violet-200 bg-violet-50 p-5"><div className="flex items-start gap-3"><Calculator className="mt-0.5 h-5 w-5 text-violet-700"/><div><h3 className="font-bold text-violet-950">Fluxo de rescisão</h3><p className="mt-1 text-sm text-violet-900">1. Escolha o contrato · 2. Selecione os ativos · 3. Gere a prévia temporal · 4. Aplique a regra financeira quando ela for homologada.</p></div></div></section>
    <form className="grid gap-4 rounded-xl border bg-white p-5 md:grid-cols-3"><label className="text-xs font-bold text-slate-600 md:col-span-2">Etapa 1 · Contrato<select name="contrato" defaultValue={contractId} required className="mt-1 block w-full rounded-lg border bg-white px-3 py-2.5 text-sm"><option value="" disabled>Selecione o contrato</option>{contracts.map((contract) => <option key={contract.id} value={contract.id}>{contract.companies?.name ?? "Empresa"} · {contract.reference} · até {br(contract.ends_at)}</option>)}</select></label><div className="flex items-end"><button className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white"><Search className="h-4 w-4"/>Carregar ativos</button></div></form>
    {!contracts.length ? <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"><strong>Nenhum contrato em planejamento ou ativo.</strong><p className="mt-1">Cadastre a vigência da empresa em Cadastros para iniciar uma simulação.</p></section> : null}
    {selectedContract ? <TerminationAssetSelector companyName={selectedContract.companies?.name ?? "Empresa"} contractReference={selectedContract.reference} contractStartsAt={selectedContract.started_at} contractEndsAt={selectedContract.ends_at} initialReturnDate={returnDate} assets={assets.map((asset) => ({ id: asset.id, hostname: asset.hostname, serial: asset.serial, patrimony: asset.patrimony, employeeName: asset.employee_name, deliveredAt: asset.delivered_at }))}/> : null}
    {notice ? <section className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><AlertTriangle className="h-5 w-5 shrink-0"/><div><strong>Simulação indisponível</strong><p className="mt-1">{notice}</p></div></section> : null}
    {saved ? <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"><strong>{saved}</strong></section> : null}
    {selectedSimulation ? <SimulationDetail simulation={selectedSimulation}/> : null}
    <section className="overflow-hidden rounded-xl border bg-white"><header className="border-b p-5"><p className="text-xs font-bold uppercase tracking-[.18em] text-violet-700">Histórico auditável</p><h3 className="mt-1 font-bold">Prévias temporais registradas</h3><p className="mt-1 text-xs text-slate-500">Os registros abaixo não geram multa, ajuste ou cobrança.</p></header>{simulations.length ? <div className="overflow-x-auto"><table className="w-full min-w-[840px] text-left text-sm"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3">Empresa / contrato</th><th className="px-5 py-3">Ativo</th><th className="px-5 py-3">Devolução</th><th className="px-5 py-3 text-right">Uso</th><th className="px-5 py-3 text-right">Saldo</th><th className="px-5 py-3">Registrado em</th><th className="px-5 py-3 text-right">Ação</th></tr></thead><tbody>{simulations.map((simulation) => { const item = simulation.contract_termination_simulation_items?.[0]; const timeline = item?.calculation_snapshot ?? {}; return <tr key={simulation.id} className="border-t"><td className="px-5 py-4"><strong className="block">{simulation.companies?.name ?? "Empresa"}</strong><span className="text-xs text-slate-500">{simulation.company_contracts?.reference ?? "Contrato"}</span></td><td className="px-5 py-4">{item?.hostname_snapshot ?? item?.serial_snapshot ?? "Ativo"}</td><td className="px-5 py-4">{br(simulation.return_date)}</td><td className="px-5 py-4 text-right font-semibold">{Number(timeline.usageDays ?? 0)} dias</td><td className="px-5 py-4 text-right font-semibold">{Number(timeline.remainingContractDays ?? 0)} dias</td><td className="px-5 py-4 text-xs text-slate-500">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(simulation.created_at))}</td><td className="px-5 py-4 text-right"><Link href={`/rescisao?simulacao=${simulation.id}`} className="rounded-lg border px-3 py-2 text-xs font-bold text-[#0c2c3d]">Ver detalhe</Link></td></tr>; })}</tbody></table></div> : <p className="p-8 text-center text-sm text-slate-500">Nenhuma prévia temporal registrada ainda.</p>}</section>
  </div>;
}

function Metric({ label, value }: { label: string; value: number }) { return <article className="rounded-lg border bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-500">{label}</p><strong className="mt-2 block text-2xl text-[#0c2c3d]">{value}</strong><span className="text-xs text-slate-500">dias</span></article>; }

function SimulationDetail({ simulation }: { simulation: Simulation }) {
  const item = simulation.contract_termination_simulation_items?.[0]; const timeline = item?.calculation_snapshot ?? {};
  return <section className="rounded-xl border border-violet-200 bg-violet-50 p-5"><header className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-violet-700">Snapshot auditável</p><h3 className="mt-1 text-lg font-bold text-violet-950">{item?.hostname_snapshot ?? item?.serial_snapshot ?? "Ativo"}</h3><p className="mt-1 text-xs text-violet-900">{simulation.companies?.name ?? "Empresa"} · {simulation.company_contracts?.reference ?? "Contrato"} · devolução em {br(simulation.return_date)}</p></div><Link href="/rescisao" className="rounded-lg border border-violet-300 px-3 py-2 text-xs font-bold text-violet-900">Fechar detalhe</Link></header><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Dias do contrato" value={Number(timeline.contractDays ?? 0)}/><Metric label="Antes da entrega" value={Number(timeline.contractDaysBeforeDelivery ?? 0)}/><Metric label="Uso efetivo" value={Number(timeline.usageDays ?? 0)}/><Metric label="Saldo contratual" value={Number(timeline.remainingContractDays ?? 0)}/></div><p className="mt-4 text-xs text-violet-900">Snapshot registrado sem cálculo financeiro: {timeline.financialCalculation === "PENDING_COMMERCIAL_POLICY" ? "aguardando política comercial" : "sem valor financeiro"}.</p></section>;
}
