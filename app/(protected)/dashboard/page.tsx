import Link from "next/link";
import { AlertTriangle, Boxes, Building2, CheckCircle2, CircleDollarSign, FileClock, RefreshCw, Send } from "lucide-react";
import { formatBrl } from "@/features/pricing/domain/pricing";
import { createClient } from "@/lib/supabase/server";
import { loadDashboardSummary } from "@/services/dashboard/load-dashboard-summary";

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function DashboardPage() {
  const summary = await loadDashboardSummary(await createClient());
  const competenceLabel = summary.competence.split("-").reverse().join("/");
  const cards = [
    { label: "Ativos no inventário", value: summary.activeAssets, detail: `${summary.unmappedAssets} sem empresa ou departamento`, icon: Boxes },
    { label: "Empresas / departamentos", value: `${summary.companies} / ${summary.units}`, detail: "Estruturas ativas", icon: Building2 },
    { label: "Boletins na competência", value: summary.billings, detail: `${summary.sentBillings} enviados`, icon: FileClock },
    { label: "Valor da competência", value: formatBrl(summary.totalAmount), detail: "Boletins ativos gerados", icon: CircleDollarSign },
  ];

  return <div className="mx-auto max-w-7xl space-y-6">
    {summary.unavailable.length ? <section className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0"/><div><strong className="block text-sm">Alguns indicadores estão temporariamente indisponíveis</strong><p className="mt-1 text-sm leading-6">Não foi possível consultar: {summary.unavailable.join(", ")}. As demais áreas continuam funcionando.</p></div></section> : null}
    <section className="rounded-2xl bg-[#0c2c3d] p-7 text-white shadow-lg shadow-slate-300/40"><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-300">Gestão de Outsourcing · {competenceLabel}</p><h2 className="mt-3 text-2xl font-bold">Visão operacional e financeira</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">Inventário, preparação dos boletins de medição, documentos, envio e consolidação fiscal em um fluxo auditável.</p></section>
    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{cards.map(({ label, value, detail, icon: Icon }) => <article key={label} className="rounded-xl border border-slate-200 bg-white p-5"><span className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100 text-[#0c2c3d]"><Icon className="h-5 w-5"/></span><p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p><strong className="mt-1 block text-2xl">{value}</strong><small className="text-slate-400">{detail}</small></article>)}</section>
    <section className="grid gap-4 lg:grid-cols-3">
      <Link href="/inventario" className="rounded-xl border bg-white p-5 transition hover:border-[#ef762f]"><RefreshCw className="h-5 w-5 text-emerald-600"/><strong className="mt-4 block">Atualizar inventário</strong><p className="mt-1 text-xs leading-5 text-slate-500">{summary.lastImport ? `${summary.lastImport.status} · ${summary.lastImport.received} recebidos · ${dateTime.format(new Date(summary.lastImport.startedAt))}` : "Nenhuma sincronização executada. Acesse o inventário para importar os dados do Milldesk."}</p></Link>
      <Link href="/cobrancas/gerar" className="rounded-xl border bg-white p-5 transition hover:border-[#ef762f]"><Send className="h-5 w-5 text-blue-600"/><strong className="mt-4 block">Iniciar fechamento mensal</strong><p className="mt-1 text-xs leading-5 text-slate-500">Calcule, salve, gere o PDF e envie cada boletim de medição aos responsáveis.</p></Link>
      <Link href="/fiscal" className="rounded-xl border bg-white p-5 transition hover:border-[#ef762f]"><CheckCircle2 className="h-5 w-5 text-[#ef762f]"/><strong className="mt-4 block">Consolidar para o fiscal</strong><p className="mt-1 text-xs leading-5 text-slate-500">Após o prazo e as correções, consolide os boletins aprovados para faturamento.</p></Link>
    </section>
  </div>;
}
