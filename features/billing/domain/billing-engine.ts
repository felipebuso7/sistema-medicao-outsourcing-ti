import type { AdjustmentType } from "@/features/adjustments/domain/adjustments";

export type BillingPeriod = { startDate: string; endDate: string };
export type BillingAdjustmentInput = { id: string; type: AdjustmentType; amountCents: number; quantity: number; description: string; effectiveDate?: string | null };
export type AssetChargeInput = {
  asset: { id: string; enabled: boolean; deliveredAt: string | null; billingEndsAt?: string | null };
  period: BillingPeriod;
  pricingRule: { id: string; billingEnabled: boolean; monthlyPriceCents: number };
  adjustments: BillingAdjustmentInput[];
};
export type AssetChargeResult = {
  baseMonthlyPriceCents: number; billableStartDate: string; billableEndDate: string;
  totalDaysInPeriod: number; billableDays: number; proportionalBaseAmountCents: number;
  adjustmentsTotalCents: number; finalAmountCents: number; cappedCreditCents: number;
  debitsAmountCents: number; creditsAmountCents: number; discountAmountCents: number;
  calculationReason: string; calculationVersion: "billing-engine-v1";
};

function parseIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Data inválida: ${value}`);
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (new Date(time).toISOString().slice(0, 10) !== value) throw new Error(`Data inválida: ${value}`);
  return time;
}

function daysInclusive(start: string, end: string) {
  const difference = parseIsoDate(end) - parseIsoDate(start);
  if (difference < 0) throw new Error("Período com datas invertidas.");
  return difference / 86_400_000 + 1;
}

export function roundHalfUpRatio(amountCents: number, numerator: number, denominator: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0 || !Number.isInteger(numerator) || numerator < 0 || !Number.isInteger(denominator) || denominator <= 0) throw new Error("Parâmetros monetários inválidos.");
  const product = BigInt(amountCents) * BigInt(numerator);
  return Number((product * 2n + BigInt(denominator)) / (BigInt(denominator) * 2n));
}

export function decimalToCents(value: string | number) {
  const text = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new Error("Valor decimal inválido.");
  const [whole, fraction = ""] = text.split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Valor fora do limite seguro.");
  return Number(cents);
}

export function calculateAssetCharge(input: AssetChargeInput): AssetChargeResult | null {
  if (!input.asset.enabled || !input.pricingRule.billingEnabled) return null;
  if (!input.asset.deliveredAt) throw new Error("Ativo sem data de entrega válida.");
  const periodStart = parseIsoDate(input.period.startDate);
  const periodEnd = parseIsoDate(input.period.endDate);
  const delivered = parseIsoDate(input.asset.deliveredAt);
  if (periodEnd < periodStart) throw new Error("Competência inválida.");
  if (delivered > periodEnd) return null;
  const billingEndsAt = input.asset.billingEndsAt ? parseIsoDate(input.asset.billingEndsAt) : null;
  if (billingEndsAt !== null && billingEndsAt < periodStart) return null;
  if (!Number.isSafeInteger(input.pricingRule.monthlyPriceCents) || input.pricingRule.monthlyPriceCents <= 0) throw new Error("Preço mensal inválido.");

  const billableStartDate = delivered <= periodStart ? input.period.startDate : input.asset.deliveredAt;
  const totalDaysInPeriod = daysInclusive(input.period.startDate, input.period.endDate);
  const billableDays = daysInclusive(billableStartDate, input.period.endDate);
  const proportionalBaseAmountCents = roundHalfUpRatio(input.pricingRule.monthlyPriceCents, billableDays, totalDaysInPeriod);
  const replacements = input.adjustments.filter((item) => item.type === "REPLACEMENT" || item.type === "PROPORTIONAL_OVERRIDE");
  const earlyReturns = input.adjustments.filter((item) => item.type === "EARLY_RETURN");
  if (replacements.length > 1) throw new Error("Mais de um ajuste substitutivo para o mesmo ativo e competência.");
  if (earlyReturns.length > 1) throw new Error("Mais de uma devolução antecipada para o mesmo ativo e competência.");
  const replacementAmountCents = replacements[0] ? replacements[0].amountCents * replacements[0].quantity : null;
  const isReplacement = replacementAmountCents !== null;
  const earlyReturnAmountCents = earlyReturns[0] ? earlyReturns[0].amountCents * earlyReturns[0].quantity : null;
  const isEarlyReturn = earlyReturnAmountCents !== null;
  let recurring = proportionalBaseAmountCents;
  if (replacementAmountCents !== null) recurring = replacementAmountCents;
  if (earlyReturnAmountCents !== null) recurring = 0;
  let debits = 0;
  let credits = 0;
  let discounts = 0;
  for (const adjustment of input.adjustments) {
    if (!Number.isSafeInteger(adjustment.amountCents) || adjustment.amountCents <= 0 || !Number.isInteger(adjustment.quantity) || adjustment.quantity <= 0) throw new Error("Ajuste financeiro inválido.");
    if (adjustment.type === "REPLACEMENT" || adjustment.type === "PROPORTIONAL_OVERRIDE") continue;
    const amount = adjustment.amountCents * adjustment.quantity;
    if (adjustment.type === "CREDIT") credits += amount;
    else if (adjustment.type === "EARLY_RETURN") debits += amount;
    else if (adjustment.type === "DISCOUNT") discounts += amount;
    else debits += amount;
  }
  const available = recurring + debits;
  const effectiveCredits = Math.min(credits, available);
  const afterCredits = available - effectiveCredits;
  const effectiveDiscounts = Math.min(discounts, afterCredits);
  const finalAmountCents = afterCredits - effectiveDiscounts;
  const cappedCreditCents = credits + discounts - effectiveCredits - effectiveDiscounts;
  return {
    // A replacement is not rent plus a surcharge. Its full value must remain
    // visibly in the "Ajustes" column so the client can reconcile it with
    // the theft/loss record without a hidden rental component.
    baseMonthlyPriceCents: isReplacement || isEarlyReturn ? 0 : input.pricingRule.monthlyPriceCents, billableStartDate, billableEndDate: input.period.endDate,
    totalDaysInPeriod, billableDays, proportionalBaseAmountCents: isReplacement || isEarlyReturn ? 0 : proportionalBaseAmountCents, adjustmentsTotalCents: finalAmountCents - (isReplacement || isEarlyReturn ? 0 : proportionalBaseAmountCents),
    finalAmountCents, cappedCreditCents, debitsAmountCents: debits + (isReplacement ? recurring : 0),
    creditsAmountCents: effectiveCredits, discountAmountCents: effectiveDiscounts,
    calculationReason: earlyReturns[0]
      ? `Devolução antecipada em ${earlyReturns[0].effectiveDate?.split("-").reverse().join("/") ?? "data informada"}: cobrança limitada ao período efetivamente utilizado.`
      : delivered <= periodStart ? "Entrega anterior ou no primeiro dia: mês integral." : `Entrega durante a competência: ${billableDays} de ${totalDaysInPeriod} dias.`,
    calculationVersion: "billing-engine-v1",
  };
}
