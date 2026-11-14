import { AlertCircle, CheckCircle2, Clock3, DatabaseZap } from "lucide-react";
import { ImportInventoryButton } from "@/components/inventory/import-inventory-button";
import { hasSupabaseEnvironment } from "@/lib/env";
import {hasMilldeskConfig} from "@/features/inventory/milldesk-config";
import { createClient } from "@/lib/supabase/server";

type ImportErrorRow = { inventory_import_id: string; external_key: string | null; row_index: number | null; error_code: string; message: string };

export default async function ImportPage() {
  const configured = hasSupabaseEnvironment()&&hasMilldeskConfig();
  let imports: Array<Record<string, unknown>> = [];
  let errors: ImportErrorRow[] = [];
  if (configured) {
    const supabase = await createClient();
    const result = await supabase.from("inventory_imports").select("id,status,started_at,finished_at,received_count,inserted_count,updated_count,unchanged_count,deactivated_count,error_count,error_summary,duration_ms,profiles(full_name)").order("started_at", { ascending: false }).limit(20);
    if (!result.error) {
      imports = result.data ?? [];
      const ids = imports.map(item => String(item.id));
      if (ids.length) {
        const errorResult = await supabase.from("inventory_import_errors").select("inventory_import_id,external_key,row_index,error_code,message").in("inventory_import_id", ids).order("row_index", { ascending: true }).limit(200);
        if (!errorResult.error) errors = errorResult.data ?? [];
      }
    }
  }
  const latest = imports[0];
  const latestErrors = latest ? errors.filter(error => error.inventory_import_id === String(latest.id)) : [];
  return <div className="mx-auto max-w-6xl space-y-6">
    <section className="flex flex-col justify-between gap-4 md:flex-row md:items-end"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Inventário</p><h2 className="mt-2 text-2xl font-bold">Importação</h2><p className="mt-1 text-sm text-slate-500">Sincronização controlada com o sistema externo, sem exclusão do histórico local.</p></div><ImportInventoryButton disabled={!configured} /></section>
    {!configured ? <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><strong>A sincronização ainda não está disponível.</strong><p className="mt-1">A conexão do ambiente com o inventário externo precisa ser configurada pelo administrador do sistema. Nenhum dado será alterado até essa configuração ser concluída.</p></div> : null}
    <section className="rounded-xl border border-slate-200 bg-white p-6"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100"><DatabaseZap className="h-5 w-5" /></span><div><p className="text-[10px] font-bold uppercase tracking-wider text-[#ef762f]">Última importação</p><h3 className="font-bold">{latest ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(String(latest.started_at))) : "Nenhuma execução registrada"}</h3></div></div>{latest ? <><div className="mt-6 grid gap-4 sm:grid-cols-3 lg:grid-cols-7">{[["Status",latest.status],["Recebidos",latest.received_count],["Novos",latest.inserted_count],["Atualizados",latest.updated_count],["Inalterados",latest.unchanged_count],["Removidos da origem",latest.deactivated_count],["Erros",latest.error_count]].map(([label,value]) => <div key={String(label)} className="rounded-lg bg-slate-50 p-3"><span className="text-[10px] uppercase tracking-wider text-slate-500">{String(label)}</span><strong className="mt-1 block text-lg">{String(value ?? 0)}</strong></div>)}</div>{latest.status === "FAILED" && latest.error_summary ? <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"><strong>Motivo da falha:</strong> {String(latest.error_summary)}</div> : null}{latestErrors.length ? <ErrorDetails errors={latestErrors}/> : null}</> : null}</section>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><header className="border-b border-slate-100 p-5"><h3 className="font-bold">Histórico de execuções</h3></header><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr>{["Data/hora","Status","Responsável","Recebidos","Novos","Atualizados","Inalterados","Erros","Duração"].map((item) => <th key={item} className="px-4 py-3">{item}</th>)}</tr></thead><tbody>{imports.length ? imports.map((item) => { const profile = item.profiles as { full_name?: string } | null; const success = item.status === "SUCCEEDED"; return <tr key={String(item.id)} className="border-t border-slate-100"><td className="px-4 py-3">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(String(item.started_at)))}</td><td className="px-4 py-3"><span className="inline-flex items-center gap-1 font-semibold">{success ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : item.status === "RUNNING" ? <Clock3 className="h-4 w-4 text-blue-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}{String(item.status)}</span></td><td className="px-4 py-3">{profile?.full_name ?? "—"}</td><td className="px-4 py-3">{String(item.received_count)}</td><td className="px-4 py-3">{String(item.inserted_count)}</td><td className="px-4 py-3">{String(item.updated_count)}</td><td className="px-4 py-3">{String(item.unchanged_count)}</td><td className="px-4 py-3">{String(item.error_count)}</td><td className="px-4 py-3">{item.duration_ms ? `${item.duration_ms} ms` : "—"}</td></tr>; }) : <tr><td colSpan={9} className="p-12 text-center text-sm text-slate-500">Nenhuma importação registrada.</td></tr>}</tbody></table></div></section>
  </div>;
}

function ErrorDetails({ errors }: { errors: ImportErrorRow[] }) {
  return <details className="mt-5 rounded-lg border border-amber-200 bg-amber-50"><summary className="cursor-pointer px-4 py-3 text-sm font-bold text-amber-950">Ver erros da importação ({errors.length})</summary><div className="border-t border-amber-200 p-4"><p className="mb-3 text-xs text-amber-900">Esses registros vieram da API de origem e foram mantidos separados para não sobrescrever ativos com dados conflitantes.</p><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-xs"><thead className="text-[10px] uppercase tracking-wider text-amber-900"><tr><th className="pb-2 pr-3">Código</th><th className="pb-2 pr-3">Ativo</th><th className="pb-2 pr-3">Linha API</th><th className="pb-2">Detalhe</th></tr></thead><tbody>{errors.map((error, index) => <tr className="border-t border-amber-200" key={`${error.inventory_import_id}:${index}`}><td className="py-2 pr-3 font-semibold">{error.error_code}</td><td className="py-2 pr-3">{error.external_key ?? "—"}</td><td className="py-2 pr-3">{error.row_index ?? "—"}</td><td className="py-2">{error.message}</td></tr>)}</tbody></table></div></div></details>;
}
