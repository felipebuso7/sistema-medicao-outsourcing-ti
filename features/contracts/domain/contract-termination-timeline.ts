export type ContractTerminationTimelineInput = {
  contractStartsAt: string;
  contractEndsAt: string;
  deliveredAt: string | null;
  proposedReturnAt: string;
};

export type ContractTerminationTimeline = {
  contractDays: number;
  deliveredDuringContract: boolean;
  assetUsageDays: number;
  remainingContractDaysAtReturn: number;
  contractDaysBeforeDelivery: number;
  returnAfterContractEnd: boolean;
  requiresCommercialRule: boolean;
};

function parseDate(value: string, field: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${field} inválida.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error(`${field} inválida.`);
  return date;
}

function daysBetweenInclusive(start: Date, end: Date) {
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

function nextDay(value: Date) { return new Date(value.getTime() + 86_400_000); }

/**
 * Calculates only time facts for an early-return review. Monetary impact is
 * deliberately absent until the contract's partial-month and penalty policies
 * have been approved.
 */
export function calculateContractTerminationTimeline(input: ContractTerminationTimelineInput): ContractTerminationTimeline {
  const contractStartsAt = parseDate(input.contractStartsAt, "Data inicial do contrato");
  const contractEndsAt = parseDate(input.contractEndsAt, "Data final do contrato");
  const proposedReturnAt = parseDate(input.proposedReturnAt, "Data de devolução");
  if (contractEndsAt < contractStartsAt) throw new Error("A data final do contrato não pode ser anterior à data inicial.");
  if (!input.deliveredAt) throw new Error("O ativo não possui data de entrega confiável para a simulação.");
  const deliveredAt = parseDate(input.deliveredAt, "Data de entrega do ativo");
  const contractDays = daysBetweenInclusive(contractStartsAt, contractEndsAt);
  const deliveredDuringContract = deliveredAt >= contractStartsAt && deliveredAt <= contractEndsAt;
  const effectiveUsageStart = deliveredAt < contractStartsAt ? contractStartsAt : deliveredAt;
  const effectiveUsageEnd = proposedReturnAt < contractEndsAt ? proposedReturnAt : contractEndsAt;
  const hasUsage = deliveredDuringContract && effectiveUsageEnd >= effectiveUsageStart;
  const assetUsageDays = hasUsage ? daysBetweenInclusive(effectiveUsageStart, effectiveUsageEnd) : 0;
  const remainingContractDaysAtReturn = proposedReturnAt < contractEndsAt ? daysBetweenInclusive(nextDay(proposedReturnAt), contractEndsAt) : 0;
  const contractDaysBeforeDelivery = deliveredAt > contractStartsAt && deliveredAt <= contractEndsAt ? daysBetweenInclusive(contractStartsAt, new Date(deliveredAt.getTime() - 86_400_000)) : 0;
  return { contractDays, deliveredDuringContract, assetUsageDays, remainingContractDaysAtReturn, contractDaysBeforeDelivery, returnAfterContractEnd: proposedReturnAt > contractEndsAt, requiresCommercialRule: true };
}
