import { billingStatusLabel } from "@/features/billing/domain/billing-status-label";

const styles: Record<string, string> = {
  CALCULATED: "bg-slate-100 text-slate-700",
  READY: "bg-blue-100 text-blue-800",
  SCHEDULED: "bg-violet-100 text-violet-800",
  SENT: "bg-amber-100 text-amber-900",
  CONTESTED: "bg-orange-100 text-orange-900",
  APPROVED: "bg-emerald-100 text-emerald-900",
  INVOICED: "bg-teal-100 text-teal-900",
  CANCELLED: "bg-red-100 text-red-900",
};

export function BillingStatusChip({ status }: { status: string }) {
  const label = billingStatusLabel(status);
  return <span className={`inline-flex min-h-7 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] ?? "bg-slate-100 text-slate-700"}`} aria-label={`Status: ${label}`}>{label}</span>;
}
