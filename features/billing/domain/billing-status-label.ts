import type { BillingStatus } from "./billing-state";

const labels: Record<BillingStatus, string> = {
  DRAFT: "Rascunho", CALCULATED: "Calculado", READY: "Pronto para envio", SENT: "Enviado",
  CONTESTED: "Pausado para correção", APPROVED: "Aprovado", INVOICED: "Faturado", CANCELLED: "Cancelado",
};

export function billingStatusLabel(status: string) { return labels[status as BillingStatus] ?? status; }
