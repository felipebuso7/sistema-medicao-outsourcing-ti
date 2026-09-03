export type StoredPricingRule = {
  id: string; asset_type_id: string; billing_enabled: boolean; monthly_price: string | number | null;
  effective_from: string; effective_to: string | null; description: string | null;
};
export type PricingFormRule = {
  id: string; billingEnabled: boolean; monthlyPrice: string; effectiveFrom: string;
  effectiveTo: string | null; description: string | null; snapshot: string;
};

export function pricingFormRule(rules: StoredPricingRule[], assetTypeId: string, today: string): PricingFormRule | null {
  const candidates = rules.filter((rule) => rule.asset_type_id === assetTypeId).sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  // Prefer today's rule; retain existing data even when the only policy is future or expired.
  const rule = candidates.find((item) => item.effective_from <= today && (!item.effective_to || item.effective_to >= today)) ?? candidates[0];
  if (!rule) return null;
  const snapshot = { billing_enabled: rule.billing_enabled, monthly_price: rule.monthly_price === null ? null : Number(rule.monthly_price), effective_from: rule.effective_from, effective_to: rule.effective_to, description: rule.description };
  return { id: rule.id, billingEnabled: rule.billing_enabled, monthlyPrice: rule.monthly_price === null ? "" : Number(rule.monthly_price).toFixed(2).replace(".", ","), effectiveFrom: rule.effective_from, effectiveTo: rule.effective_to, description: rule.description, snapshot: JSON.stringify(snapshot) };
}
