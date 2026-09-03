export type PriceCandidate = {
  amountCents: number;
  companyId: string | null;
  orgUnitId: string | null;
  validFrom: Date;
  validUntil: Date | null;
  priority: number;
};

export type ChargeNature = "NORMAL" | "DEBIT" | "CREDIT" | "REPLACEMENT";

export function competenceBounds(competence: string) {
  if (!/^\d{4}-\d{2}$/.test(competence)) throw new Error("Competência inválida. Use AAAA-MM.");
  const [year, month] = competence.split("-").map(Number);
  if (month < 1 || month > 12) throw new Error("Competência inválida. Use AAAA-MM.");
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))
  };
}

export function resolvePrice(
  prices: PriceCandidate[],
  context: { companyId: string; orgUnitId: string; at: Date }
) {
  const valid = prices
    .filter((p) => p.validFrom <= context.at && (!p.validUntil || p.validUntil >= context.at))
    .filter((p) => !p.companyId || p.companyId === context.companyId)
    .filter((p) => !p.orgUnitId || p.orgUnitId === context.orgUnitId)
    .sort((a, b) => {
      const specificityA = Number(Boolean(a.companyId)) + Number(Boolean(a.orgUnitId)) * 2;
      const specificityB = Number(Boolean(b.companyId)) + Number(Boolean(b.orgUnitId)) * 2;
      return specificityB - specificityA || b.priority - a.priority || +b.validFrom - +a.validFrom;
    });
  return valid[0] ?? null;
}

export function applyAdjustment(baseCents: number, nature: ChargeNature, adjustmentCents: number) {
  if (nature === "REPLACEMENT") return Math.max(0, adjustmentCents);
  if (nature === "DEBIT") return baseCents + adjustmentCents;
  if (nature === "CREDIT") return Math.max(0, baseCents - adjustmentCents);
  return baseCents;
}

export function isBillable(
  asset: { status: string; billableFrom: Date | null; billableUntil: Date | null },
  competence: string
) {
  const { start, end } = competenceBounds(competence);
  return (
    asset.status === "ACTIVE" &&
    (!asset.billableFrom || asset.billableFrom <= end) &&
    (!asset.billableUntil || asset.billableUntil >= start)
  );
}

export function money(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

export function currentCompetence(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
