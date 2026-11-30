import { approveAdjustment } from "./actions";
import { AdjustmentForm } from "@/components/adjustments/adjustment-form";
import { AdjustmentRowActions } from "@/components/adjustments/adjustment-row-actions";
import { formatBrl } from "@/features/pricing/domain/pricing";
import { hasSupabaseEnvironment } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";

type Relation<T> = T | T[] | null;
type AdjustmentTarget = { id: string; companyId: string; companyName: string; billingUnitName: string; active: boolean; billingEnabled: boolean };
type Adjustment = { id: string; type: string; reason: string; description: string; amount: string | number; status: string; created_at: string; company_id: string | null; billing_unit_id: string | null; effective_date: string | null; billing_periods: Relation<{ reference_year: number; reference_month: number }>; assets: Relation<{ hostname: string | null; serial: string | null; employee_name: string | null }> };
const related = <T,>(value: Relation<T>) => Array.isArray(value) ? value[0] ?? null : value;

export default async function AdjustmentsPage() {
  let adjustments: Adjustment[] = [], targets: AdjustmentTarget[] = [];
  const configured = hasSupabaseEnvironment();
  if (configured) {
    const client = await createClient();
    const [adjustmentResult, targetRows] = await Promise.all([
      client.from("billing_adjustments").select("id,type,reason,description,amount,status,created_at,company_id,billing_unit_id,effective_date,billing_periods(reference_year,reference_month),assets(hostname,serial,employee_name)").neq("status", "CANCELLED").order("created_at", { ascending: false }).limit(100),
      client.from("billing_units").select("id,company_id,name,active,billing_enabled,companies(name)").order("name"),
    ]);
    adjustments = (adjustmentResult.data ?? []) as unknown as Adjustment[];
    targets = (targetRows.data ?? []).flatMap((row) => { const company = related(row.companies as Relation<{ name: string }>); return company ? [{ id: row.id, companyId: row.company_id, companyName: company.name, billingUnitName: row.name, active: row.active, billingEnabled: row.billing_enabled }] : []; }).sort((left, right) => left.companyName.localeCompare(right.companyName, "pt-BR") || left.billingUnitName.localeCompare(right.billingUnitName, "pt-BR"));
  }

  return <div className="mx-auto max-w-7xl space-y-6">
    <PageHeader eyebrow="Boletim de medição" title="Créditos e débitos por ativo" description="Registre ajustes financeiros com destino explícito por empresa e obra/departamento. O inventário Milldesk preenche o contexto do ativo." />
    {configured ? <AdjustmentForm targets={targets}/> : <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">Conecte o Supabase para registrar ajustes.</div>}
    <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full min-w-[1000px] text-left text-xs"><thead className="bg-slate-50"><tr>{["Data", "Competência do BM", "Serial / ativo", "Responsável", "Lançamento", "Motivo", "Valor", "Status", "Ação"].map((label) => <th className="px-4 py-3" key={label}>{label}</th>)}</tr></thead><tbody>{adjustments.length ? adjustments.map((adjustment) => {
      const period = related(adjustment.billing_periods), asset = related(adjustment.assets), eventDate = adjustment.description.match(/\[DATA_AJUSTE:(\d{4}-\d{2}-\d{2})\]/)?.[1];
      const typeLabel = ({ DEBIT: "DÉBITO", CREDIT: "CRÉDITO", REPLACEMENT: "ROUBO / REPOSIÇÃO", EARLY_RETURN: "DESCONTO · DEVOLUÇÃO ANTECIPADA" } as Record<string, string>)[adjustment.type] ?? adjustment.type;
      return <tr className="border-t" key={adjustment.id}><td className="px-4 py-3">{eventDate ? dateBr(eventDate) : dateTimeBr(adjustment.created_at)}</td><td className="px-4 py-3">{String(period?.reference_month).padStart(2, "0")}/{period?.reference_year}</td><td className="px-4 py-3"><strong className="block">{asset?.serial ?? "Ajuste geral"}</strong><span className="text-slate-500">{asset?.hostname ?? "—"}</span></td><td className="px-4 py-3">{asset?.employee_name ?? "—"}</td><td className={`px-4 py-3 font-bold ${adjustment.type === "CREDIT" || adjustment.type === "EARLY_RETURN" ? "text-emerald-700" : "text-orange-700"}`}>{typeLabel}</td><td className="px-4 py-3">{adjustment.reason}</td><td className="px-4 py-3 font-bold">{formatBrl(adjustment.amount)}</td><td className="px-4 py-3">{statusLabel(adjustment.status)}</td><td className="px-4 py-3">{adjustment.status === "DRAFT" ? <div className="flex items-center gap-2"><form action={approveAdjustment}><input type="hidden" name="id" value={adjustment.id}/><button className="rounded border px-2 py-1 font-bold">Aprovar</button></form><AdjustmentRowActions id={adjustment.id} type={adjustment.type} reason={adjustment.reason} description={adjustment.description} amount={adjustment.amount} targetBillingUnitId={adjustment.billing_unit_id ?? ""} targets={targets} enabled/></div> : <AdjustmentRowActions id={adjustment.id} type={adjustment.type} reason={adjustment.reason} description={adjustment.description} amount={adjustment.amount} targetBillingUnitId={adjustment.billing_unit_id ?? ""} targets={targets} enabled={adjustment.status === "APPROVED"}/>}</td></tr>;
    }) : <tr><td colSpan={9}><EmptyState title="Nenhum ajuste registrado" description="Os ajustes lançados para a competência aparecerão aqui." /></td></tr>}</tbody></table></section>
  </div>;
}

function dateBr(value: string) { const [year, month, day] = value.split("-"); return `${day}/${month}/${year}`; }
function dateTimeBr(value: string) { return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(value)); }
function statusLabel(value: string) { return ({ DRAFT: "Rascunho", APPROVED: "Programado", CONSUMED: "Contabilizado", CANCELLED: "Cancelado" } as Record<string, string>)[value] ?? value; }
