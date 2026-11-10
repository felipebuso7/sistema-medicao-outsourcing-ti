import Link from "next/link";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock3, ExternalLink, Filter, Search } from "lucide-react";
import { ImportInventoryButton } from "@/components/inventory/import-inventory-button";
import { hasMilldeskConfig } from "@/features/inventory/milldesk-config";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/layout/page-header";

const PAGE_SIZE = 25;
const allowedSorts = new Set(["hostname", "serial", "manufacturer", "model", "last_seen_at"]);
function cleanSearch(value: string | undefined) { return value?.trim().slice(0, 80).replace(/[,()]/g, "") ?? ""; }

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const search = cleanSearch(typeof params.q === "string" ? params.q : undefined);
  const status = params.status === "enabled" || params.status === "disabled" ? params.status : "all";
  const pendingDelivery = params.pendencia === "data-entrega";
  const pendingCommercialLink = params.pendencia === "vinculo-comercial";
  const pendingIds = typeof params.ids === "string" ? params.ids.split(",").filter(value => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)).slice(0, 100) : [];
  const page = Math.max(1, Number(typeof params.page === "string" ? params.page : 1) || 1);
  const sort = typeof params.sort === "string" && allowedSorts.has(params.sort) ? params.sort : "last_seen_at";
  const ascending = params.direction === "asc";
  let assets: Array<Record<string, unknown>> = [];
  let count = 0;
  let latestImport: Record<string, unknown> | null = null;
  const configured = hasSupabaseEnvironment() && hasMilldeskConfig();
  if (hasSupabaseEnvironment()) {
    const supabase = await createClient();
    let query = supabase.from("assets").select("id,enabled,hostname,description,manufacturer,model,employee_name,serial,patrimony,source_company_name,source_department_name,delivered_at,supplier,purchase_cost,purchased_at,last_seen_at,asset_types(display_name)", { count: "exact" });
    if (search) query = query.or(`hostname.ilike.%${search}%,serial.ilike.%${search}%,patrimony.ilike.%${search}%,employee_name.ilike.%${search}%,manufacturer.ilike.%${search}%,model.ilike.%${search}%`);
    if (status !== "all") query = query.eq("enabled", status === "enabled");
    if (pendingDelivery && pendingIds.length) query = query.in("id", pendingIds);
    if (pendingCommercialLink) query = query.or("company_id.is.null,billing_unit_id.is.null");
    const [latestResult, result] = await Promise.all([
      supabase.from("inventory_imports").select("status,started_at,finished_at,received_count,inserted_count,updated_count,error_count").order("started_at", { ascending: false }).limit(1).maybeSingle(),
      query.order(sort, { ascending }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    ]);
    if (!latestResult.error) latestImport = latestResult.data;
    if (!result.error) { assets = result.data ?? []; count = result.count ?? 0; }
  }
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const queryFor = (targetPage: number) => new URLSearchParams({ ...(search ? { q: search } : {}), ...(status !== "all" ? { status } : {}), ...(pendingDelivery ? { pendencia: "data-entrega", ...(pendingIds.length ? { ids: pendingIds.join(",") } : {}) } : {}), ...(pendingCommercialLink ? { pendencia: "vinculo-comercial" } : {}), sort, direction: ascending ? "asc" : "desc", page: String(targetPage) }).toString();
  return <div className="mx-auto max-w-[1500px] space-y-5">
    <PageHeader eyebrow="Inventário operacional" title="Ativos" description={`${count} registros encontrados · filtros e paginação executados no servidor`} context={pendingDelivery ? "Pendência: data de entrega" : pendingCommercialLink ? "Pendência: vínculo comercial" : undefined} action={<div className="flex flex-wrap gap-2"><Link href="/inventario/importacao" className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0c2c3d]">Histórico de sincronizações</Link><ImportInventoryButton disabled={!configured} /></div>} />
    {pendingDelivery ? <p className="text-xs font-bold text-amber-700">Ativos bloqueando o BM por ausência de data de entrega. <Link href="/inventario" className="underline">Limpar filtro</Link></p> : null}{pendingCommercialLink ? <p className="text-xs font-bold text-amber-700">Ativos sem empresa ou departamento vinculado. <Link href="/inventario" className="underline">Limpar filtro</Link></p> : null}
    <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center"><div className="flex items-center gap-3">{latestImport?.status === "SUCCEEDED" ? <CheckCircle2 className="h-6 w-6 text-emerald-600" /> : latestImport?.status === "RUNNING" ? <Clock3 className="h-6 w-6 text-blue-600" /> : <AlertCircle className="h-6 w-6 text-amber-600" />}<div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Última tentativa de sincronização</p><p className="font-semibold">{latestImport ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "medium", timeZone: "America/Sao_Paulo" }).format(new Date(String(latestImport.started_at))) : "Nenhuma sincronização executada"}</p></div></div>{latestImport ? <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600"><span>Status: <strong>{String(latestImport.status)}</strong></span><span>Recebidos: <strong>{String(latestImport.received_count ?? 0)}</strong></span><span>Novos: <strong>{String(latestImport.inserted_count ?? 0)}</strong></span><span>Atualizados: <strong>{String(latestImport.updated_count ?? 0)}</strong></span><span>Erros: <strong>{String(latestImport.error_count ?? 0)}</strong></span></div> : <p className="text-xs text-slate-500">Use “Sincronizar agora” para buscar os dados do Milldesk.</p>}</section>
    <form className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-[1fr_180px_180px_auto]"><label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3"><Search className="h-4 w-4 text-slate-400" /><input name="q" defaultValue={search} placeholder="Hostname, serial, patrimônio, colaborador..." className="w-full py-2.5 outline-none" /></label><select name="status" defaultValue={status} className="rounded-lg border border-slate-200 px-3 text-sm"><option value="all">Todos os status</option><option value="enabled">Ativos</option><option value="disabled">Desativados</option></select><select name="sort" defaultValue={sort} className="rounded-lg border border-slate-200 px-3 text-sm"><option value="last_seen_at">Última sincronização</option><option value="hostname">Hostname</option><option value="serial">Serial</option><option value="manufacturer">Marca</option><option value="model">Modelo</option></select><button className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-semibold text-white"><Filter className="h-4 w-4" /> Aplicar</button></form>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="overflow-x-auto"><table className="w-full min-w-[1250px] border-collapse text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr>{["Status","Hostname","Tipo","Marca / Modelo","Colaborador","Serial / Patrimônio","Empresa","Depto. / Obra","Data entrega","Última sincronização"].map((label) => <th key={label} className="px-4 py-3 font-bold">{label}</th>)}</tr></thead><tbody>
      {assets.length ? assets.map((asset) => { const assetType = asset.asset_types as { display_name?: string } | null; return <tr key={String(asset.id)} className="border-t border-slate-100 hover:bg-slate-50/60"><td className="px-4 py-3"><span className={asset.enabled ? "rounded-full bg-emerald-50 px-2 py-1 font-bold text-emerald-700" : "rounded-full bg-slate-100 px-2 py-1 font-bold text-slate-600"}>{asset.enabled ? "Ativo" : "Desativado"}</span></td><td className="px-4 py-3 font-semibold"><Link href={`/inventario/${String(asset.id)}`} className="inline-flex items-center gap-1.5 text-[#0c2c3d] hover:text-[#ef762f]">{String(asset.hostname ?? asset.patrimony ?? "Ver ativo")}<ExternalLink className="h-3 w-3" /></Link></td><td className="px-4 py-3">{assetType?.display_name ?? "—"}</td><td className="px-4 py-3"><strong className="block">{String(asset.manufacturer ?? "—")}</strong><span className="text-slate-500">{String(asset.model ?? "")}</span></td><td className="px-4 py-3">{String(asset.employee_name ?? "—")}</td><td className="px-4 py-3"><strong className="block">{String(asset.serial ?? "—")}</strong><span className="text-slate-500">{String(asset.patrimony ?? "")}</span></td><td className="px-4 py-3">{String(asset.source_company_name ?? "—")}</td><td className="px-4 py-3">{String(asset.source_department_name ?? "—")}</td><td className="px-4 py-3">{asset.delivered_at ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(new Date(`${asset.delivered_at}T00:00:00Z`)) : "—"}</td><td className="px-4 py-3">{asset.last_seen_at ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(String(asset.last_seen_at))) : "—"}</td></tr>; }) : <tr><td colSpan={10} className="px-4 py-16 text-center text-sm text-slate-500">Nenhum ativo encontrado. Configure o Supabase e execute a primeira importação.</td></tr>}
    </tbody></table></div><footer className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500"><span>Página {page} de {totalPages}</span><div className="flex gap-2"><Link aria-disabled={page <= 1} href={page <= 1 ? "#" : `?${queryFor(page - 1)}`} className="rounded-lg border border-slate-200 p-2 aria-disabled:pointer-events-none aria-disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></Link><Link aria-disabled={page >= totalPages} href={page >= totalPages ? "#" : `?${queryFor(page + 1)}`} className="rounded-lg border border-slate-200 p-2 aria-disabled:pointer-events-none aria-disabled:opacity-40"><ChevronRight className="h-4 w-4" /></Link></div></footer></section>
  </div>;
}
