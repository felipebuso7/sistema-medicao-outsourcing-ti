import { milldeskAssetSchema, milldeskResponseSchema } from "../../../validations/inventory";
import type { ExternalAsset, InventoryFetchResult, InventoryProvider } from "@/types/inventory";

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

function parseDate(value: string | null) {
  if (!value) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const brazilian = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (brazilian) return `${brazilian[3]}-${brazilian[2]}-${brazilian[1]}`;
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
    deliveredAt: parseDate(parsed.expiration_date),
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
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.maxAttempts = options.maxAttempts ?? 3;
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
        if (attempt < this.maxAttempts) await this.sleep(250 * 2 ** (attempt - 1) + Math.floor(Math.random() * 100));
      }
    }

    throw new InventoryProviderError("Não foi possível consultar o inventário após as tentativas previstas.", "FETCH_FAILED", { cause: lastError });
  }
}
