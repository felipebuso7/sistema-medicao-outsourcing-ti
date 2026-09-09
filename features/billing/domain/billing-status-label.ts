import type { BillingStatus } from "./billing-state";

const labels: Record<BillingStatus, string> = {
  DRAFT: "Rascunho", CALCULATED: "Pendente de emissão", READY: "Pendente de envio", SCHEDULED: "Envio agendado", SENT: "Aguardando contestação",
  CONTESTED: "Pausado para correção", APPROVED: "Liberado ao Fiscal", INVOICED: "Faturado", CANCELLED: "Cancelado",
};

export function billingStatusLabel(status: string) { return labels[status as BillingStatus] ?? status; }
