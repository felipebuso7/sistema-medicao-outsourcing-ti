import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CircleDollarSign,
  Clock3,
  FileCheck2,
  History,
  Laptop,
  MapPin,
  ShieldAlert,
  UserRound,
} from "lucide-react";

import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { assignCustody, closeCustody, transitionLifecycle } from "./actions";

type AssetRecord = Record<string, unknown>;
type EventRecord = Record<string, unknown>;

const stateLabels: Record<string, string> = {
  DISCOVERED: "Descoberto",
  RECEIVED: "Recebido",
  IN_STOCK: "Em estoque",
  ASSIGNED: "Atribuído",
  IN_USE: "Em uso",
  MAINTENANCE: "Em manutenção",
  RETURN_PENDING: "Devolução pendente",
  RETURNED: "Devolvido",
  RETIRED: "Aposentado",
  DISPOSED: "Descartado",
  LOST: "Extraviado",
};

const eventLabels: Record<string, string> = {
  LIFECYCLE_CHANGED: "Ciclo de vida alterado",
  CUSTODY_ASSIGNED: "Custódia atribuída",
  CUSTODY_ENDED: "Custódia encerrada",
  LOCATION_CHANGED: "Localização alterada",
  MAINTENANCE_RECORDED: "Manutenção registrada",
  VALUE_REVIEWED: "Valor revisado",
  RISK_REVIEWED: "Risco revisado",
  EVIDENCE_ATTACHED: "Evidência anexada",
  DATA_CORRECTED: "Dados corrigidos",
};

function formatDate(value: unknown, includeTime = false) {
  if (!value) return "—";
  const raw = String(value);
  const date = raw.length === 10 ? new Date(`${raw}T00:00:00Z`) : new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    ...(includeTime ? { timeStyle: "short", timeZone: "America/Sao_Paulo" } : { timeZone: "UTC" }),
  }).format(date);
}

function money(value: unknown) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
}

function Field({ label, value }: { label: string; value: unknown }) {
  return <div><dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</dt><dd className="mt-1 text-sm font-semibold text-slate-700">{value === null || value === undefined || value === "" ? "—" : String(value)}</dd></div>;
}

export default async function AssetDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  if (!hasSupabaseEnvironment()) notFound();
  const supabase = await createClient();

  const governed = await supabase.from("assets").select("*,asset_types(display_name)").eq("id", id).maybeSingle();
  if (governed.error || !governed.data) notFound();
  const asset = governed.data as AssetRecord;

  const [custodyResult, eventsResult, syncResult] = await Promise.all([
    supabase.from("asset_custodies").select("*").eq("asset_id", id).order("assigned_at", { ascending: false }).limit(10),
    supabase.from("asset_governance_events").select("*").eq("asset_id", id).order("occurred_at", { ascending: false }).limit(30),
    supabase.from("asset_sync_events").select("*").eq("asset_id", id).order("created_at", { ascending: false }).limit(20),
  ]);

  const governanceAvailable = !custodyResult.error && !eventsResult.error;
  const custodies = (custodyResult.data ?? []) as EventRecord[];
  const governanceEvents = (eventsResult.data ?? []) as EventRecord[];
  const syncEvents = (syncResult.data ?? []) as EventRecord[];
  const activeCustody = custodies.find((item) => !item.returned_at);
  const assetType = asset.asset_types as { display_name?: string } | null;
  const lifecycle = String(asset.lifecycle_state ?? "DISCOVERED");

  return <div className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
      <div>
        <Link href="/inventario" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-[#ef762f]"><ArrowLeft className="h-4 w-4" /> Voltar ao inventário</Link>
        <p className="mt-5 text-xs font-bold uppercase tracking-[.18em] text-[#ef762f]">Registro mestre do ativo</p>
        <h2 className="mt-2 text-2xl font-bold text-[#0c2c3d]">{String(asset.hostname ?? asset.patrimony ?? asset.serial ?? "Ativo")}</h2>
        <p className="mt-1 text-sm text-slate-500">{assetType?.display_name ?? "Tipo não classificado"} · {String(asset.manufacturer ?? "Fabricante não informado")} {String(asset.model ?? "")}</p>
      </div>
      <span className="w-fit rounded-full bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700">{stateLabels[lifecycle] ?? lifecycle}</span>
    </header>

    {!governanceAvailable ? <section className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0"/><div><strong className="text-sm">Governança aguardando migração</strong><p className="mt-1 text-xs leading-5">O cadastro básico está disponível, mas custódia, riscos e timeline formal dependem da migração 011 no Supabase.</p></div></section> : null}
    {query.error ? <section className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Não foi possível concluir: {decodeURIComponent(String(query.error))}</section> : null}
    {query.custody || query.lifecycle ? <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">Operação registrada com sucesso na timeline do ativo.</section> : null}

    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <article className="rounded-xl border border-slate-200 bg-white p-5"><Laptop className="h-5 w-5 text-[#0c2c3d]"/><p className="mt-3 text-xs font-bold uppercase text-slate-400">Identificação</p><strong className="mt-1 block text-sm">{String(asset.serial ?? "Sem serial")}</strong><small className="text-slate-500">Patrimônio {String(asset.patrimony ?? "não informado")}</small></article>
      <article className="rounded-xl border border-slate-200 bg-white p-5"><UserRound className="h-5 w-5 text-[#0c2c3d]"/><p className="mt-3 text-xs font-bold uppercase text-slate-400">Custódia atual</p><strong className="mt-1 block text-sm">{String(activeCustody?.custodian_name ?? asset.employee_name ?? "Sem responsável")}</strong><small className="text-slate-500">Desde {formatDate(activeCustody?.assigned_at ?? asset.delivered_at, true)}</small></article>
      <article className="rounded-xl border border-slate-200 bg-white p-5"><ShieldAlert className="h-5 w-5 text-[#ef762f]"/><p className="mt-3 text-xs font-bold uppercase text-slate-400">Risco / criticidade</p><strong className="mt-1 block text-sm">{String(asset.risk_score ?? "Não avaliado")}</strong><small className="text-slate-500">{String(asset.criticality ?? "Criticidade não definida")}</small></article>
      <article className="rounded-xl border border-slate-200 bg-white p-5"><CircleDollarSign className="h-5 w-5 text-emerald-600"/><p className="mt-3 text-xs font-bold uppercase text-slate-400">Valor do ativo</p><strong className="mt-1 block text-sm">{money(asset.purchase_cost)}</strong><small className="text-slate-500">Residual {money(asset.residual_value)}</small></article>
    </section>

    <section className="grid gap-5 lg:grid-cols-[1.05fr_.95fr]">
      <article className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 font-bold text-[#0c2c3d]"><FileCheck2 className="h-5 w-5"/> Cadastro e localização</h3>
        <dl className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field label="Empresa" value={asset.source_company_name}/><Field label="Departamento / obra" value={asset.source_department_name}/>
          <Field label="Fornecedor" value={asset.supplier}/><Field label="Nota fiscal" value={asset.invoice}/>
          <Field label="Data da compra" value={formatDate(asset.purchased_at)}/><Field label="Data da entrega" value={formatDate(asset.delivered_at)}/>
          <Field label="Garantia" value={asset.guarantee}/><Field label="Aposentadoria prevista" value={formatDate(asset.expected_retirement_at)}/>
          <Field label="Origem da chave" value={asset.external_key_strategy}/><Field label="Última sincronização" value={formatDate(asset.last_seen_at, true)}/>
        </dl>
      </article>

      <article className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 font-bold text-[#0c2c3d]"><UserRound className="h-5 w-5"/> Histórico de custódia</h3>
        <div className="mt-4 space-y-3">{custodies.length ? custodies.map((custody) => <div key={String(custody.id)} className="rounded-lg border border-slate-100 bg-slate-50 p-3"><div className="flex justify-between gap-3"><strong className="text-sm">{String(custody.custodian_name)}</strong><span className={custody.returned_at ? "text-xs font-semibold text-slate-500" : "text-xs font-semibold text-emerald-700"}>{custody.returned_at ? "Encerrada" : "Ativa"}</span></div><p className="mt-1 text-xs text-slate-500">{formatDate(custody.assigned_at, true)} → {custody.returned_at ? formatDate(custody.returned_at, true) : "presente"}</p></div>) : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Nenhuma custódia formal registrada.</p>}</div>
      </article>
    </section>

    {governanceAvailable ? <section className="grid gap-5 lg:grid-cols-2">
      <article className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-bold text-[#0c2c3d]">{activeCustody?"Registrar devolução":"Entregar ativo"}</h3>{activeCustody?<form action={closeCustody} className="mt-4 grid gap-3"><input type="hidden" name="assetId" value={id}/><input type="hidden" name="custodyId" value={String(activeCustody.id)}/><input required type="datetime-local" name="returnedAt" defaultValue={new Date().toISOString().slice(0,16)} className="rounded-lg border px-3 py-2 text-sm"/><input required minLength={3} name="reason" placeholder="Motivo e condição da devolução" className="rounded-lg border px-3 py-2 text-sm"/><button className="rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white">Encerrar custódia</button></form>:<form action={assignCustody} className="mt-4 grid gap-3 sm:grid-cols-2"><input type="hidden" name="assetId" value={id}/><input required minLength={2} name="custodianName" placeholder="Nome do colaborador" className="rounded-lg border px-3 py-2 text-sm sm:col-span-2"/><input name="custodianReference" placeholder="Matrícula / referência" className="rounded-lg border px-3 py-2 text-sm"/><input required type="datetime-local" name="assignedAt" defaultValue={new Date().toISOString().slice(0,16)} className="rounded-lg border px-3 py-2 text-sm"/><input name="companyName" defaultValue={String(asset.source_company_name??"")} placeholder="Empresa" className="rounded-lg border px-3 py-2 text-sm"/><input name="departmentName" defaultValue={String(asset.source_department_name??"")} placeholder="Departamento / obra" className="rounded-lg border px-3 py-2 text-sm"/><button className="rounded-lg bg-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-white sm:col-span-2">Registrar entrega e custódia</button></form>}</article>
      <article className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-bold text-[#0c2c3d]">Alterar ciclo de vida</h3><form action={transitionLifecycle} className="mt-4 grid gap-3"><input type="hidden" name="assetId" value={id}/><select name="target" className="rounded-lg border px-3 py-2 text-sm">{Object.entries(stateLabels).filter(([key])=>key!==lifecycle&&key!=="DISCOVERED").map(([key,label])=><option value={key} key={key}>{label}</option>)}</select><input required minLength={3} name="reason" placeholder="Motivo da movimentação" className="rounded-lg border px-3 py-2 text-sm"/><button className="rounded-lg border border-[#0c2c3d] px-4 py-2.5 text-sm font-bold text-[#0c2c3d]">Registrar transição</button></form><p className="mt-3 text-xs leading-5 text-slate-500">O banco recusará transições inválidas e estados que exijam custódia ativa.</p></article>
    </section>:null}

    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="flex items-center gap-2 font-bold text-[#0c2c3d]"><History className="h-5 w-5"/> Timeline auditável</h3>
      <div className="mt-5 space-y-4">
        {governanceEvents.map((event) => <div key={String(event.id)} className="grid gap-2 border-l-2 border-[#ef762f] pl-4 md:grid-cols-[190px_1fr]"><time className="flex items-center gap-2 text-xs text-slate-500"><Clock3 className="h-3.5 w-3.5"/>{formatDate(event.occurred_at, true)}</time><div><strong className="text-sm">{eventLabels[String(event.event_type)] ?? String(event.event_type)}</strong><p className="mt-1 text-xs leading-5 text-slate-500">{String(event.reason ?? "Evento registrado")}{event.from_state && event.to_state ? ` · ${stateLabels[String(event.from_state)] ?? event.from_state} → ${stateLabels[String(event.to_state)] ?? event.to_state}` : ""}</p></div></div>)}
        {syncEvents.map((event) => <div key={String(event.id)} className="grid gap-2 border-l-2 border-slate-200 pl-4 md:grid-cols-[190px_1fr]"><time className="flex items-center gap-2 text-xs text-slate-500"><CalendarDays className="h-3.5 w-3.5"/>{formatDate(event.created_at, true)}</time><div><strong className="text-sm">Sincronização Milldesk · {String(event.change_type)}</strong><p className="mt-1 text-xs text-slate-500">Campos: {Array.isArray(event.changed_fields) && event.changed_fields.length ? event.changed_fields.join(", ") : "sem alteração material"}</p></div></div>)}
        {!governanceEvents.length && !syncEvents.length ? <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Ainda não há eventos registrados para este ativo.</p> : null}
      </div>
    </section>

    <footer className="flex flex-wrap gap-4 text-xs text-slate-500"><span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5"/>{String(asset.source_department_name ?? "Local não informado")}</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>Registro criado em {formatDate(asset.created_at, true)}</span></footer>
  </div>;
}
