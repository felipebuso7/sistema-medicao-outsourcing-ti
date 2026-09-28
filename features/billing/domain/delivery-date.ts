/** Data convencional para ativos sem data de entrega no Milldesk. */
export const DEFAULT_DELIVERY_DATE = "2000-01-01";

/** Datas futuras em um inventário já entregue não podem iniciar cobrança. */
export function normalizeBillingDeliveryDate(value: string | null | undefined, today = new Date().toISOString().slice(0, 10)) {
  return !value || value > today ? DEFAULT_DELIVERY_DATE : value;
}
