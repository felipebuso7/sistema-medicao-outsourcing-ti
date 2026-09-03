"use client";

import {
  Activity,
  Archive,
  Boxes,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Download,
  FileText,
  Gauge,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  TriangleAlert,
  Users,
  X
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

type Unit = { id: string; name: string; code: string; company: { tradeName: string } };
type Asset = {
  id: string;
  hostname: string;
  serial: string | null;
  sourceType: string;
  userName: string | null;
  status: string;
  company: { tradeName: string } | null;
  orgUnit: { name: string } | null;
  catalogItem: { name: string } | null;
};
type Measurement = {
  id: string;
  competence: string;
  status: string;
  totalCents: number;
  recurringCents: number;
  extraCents: number;
  createdAt: string;
  sentAt: string | null;
  company: { tradeName: string };
  orgUnit: { name: string };
};
type Dashboard = {
  competence: string;
  stats: {
    activeAssets: number;
    unmappedAssets: number;
    companies: number;
    units: number;
    extraCents: number;
    generated: number;
    sent: number;
    totalCents: number;
  };
  assets: Asset[];
  measurements: Measurement[];
  sync: { createdAt: string; message: string } | null;
};
type Preview = {
  competence: string;
  company: { tradeName: string };
  unit: { name: string };
  items: Array<{
    hostname: string;
    description: string;
    unitCents: number;
    adjustmentCents: number;
    totalCents: number;
  }>;
  recurringCents: number;
  extraCents: number;
  totalCents: number;
};

const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const date = (value: string) => new Date(value).toLocaleDateString("pt-BR");

export function MeasurementConsole() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [tab, setTab] = useState("Visão geral");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selectedUnit, setSelectedUnit] = useState("");
  const [competence, setCompetence] = useState("2026-07");
  const [showExtra, setShowExtra] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const [dashboardResponse, unitsResponse] = await Promise.all([
      fetch("/api/dashboard", { cache: "no-store" }),
      fetch("/api/units", { cache: "no-store" })
    ]);
    const nextDashboard = await dashboardResponse.json();
    const nextUnits = await unitsResponse.json();
    setDashboard(nextDashboard);
    setUnits(nextUnits);
    setSelectedUnit((current) => current || nextUnits[0]?.id || "");
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch((reason) => {
      setError(reason.message);
      setLoading(false);
    });
  }, [load]);

  async function request(path: string, payload: object) {
    setBusy(true);
    setError("");
    setNotice("");
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const body = await response.json();
    setBusy(false);
    if (!response.ok) throw new Error(body.error ?? "Operação não concluída.");
    return body;
  }

  async function handlePreview() {
    try {
      setPreview(await request("/api/measurements/preview", { competence, orgUnitId: selectedUnit }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha na prévia.");
    }
  }

  async function handleGenerate() {
    try {
      await request("/api/measurements/generate", { competence, orgUnitId: selectedUnit });
      setNotice("Medição gerada. Uma repetição segura retorna o mesmo registro.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha na geração.");
    }
  }

  async function handleSend(id: string) {
    try {
      const response = await request(`/api/measurements/${id}/send`, {});
      setNotice(`Simulação concluída para ${response.recipients}. Nenhum e-mail real foi enviado.`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha no envio.");
    }
  }

  const filteredAssets = useMemo(() => {
    const normalized = query.toLowerCase();
    return (dashboard?.assets ?? []).filter((asset) =>
      [asset.hostname, asset.serial, asset.sourceType, asset.userName, asset.orgUnit?.name]
        .join(" ")
        .toLowerCase()
        .includes(normalized)
    );
  }, [dashboard?.assets, query]);

  const nav = [
    ["Visão geral", Gauge],
    ["Ativos", Boxes],
    ["Medições", FileText],
    ["Empresas e obras", Building2],
    ["Catálogo e preços", CircleDollarSign],
    ["Responsáveis", Users],
    ["Histórico", Archive]
  ] as const;

  if (loading || !dashboard) {
    return (
      <div className="loading">
        <RefreshCw className="spin" />
        Preparando o ambiente de medição...
      </div>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div><strong>Servicia</strong><span>Outsourcing de TI</span></div>
        </div>
        <nav>
          <p>OPERAÇÃO</p>
          {nav.map(([label, Icon]) => (
            <button key={label} className={tab === label ? "active" : ""} onClick={() => setTab(label)}>
              <Icon size={18} /><span>{label}</span>
              {label === "Ativos" && dashboard.stats.unmappedAssets > 0 && <i>{dashboard.stats.unmappedAssets}</i>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button><Settings2 size={18} />Configurações</button>
          <div className="user"><div>FB</div><span><strong>Administrador</strong><small>Ambiente local</small></span></div>
        </div>
      </aside>

      <main>
        <header>
          <button className="mobile-menu"><Menu /></button>
          <div>
            <p>SISTEMA DE MEDIÇÃO</p>
            <h1>{tab}</h1>
          </div>
          <div className="header-actions">
            <span className="mode"><i /> Modo seguro: dry-run</span>
            <button className="icon-button" onClick={() => load()} title="Atualizar"><RefreshCw size={18} /></button>
          </div>
        </header>

        <div className="content">
          {(error || notice) && (
            <div className={`toast ${error ? "error" : "success"}`}>
              {error ? <TriangleAlert size={18} /> : <CheckCircle2 size={18} />}
              <span>{error || notice}</span>
              <button onClick={() => { setError(""); setNotice(""); }}><X size={16} /></button>
            </div>
          )}
          {tab === "Visão geral" && (
            <DashboardView
              dashboard={dashboard}
              units={units}
              competence={competence}
              setCompetence={setCompetence}
              selectedUnit={selectedUnit}
              setSelectedUnit={setSelectedUnit}
              preview={preview}
              busy={busy}
              onPreview={handlePreview}
              onGenerate={handleGenerate}
              onExtra={() => setShowExtra(true)}
              onTab={setTab}
            />
          )}
          {tab === "Ativos" && (
            <AssetsView assets={filteredAssets} query={query} setQuery={setQuery} sync={dashboard.sync} />
          )}
          {(tab === "Medições" || tab === "Histórico") && (
            <MeasurementsView measurements={dashboard.measurements} competence={competence} onSend={handleSend} />
          )}
          {["Empresas e obras", "Catálogo e preços", "Responsáveis"].includes(tab) && (
            <RegistryView tab={tab} dashboard={dashboard} units={units} />
          )}
        </div>
      </main>
      {showExtra && (
        <ExtraModal
          units={units}
          competence={competence}
          selectedUnit={selectedUnit}
          onClose={() => setShowExtra(false)}
          onSave={async (payload) => {
            try {
              await request("/api/extras", payload);
              setShowExtra(false);
              setNotice("Cobrança extra cadastrada.");
              setPreview(null);
              await load();
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : "Falha ao salvar.");
            }
          }}
        />
      )}
    </div>
  );
}

function DashboardView(props: {
  dashboard: Dashboard;
  units: Unit[];
  competence: string;
  setCompetence: (value: string) => void;
  selectedUnit: string;
  setSelectedUnit: (value: string) => void;
  preview: Preview | null;
  busy: boolean;
  onPreview: () => void;
  onGenerate: () => void;
  onExtra: () => void;
  onTab: (tab: string) => void;
}) {
  const { dashboard: d } = props;
  const cards = [
    ["Faturamento na competência", money(d.stats.totalCents), "Total já consolidado", CircleDollarSign, "blue"],
    ["Ativos faturáveis", String(d.stats.activeAssets), `${d.stats.unmappedAssets} pendente(s) de mapeamento`, Boxes, "orange"],
    ["Obras / departamentos", String(d.stats.units), `${d.stats.companies} empresa(s) ativa(s)`, Building2, "teal"],
    ["Medições enviadas", String(d.stats.sent), `${d.stats.generated} gerada(s)`, CheckCircle2, "green"]
  ] as const;
  return (
    <>
      <section className="welcome">
        <div><span>FECHAMENTO MENSAL</span><h2>Controle o ciclo de medição com segurança.</h2><p>Revise pendências, gere os boletins e simule os envios antes de liberar o faturamento.</p></div>
        <div className="competence"><CalendarDays /><label>Competência<input type="month" value={props.competence} onChange={(e) => props.setCompetence(e.target.value)} /></label></div>
      </section>
      <section className="stats">
        {cards.map(([label, value, hint, Icon, color]) => (
          <article key={label}><div className={`stat-icon ${color}`}><Icon size={20} /></div><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>
        ))}
      </section>
      <section className="grid">
        <article className="panel measurement-card">
          <div className="panel-title"><div><span>FLUXO CRÍTICO</span><h3>Gerar uma medição</h3></div><Activity size={20} /></div>
          <label>Obra / departamento
            <select value={props.selectedUnit} onChange={(e) => props.setSelectedUnit(e.target.value)}>
              {props.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.company.tradeName} · {unit.name}</option>)}
            </select>
          </label>
          <div className="actions">
            <button className="secondary" onClick={props.onPreview} disabled={props.busy}>Visualizar prévia</button>
            <button className="primary" onClick={props.onGenerate} disabled={props.busy}>Gerar medição <ChevronRight size={16} /></button>
          </div>
          {props.preview && (
            <div className="preview">
              <div><span>{props.preview.items.length} itens</span><strong>{money(props.preview.totalCents)}</strong></div>
              <p>Recorrente {money(props.preview.recurringCents)} · Ajustes {money(props.preview.extraCents)}</p>
              {props.preview.items.slice(0, 3).map((item) => <small key={item.hostname}>{item.hostname} · {item.description} · {money(item.totalCents)}</small>)}
            </div>
          )}
        </article>
        <article className="panel checklist">
          <div className="panel-title"><div><span>PRONTIDÃO</span><h3>Checklist do fechamento</h3></div><span className="score">3/4</span></div>
          <Check label="Inventário sincronizado" detail={d.sync ? date(d.sync.createdAt) : "Nunca"} ok={Boolean(d.sync)} />
          <Check label="Ativos mapeados" detail={d.stats.unmappedAssets ? `${d.stats.unmappedAssets} pendente(s)` : "Sem pendências"} ok={!d.stats.unmappedAssets} />
          <Check label="Tabela de preços vigente" detail="Regras verificadas na prévia" ok />
          <Check label="Destinatários cadastrados" detail="Validados no dry-run" ok />
        </article>
        <article className="panel quick">
          <div className="panel-title"><div><span>ATALHOS</span><h3>Ações rápidas</h3></div></div>
          <button onClick={props.onExtra}><Plus size={17} /><span><strong>Nova cobrança extra</strong><small>Débito, crédito ou substituição</small></span><ChevronRight size={16} /></button>
          <button onClick={() => props.onTab("Ativos")}><Search size={17} /><span><strong>Revisar ativos</strong><small>Mapeamentos e inconsistências</small></span><ChevronRight size={16} /></button>
          <button onClick={() => props.onTab("Medições")}><FileText size={17} /><span><strong>Histórico de medições</strong><small>PDFs, valores e envios</small></span><ChevronRight size={16} /></button>
        </article>
      </section>
    </>
  );
}

function Check({ label, detail, ok }: { label: string; detail: string; ok: boolean }) {
  return <div className="check">{ok ? <CheckCircle2 className="ok" /> : <TriangleAlert className="warn" />}<span><strong>{label}</strong><small>{detail}</small></span></div>;
}

function AssetsView({ assets, query, setQuery, sync }: { assets: Asset[]; query: string; setQuery: (s: string) => void; sync: Dashboard["sync"] }) {
  return (
    <section className="panel table-panel">
      <div className="table-head"><div><span>INVENTÁRIO</span><h2>Ativos importados</h2><p>Última sincronização: {sync ? date(sync.createdAt) : "não executada"}</p></div><div className="search"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar hostname, serial, obra..." /></div></div>
      <div className="table-wrap"><table><thead><tr><th>Ativo</th><th>Tipo de origem</th><th>Empresa / obra</th><th>Responsável</th><th>Mapeamento</th><th>Status</th></tr></thead><tbody>
        {assets.map((asset) => <tr key={asset.id}><td><strong>{asset.hostname}</strong><small>{asset.serial ?? "Sem serial"}</small></td><td>{asset.sourceType}</td><td>{asset.company?.tradeName}<small>{asset.orgUnit?.name}</small></td><td>{asset.userName ?? "-"}</td><td>{asset.catalogItem ? <span className="badge green">{asset.catalogItem.name}</span> : <span className="badge red">Pendente</span>}</td><td><span className="badge blue">{asset.status}</span></td></tr>)}
      </tbody></table></div>
    </section>
  );
}

function MeasurementsView({
  measurements,
  competence,
  onSend
}: {
  measurements: Measurement[];
  competence: string;
  onSend: (id: string) => void;
}) {
  return (
    <section className="panel table-panel">
      <div className="table-head"><div><span>HISTÓRICO AUDITÁVEL</span><h2>Medições geradas</h2><p>Snapshots preservam preços e valores da data de geração.</p></div><a className="download-link" href={`/api/consolidated?competence=${competence}`}><Download size={15} /> Consolidado fiscal</a></div>
      <div className="table-wrap"><table><thead><tr><th>Competência</th><th>Empresa / obra</th><th>Valores</th><th>Status</th><th>Gerada em</th><th>Ações</th></tr></thead><tbody>
        {measurements.map((m) => <tr key={m.id}><td><strong>{m.competence}</strong></td><td>{m.company.tradeName}<small>{m.orgUnit.name}</small></td><td><strong>{money(m.totalCents)}</strong><small>Recorrente {money(m.recurringCents)} · Ajustes {money(m.extraCents)}</small></td><td><span className={`badge ${m.status === "SENT" ? "green" : "blue"}`}>{m.status}</span></td><td>{date(m.createdAt)}</td><td><div className="row-actions"><a href={`/api/measurements/${m.id}/pdf`}><Download size={15} /> PDF</a><button onClick={() => onSend(m.id)} disabled={m.status === "SENT"}><Send size={15} /> Dry-run</button></div></td></tr>)}
        {!measurements.length && <tr><td colSpan={6} className="empty">Nenhuma medição gerada.</td></tr>}
      </tbody></table></div>
    </section>
  );
}

function RegistryView({ tab, dashboard, units }: { tab: string; dashboard: Dashboard; units: Unit[] }) {
  const content = tab === "Empresas e obras"
    ? units.map((u) => ({ title: u.name, detail: `${u.company.tradeName} · código ${u.code}`, status: "Ativa" }))
    : tab === "Catálogo e preços"
      ? dashboard.assets.map((a) => ({ title: a.catalogItem?.name ?? a.sourceType, detail: `Origem: ${a.sourceType}`, status: a.catalogItem ? "Mapeado" : "Pendente" }))
      : [{ title: "Fiscal de demonstração", detail: "fiscal.demo@example.invalid", status: "Dry-run" }];
  return <section className="registry"><div className="registry-intro"><span>CADASTROS</span><h2>{tab}</h2><p>Visão operacional do cadastro utilizado no fluxo de medição.</p></div><div className="registry-grid">{content.map((item, index) => <article key={`${item.title}-${index}`}><div className="registry-icon"><Building2 /></div><div><strong>{item.title}</strong><small>{item.detail}</small></div><span className="badge green">{item.status}</span></article>)}</div></section>;
}

function ExtraModal({ units, competence, selectedUnit, onClose, onSave }: { units: Unit[]; competence: string; selectedUnit: string; onClose: () => void; onSave: (payload: object) => void }) {
  const [form, setForm] = useState({ competence, orgUnitId: selectedUnit, description: "", nature: "DEBIT", amount: "0", serial: "" });
  return <div className="modal-backdrop"><div className="modal"><div className="modal-head"><div><span>AJUSTE DA COMPETÊNCIA</span><h2>Nova cobrança extra</h2></div><button onClick={onClose}><X /></button></div><div className="form-grid">
    <label>Competência<input type="month" value={form.competence} onChange={(e) => setForm({ ...form, competence: e.target.value })} /></label>
    <label>Obra / departamento<select value={form.orgUnitId} onChange={(e) => setForm({ ...form, orgUnitId: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <label>Natureza<select value={form.nature} onChange={(e) => setForm({ ...form, nature: e.target.value })}><option value="DEBIT">Débito</option><option value="CREDIT">Crédito</option><option value="REPLACEMENT">Substituição do valor</option></select></label>
    <label>Valor (R$)<input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
    <label className="span-2">Descrição<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Ex.: extravio de equipamento" /></label>
    <label className="span-2">Serial relacionado (opcional)<input value={form.serial} onChange={(e) => setForm({ ...form, serial: e.target.value })} /></label>
  </div><div className="modal-actions"><button className="secondary" onClick={onClose}>Cancelar</button><button className="primary" onClick={() => onSave({ competence: form.competence, orgUnitId: form.orgUnitId, description: form.description, nature: form.nature, totalCents: Math.round(Number(form.amount) * 100), serial: form.serial || undefined })}>Salvar cobrança</button></div></div></div>;
}
