import Link from "next/link";
import { billingStatusLabel } from "@/features/billing/domain/billing-status-label";
import { formatBrl } from "@/features/pricing/domain/pricing";
import { createClient } from "@/lib/supabase/server";

type Relation<T> = T | T[] | null;
type Billing = {
  id: string; billing_number: string; version: number; status: string;
  base_amount: number | string; debits_amount: number | string;
  credits_amount: number | string; discount_amount: number | string; final_amount: number | string;
  companies: Relation<{ name: string }>;
  billing_units: Relation<{ name: string }>;
  billing_periods: Relation<{ reference_year: number; reference_month: number }>;
};
type Period = { id: string; reference_year: number; reference_month: number; status: string };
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

export default async function BillingHistoryPage() {
  const client = await createClient();
  const [{ data, error }, { data: periodData }] = await Promise.all([
    client.from("billings")
      .select("id,billing_number,version,status,base_amount,debits_amount,credits_amount,discount_amount,final_amount,companies(name),billing_units(name),billing_periods(reference_year,reference_month)")
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100),
    client.from("billing_periods").select("id,reference_year,reference_month,status")
      .order("reference_year", { ascending: false }).order("reference_month", { ascending: false }).limit(12),
  ]);
  const billings = (data ?? []) as unknown as Billing[];
  const periods = (periodData ?? []) as Period[];
  return <div className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-bold uppercase tracking-widest text-[#ef762f]">Boletim de medição</p>
        <h2 className="mt-2 text-2xl font-bold">Boletins de medição</h2>
        <p className="mt-1 text-sm text-slate-500">Últimos 100 boletins, com suas versões por competência, empresa e departamento.</p></div>
      <Link href="/cobrancas/gerar" className="rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white">Iniciar novo fechamento</Link>
    </header>
    <section className="rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm text-blue-950">
      <h3 className="font-bold">Fluxo mensal persistente</h3>
      <p className="mt-2">1. Iniciar e calcular · 2. Gerar e salvar · 3. Gerar PDF e enviar · 4. Corrigir e reenviar, se necessário · 5. Após 72 horas do último envio real, liberar para o Fiscal · 6. Enviar o consolidado e encerrar a competência.</p>
      <p className="mt-2 text-xs">Cada BM salvo permanece nesta tela. A segunda via e a correção reiniciam o prazo de 72 horas.</p>
    </section>
    {periods.length ? <section className="rounded-xl border bg-white p-5"><h3 className="font-bold">Fechamentos iniciados</h3><div className="mt-3 flex flex-wrap gap-2">{periods.map(period => { const competence = `${period.reference_year}-${String(period.reference_month).padStart(2,"0")}`; const count = billings.filter(b => { const p = related(b.billing_periods); return p?.reference_year === period.reference_year && p?.reference_month === period.reference_month; }).length; return <Link key={period.id} href={`/cobrancas?competencia=${competence}`} className="rounded-lg border bg-slate-50 px-4 py-3 text-xs"><strong>{String(period.reference_month).padStart(2,"0")}/{period.reference_year}</strong><span className="ml-2 text-slate-500">{period.status} · {count} BM(s)</span><span className="ml-3 font-bold text-[#0c2c3d] underline">Continuar</span></Link>; })}</div></section> : null}
    {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900">Não foi possível consultar os boletins. Atualize a página para tentar novamente.</p> :
      <section className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full min-w-[1050px] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600"><tr>{["Número do BM", "Versão", "Competência", "Empresa", "Departamento", "Base", "Débitos", "Créditos/Desc.", "Total", "Status", "Próxima ação"].map(label => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead>
          <tbody>{billings.map(billing => {
            const period = related(billing.billing_periods);
            return <tr key={billing.id} className="border-t">
              <td className="px-4 py-3"><Link className="font-bold text-[#0c2c3d] underline" href={`/cobrancas/${billing.id}`}>{billing.billing_number}</Link></td>
              <td className="px-4 py-3">{billing.version}</td>
              <td className="px-4 py-3">{period ? `${String(period.reference_month).padStart(2, "0")}/${period.reference_year}` : "—"}</td>
              <td className="px-4 py-3">{related(billing.companies)?.name ?? "—"}</td>
              <td className="px-4 py-3">{related(billing.billing_units)?.name ?? "—"}</td>
              <td className="px-4 py-3">{formatBrl(Number(billing.base_amount))}</td>
              <td className="px-4 py-3">{formatBrl(Number(billing.debits_amount))}</td>
              <td className="px-4 py-3">{formatBrl(Number(billing.credits_amount) + Number(billing.discount_amount))}</td>
              <td className="px-4 py-3 font-bold">{formatBrl(Number(billing.final_amount))}</td>
              <td className="px-4 py-3">{billingStatusLabel(billing.status)}</td>
              <td className="px-4 py-3"><Link className="inline-block whitespace-nowrap rounded-lg bg-[#0c2c3d] px-3 py-2 text-xs font-bold text-white" href={billing.status === "APPROVED" ? "/fiscal" : `/cobrancas/${billing.id}`}>{nextAction(billing.status)}</Link></td>
            </tr>;
          })}{!billings.length && <tr><td colSpan={11} className="p-8 text-center text-slate-500">Nenhum boletim de medição gerado.</td></tr>}</tbody>
        </table>
      </section>}
  </div>;
}
