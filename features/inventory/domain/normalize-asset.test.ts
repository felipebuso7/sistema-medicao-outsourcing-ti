import { describe, expect, it } from "vitest";
import { buildExternalKey, MissingStableAssetKeyError, normalizeAsset } from "./normalize-asset";
import type { ExternalAsset } from "@/types/inventory";

const baseAsset: ExternalAsset = {
  enabled: true, hostname: "NB-01", sourceType: " Notebook  Padrão ", description: null,
  purchaseCost: null, purchasedAt: null, manufacturer: null, model: null, employeeName: null,
  invoice: null, patrimony: "PAT-1", guarantee: null, sourceExpirationDate: null, deliveredAt: null,
  serial: " abc 123 ", sourceCompanyName: null, sourceDepartmentName: null, supplier: null,
  sourcePayload: {},
};

describe("normalização de ativos", () => {
  it("prioriza o identificador externo", () => {
    expect(buildExternalKey({ ...baseAsset, externalAssetId: " 42 " })).toEqual({ externalKey: "id:42", externalKeyStrategy: "EXTERNAL_ID" });
  });
  it("usa serial antes de patrimônio", () => {
    expect(buildExternalKey(baseAsset)).toEqual({ externalKey: "serial:ABC 123", externalKeyStrategy: "SERIAL" });
  });
  it("usa hostname como fallback quando os identificadores patrimoniais estão ausentes", () => {
    expect(buildExternalKey({ ...baseAsset, serial: null, patrimony: null })).toEqual({ externalKey: "hostname:NB-01", externalKeyStrategy: "HOSTNAME" });
  });
  it("rejeita ativo sem nenhum identificador estável", () => {
    expect(() => buildExternalKey({ ...baseAsset, hostname: null, serial: null, patrimony: null })).toThrow(MissingStableAssetKeyError);
  });
  it("produz hash determinístico e normaliza tipo", () => {
    const first = normalizeAsset(baseAsset);
    const second = normalizeAsset({ ...baseAsset, sourcePayload: {} });
    expect(first.sourceHash).toBe(second.sourceHash);
    expect(first.normalizedSourceType).toBe("notebook padrão");
  });
});
