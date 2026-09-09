import { createHash } from "node:crypto";
import type { ExternalAsset, NormalizedAsset } from "@/types/inventory";

export class MissingStableAssetKeyError extends Error {
  constructor() {
    super("Ativo sem ID externo, serial ou patrimônio; vínculo seguro impossível.");
    this.name = "MissingStableAssetKeyError";
  }
}

function normalizeIdentifier(value: string) {
  return value.trim().toLocaleUpperCase("pt-BR").replace(/\s+/g, " ");
}

export function normalizeSourceName(value: string) {
  return value.trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
}

function stableSerialization(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableSerialization).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableSerialization(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function buildExternalKey(asset: ExternalAsset) {
  if (asset.externalAssetId) return { externalKey: `id:${normalizeIdentifier(asset.externalAssetId)}`, externalKeyStrategy: "EXTERNAL_ID" as const };
  if (asset.serial) return { externalKey: `serial:${normalizeIdentifier(asset.serial)}`, externalKeyStrategy: "SERIAL" as const };
  if (asset.patrimony) return { externalKey: `patrimony:${normalizeIdentifier(asset.patrimony)}`, externalKeyStrategy: "PATRIMONY" as const };
  if (asset.hostname) return { externalKey: `hostname:${normalizeIdentifier(asset.hostname)}`, externalKeyStrategy: "HOSTNAME" as const };
  throw new MissingStableAssetKeyError();
}

export function normalizeAsset(asset: ExternalAsset): NormalizedAsset {
  const key = buildExternalKey(asset);
  return {
    ...asset,
    ...key,
    normalizedSourceType: normalizeSourceName(asset.sourceType),
    sourceHash: createHash("sha256").update(stableSerialization(asset)).digest("hex"),
  };
}
