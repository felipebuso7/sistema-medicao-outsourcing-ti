import type { PreviewRule } from "./build-preview";

export type PeriodPricingRule = PreviewRule & { effectiveFrom: string; effectiveTo: string | null };

// The current engine supports one policy for the entire month, not tariff slices.
export function selectPeriodPricing(rules: PeriodPricingRule[], start: string, end: string): Map<string, PreviewRule> {
  const grouped = new Map<string, PeriodPricingRule[]>();
  for (const rule of rules) {
    if (rule.effectiveFrom > end || (rule.effectiveTo !== null && rule.effectiveTo < start)) continue;
    grouped.set(rule.assetTypeId, [...(grouped.get(rule.assetTypeId) ?? []), rule]);
  }
  const selected = new Map<string, PreviewRule>();
  for (const [type, candidates] of grouped) {
    const ordered = [...candidates].sort((a, b) => a.id.localeCompare(b.id));
    const rule = ordered[0];
    const pricingIssue = ordered.length > 1
      ? "Mais de uma política de preço na competência. O cálculo por múltiplas vigências ainda não está disponível."
      : rule.effectiveFrom > start || (rule.effectiveTo !== null && rule.effectiveTo < end)
        ? "A política de preço não cobre toda a competência. Revise a vigência antes de gerar o BM."
        : undefined;
    selected.set(type, { ...rule, pricingIssue });
  }
  return selected;
}
