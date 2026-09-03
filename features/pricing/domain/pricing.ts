export type PricingInterval = { effectiveFrom: string; effectiveTo: string | null };

export function parseBrlInput(value: string): string {
  const clean = value.trim().replace(/R\$\s?/gi, "").replace(/\s/g, "");
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) throw new Error("Informe um valor monetário válido.");
  const number = Number(normalized);
  if (!Number.isFinite(number) || number <= 0 || number > 999_999_999_999.99) throw new Error("O valor deve ser maior que zero.");
  return number.toFixed(2);
}

export function intervalsOverlap(left: PricingInterval, right: PricingInterval) {
  const leftEnd = left.effectiveTo ?? "9999-12-31";
  const rightEnd = right.effectiveTo ?? "9999-12-31";
  return left.effectiveFrom <= rightEnd && right.effectiveFrom <= leftEnd;
}

export function formatBrl(value: string | number | null) {
  if (value === null) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
}
