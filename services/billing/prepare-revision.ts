import type { PreviewAdjustment } from "./build-preview";

export type RevisionSource = {
  id: string;
  status: string;
  isActiveVersion: boolean;
  periodStatus: string;
  companyId: string;
  billingUnitId: string;
};

/** Revision retains prior adjustments; corrections are new approved entries.
 * This does not write to the database or change the original billing.
 */
export function prepareRevisionAdjustments(input: {
  source: RevisionSource;
  reason: string;
  assetIds: string[];
  previouslyApplied: PreviewAdjustment[];
  approved: PreviewAdjustment[];
}): PreviewAdjustment[] {
  if (input.source.status !== "CONTESTED" || !input.source.isActiveVersion) {
    throw new Error("Somente o BM ativo em contestação pode ser recalculado.");
  }
  if (!["OPEN", "CALCULATED", "UNDER_REVIEW"].includes(input.source.periodStatus)) {
    throw new Error("A competência não permite revisão.");
  }
  if (input.reason.trim().length < 10 || input.reason.trim().length > 2000) {
    throw new Error("Informe o motivo da revisão com 10 a 2.000 caracteres.");
  }
  const assets = new Set(input.assetIds);
  const result = new Map<string, PreviewAdjustment>();
  const belongs = (adjustment: PreviewAdjustment) => adjustment.scope === "ASSET"
    ? adjustment.assetId !== null && assets.has(adjustment.assetId)
    : adjustment.companyId === input.source.companyId && adjustment.billingUnitId === input.source.billingUnitId;
  for (const adjustment of input.previouslyApplied) {
    if (!belongs(adjustment)) throw new Error("A revisão removeria um ajuste anterior. Revise a alocação do ativo antes de prosseguir.");
    if (result.has(adjustment.id)) throw new Error("Ajuste anterior duplicado.");
    result.set(adjustment.id, { ...adjustment });
  }
  for (const adjustment of input.approved) {
    if (!belongs(adjustment)) continue;
    const previous = result.get(adjustment.id);
    if (previous) {
      if (previous.amountCents !== adjustment.amountCents || previous.quantity !== adjustment.quantity ||
          previous.type !== adjustment.type || previous.scope !== adjustment.scope || previous.assetId !== adjustment.assetId) {
        throw new Error("Ajuste já aplicado não pode ser alterado durante a revisão.");
      }
      continue;
    }
    result.set(adjustment.id, { ...adjustment });
  }
  return [...result.values()].sort((a, b) => a.id.localeCompare(b.id));
}
