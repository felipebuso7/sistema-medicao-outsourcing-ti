import { z } from "zod";

export function normalizeDocument(value: string) { return value.replace(/\D/g, ""); }
export function normalizeCode(value: string) { return value.trim().toUpperCase().replace(/\s+/g, "-"); }
export function normalizeMappingSource(value: string) { return value.trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " "); }

const optionalText = z.string().trim().max(2000).transform((value) => value || null);
const code = z.string().trim().min(2).max(60).transform(normalizeCode).pipe(z.string().regex(/^[A-Z0-9][A-Z0-9._-]+$/));

export const companySchema = z.object({
  name: z.string().trim().min(2).max(160), legalName: z.string().trim().min(2).max(200),
  document: z.string().trim().max(30).transform((value) => normalizeDocument(value) || null), code,
  billingEnabled: z.boolean(), notes: optionalText,
});

export const billingUnitSchema = z.object({
  companyId: z.string().uuid(), name: z.string().trim().min(2).max(180), code,
  type: z.enum(["PROJECT", "WORKSITE", "DEPARTMENT", "OTHER"]),
  costCenter: z.string().trim().max(100).transform((value) => value || null), billingEnabled: z.boolean(), notes: optionalText,
});

export const billingContactSchema = z.object({
  billingUnitId: z.string().uuid(), name: z.string().trim().min(2).max(160),
  email: z.string().trim().toLowerCase().email().max(254), type: z.enum(["TO", "CC", "BCC"]),
  sendMeasurement: z.boolean(), sendInvoice: z.boolean(),
});

export const mappingRuleSchema = z.object({
  field: z.enum(["COMPANY", "BILLING_UNIT"]), sourceValue: z.string().trim().min(1).max(300),
  companyId: z.string().uuid(), billingUnitId: z.string().uuid().nullable(),
}).superRefine((value, context) => {
  if (value.field === "BILLING_UNIT" && !value.billingUnitId) context.addIssue({ code: z.ZodIssueCode.custom, path: ["billingUnitId"], message: "Selecione uma obra ou departamento." });
  if (value.field === "COMPANY" && value.billingUnitId) context.addIssue({ code: z.ZodIssueCode.custom, path: ["billingUnitId"], message: "Mapeamento de empresa não aceita unidade." });
});
