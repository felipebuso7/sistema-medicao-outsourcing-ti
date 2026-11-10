import { z } from "zod";

const nullableText = z.union([z.string(), z.number(), z.null(), z.undefined()]).transform((value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.length ? text : null;
});

const enabledValue = z.union([z.boolean(), z.number(), z.string(), z.null(), z.undefined()]).transform((value) => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  return ["true", "1", "sim", "ativo", "enabled"].includes(value.trim().toLowerCase());
});

export const milldeskAssetSchema = z.object({
  id: nullableText.optional(),
  external_asset_id: nullableText.optional(),
  enabled: enabledValue,
  asset: nullableText,
  type: nullableText,
  comment: nullableText.default(null),
  cost: nullableText.default(null),
  purchase: nullableText.default(null),
  manufacturer: nullableText.default(null),
  model: nullableText.default(null),
  identifier: nullableText.default(null),
  invoice: nullableText.default(null),
  patrimony: nullableText.default(null),
  guarantee: nullableText.default(null),
  expiration_date: nullableText,
  serial: nullableText,
  location: nullableText.default(null),
  department: nullableText.default(null),
  supplier: nullableText.default(null),
}).passthrough();

export const milldeskResponseSchema = z.array(z.unknown());
