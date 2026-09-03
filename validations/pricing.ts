import { z } from "zod";
import { parseBrlInput } from "../features/pricing/domain/pricing";

function isValidIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

const isoDate = z.string().refine(isValidIsoDate, "Informe uma data válida.");

export const pricingRuleSchema = z.object({
  assetTypeId: z.string().uuid(),
  billingEnabled: z.boolean(),
  monthlyPrice: z.string(),
  effectiveFrom: isoDate,
  effectiveTo: z.union([isoDate, z.literal("")]).transform((value) => value || null),
  description: z.string().trim().max(1000).transform((value) => value || null),
}).superRefine((value, context) => {
  if (value.billingEnabled) {
    try { parseBrlInput(value.monthlyPrice); }
    catch (error) { context.addIssue({ code: z.ZodIssueCode.custom, path: ["monthlyPrice"], message: error instanceof Error ? error.message : "Valor inválido." }); }
  }
  if (value.effectiveTo && value.effectiveTo < value.effectiveFrom) context.addIssue({ code: z.ZodIssueCode.custom, path: ["effectiveTo"], message: "O fim da vigência não pode preceder o início." });
});
