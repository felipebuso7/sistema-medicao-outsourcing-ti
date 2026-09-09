export type ExternalAsset = {
  externalAssetId?: string;
  enabled: boolean | null;
  hostname: string | null;
  sourceType: string;
  description: string | null;
  purchaseCost: string | null;
  purchasedAt: string | null;
  manufacturer: string | null;
  model: string | null;
  employeeName: string | null;
  invoice: string | null;
  patrimony: string | null;
  guarantee: string | null;
  sourceExpirationDate: string | null;
  deliveredAt: string | null;
  serial: string | null;
  sourceCompanyName: string | null;
  sourceDepartmentName: string | null;
  supplier: string | null;
  sourcePayload: Record<string, unknown>;
};

export type NormalizedAsset = ExternalAsset & {
  externalKey: string;
  externalKeyStrategy: "EXTERNAL_ID" | "SERIAL" | "PATRIMONY" | "HOSTNAME";
  normalizedSourceType: string;
  sourceHash: string;
};

export type InventoryFetchResult = {
  assets: ExternalAsset[];
  rejected: Array<{ rowIndex: number; code: string; message: string; payload: unknown }>;
  receivedCount: number;
  durationMs: number;
};

export interface InventoryProvider {
  readonly name: string;
  fetchAssets(): Promise<InventoryFetchResult>;
}
