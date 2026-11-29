import { milldeskAssetSchema, milldeskResponseSchema } from "../../../validations/inventory";
import type { ExternalAsset, InventoryFetchResult, InventoryProvider } from "@/types/inventory";
import { normalizeBillingDeliveryDate } from "@/features/billing/domain/delivery-date";

type FetchLike = typeof fetch;
type Sleep = (milliseconds: number) => Promise<void>;

export class InventoryProviderError extends Error {
  constructor(message: string, public readonly code: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "InventoryProviderError";
  }
}

type ProviderOptions = {
  url: string;
  token?: string;
  timeoutMs?: number;
  maxAttempts?: number;
  fetchFn?: FetchLike;
  sleep?: Sleep;
};

function validDate(year: number, month: number, day: number) {
  if (year < 2000 || year > 2100) return null;
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (candidate.getUTCFullYear() !== year || candidate.getUTCMonth() !== month - 1 || candidate.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseDate(value: string | null) {
  if (!value) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const brazilian = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (brazilian) return validDate(Number(brazilian[3]), Number(brazilian[2]), Number(brazilian[1]));
  return null;
}

function parseMoney(value: string | null) {
  if (!value) return null;
  const normalized = value.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed.toFixed(2) : null;
}

function mapAsset(raw: unknown): ExternalAsset {
  const parsed = milldeskAssetSchema.parse(raw);
  return {
    externalAssetId: parsed.external_asset_id ?? parsed.id ?? undefined,
    enabled: parsed.enabled,
    hostname: parsed.asset,
    sourceType: parsed.type ?? "Não informado",
    description: parsed.comment,
    purchaseCost: parseMoney(parsed.cost),
    purchasedAt: parseDate(parsed.purchase),
    manufacturer: parsed.manufacturer,
    model: parsed.model,
    employeeName: parsed.identifier,
    invoice: parsed.invoice,
    patrimony: parsed.patrimony,
    guarantee: parsed.guarantee,
    sourceExpirationDate: parseDate(parsed.expiration_date),
    // Regra de negócio Servicia: apesar do nome legado, expiration_date é
    // preenchido no Milldesk com a data de entrega ao colaborador.
    // É a fonte oficial do início da cobrança proporcional.
    deliveredAt: normalizeBillingDeliveryDate(parseDate(parsed.expiration_date)),
    serial: parsed.serial,
    sourceCompanyName: parsed.location,
    sourceDepartmentName: parsed.department,
    supplier: parsed.supplier,
    sourcePayload: parsed,
  };
}

export class MilldeskInventoryProvider implements InventoryProvider {
  readonly name = "MILLDESK";
  private readonly timeoutMs: number;
  private readonly maxAttempts: number;
  private readonly fetchFn: FetchLike;
  private readonly sleep: Sleep;

  constructor(private readonly options: ProviderOptions) {
    // The Milldesk endpoint has shown intermittent availability during the
    // early-morning cron window. Keep the normal request bounded, but allow
    // the scheduled job enough time to recover without requiring a manual run.
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxAttempts = options.maxAttempts ?? 5;
    this.fetchFn = options.fetchFn ?? fetch;
    this.sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  }

  async fetchAssets(): Promise<InventoryFetchResult> {
    const startedAt = performance.now();
    const requestUrl = this.options.url.includes("{token}")
      ? this.options.url.replace("{token}", encodeURIComponent(this.options.token ?? ""))
      : this.options.url;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (!this.options.url.includes("{token}") && this.options.token) {
      headers.Authorization = `Bearer ${this.options.token}`;
    }

    let lastError: unknown;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        const response = await this.fetchFn(requestUrl, { headers, cache: "no-store", signal: AbortSignal.timeout(this.timeoutMs) });
        if (!response.ok) {
          const transient = response.status === 429 || response.status >= 500;
          if (!transient) throw new InventoryProviderError(`API recusou a requisição (HTTP ${response.status}).`, "HTTP_NON_RETRYABLE");
          throw new InventoryProviderError(`API temporariamente indisponível (HTTP ${response.status}).`, "HTTP_RETRYABLE");
        }

        const rawResponse: unknown = await response.json();
        const rows = milldeskResponseSchema.parse(rawResponse);
        const assets: ExternalAsset[] = [];
        const rejected: InventoryFetchResult["rejected"] = [];
        rows.forEach((row, rowIndex) => {
          try { assets.push(mapAsset(row)); }
          catch { rejected.push({ rowIndex, code: "INVALID_ASSET", message: "Registro não corresponde ao contrato esperado.", payload: row }); }
        });
        return { assets, rejected, receivedCount: rows.length, durationMs: Math.round(performance.now() - startedAt) };
      } catch (error) {
        if (error instanceof InventoryProviderError && error.code === "HTTP_NON_RETRYABLE") throw error;
        lastError = error;
        if (attempt < this.maxAttempts) {
          // Exponential backoff: 5s, 10s, 20s and 40s (+ jitter).
          await this.sleep(5_000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 500));
        }
      }
    }

    const cause = lastError instanceof InventoryProviderError
      ? lastError.message
      : lastError instanceof Error
        ? lastError.message
        : "erro desconhecido";
    throw new InventoryProviderError(`Não foi possível consultar o inventário após as tentativas previstas: ${cause}`, "FETCH_FAILED", { cause: lastError });
  }
}
