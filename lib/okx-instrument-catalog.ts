import { createHash } from "node:crypto";
import {
  buildMarketInstrumentId,
  isMarketInstrumentDescriptorV1,
  type MarketInstrumentDescriptorV1,
} from "./market-instrument-schema.ts";
import type { MarketInstrumentSnapshot } from "./market-instrument-registry.ts";

export const OKX_PUBLIC_INSTRUMENTS_ENDPOINT = "https://www.okx.com/api/v5/public/instruments";
export const OKX_PUBLIC_INSTRUMENTS_DOCS = "https://www.okx.com/docs-v5/en/#rest-api-public-data-get-instruments";
export const OKX_PUBLIC_FUNDING_RATE_ENDPOINT = "https://www.okx.com/api/v5/public/funding-rate";
export const OKX_PUBLIC_DATA_DOCS = "https://www.okx.com/docs-v5/en/";
export const OKX_INSTRUMENT_STALE_AFTER_MS = 60 * 60 * 1000;
export const OKX_ACTIVE_LISTING_STATUSES = ["live"] as const;
export const OKX_INACTIVE_LISTING_STATUSES = [] as const;
export const OKX_ABSENCE_MEANS_INACTIVE = false;

export type OkxInstrumentProduct = "SPOT" | "SWAP";
export type OkxInstrumentCatalogStatus = "available" | "partial" | "empty" | "rate_limited" | "unavailable";

export type OkxInstrumentSourceRecord = {
  instId: string;
  instType: string;
  instFamily: string | null;
  uly: string | null;
  category: string | null;
  baseCcy: string | null;
  quoteCcy: string | null;
  settleCcy: string | null;
  ctVal: string | null;
  ctValCcy: string | null;
  ctMult: string | null;
  ctType: string | null;
  state: string;
  listTime: string | null;
  rawProviderRecord: Record<string, unknown>;
};

export type OkxInstrumentCatalogResult = {
  provider: "OKX";
  productType: OkxInstrumentProduct;
  status: OkxInstrumentCatalogStatus;
  snapshot: MarketInstrumentSnapshot;
  observedAt: string;
  instruments: Array<{ instrument: MarketInstrumentDescriptorV1; sourceRecord: OkxInstrumentSourceRecord }>;
  rejectedRowCount: number;
  warnings: string[];
};

type OkxInstrumentRow = Record<string, unknown>;
type OkxApiEnvelope = { code?: unknown; msg?: unknown; data?: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function providerString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function observationTime(value: number): string {
  if (!Number.isSafeInteger(value) || value <= 0 || !Number.isFinite(new Date(value).getTime())) {
    throw new Error("OKX catalog observation time must be a positive UTC timestamp.");
  }
  return new Date(value).toISOString();
}

function decimalMillisToIso(value: string | null): string | null {
  if (!value || !/^\d{1,16}$/.test(value)) return null;
  const numeric = Number(value);
  if (!Number.isSafeInteger(numeric) || numeric <= 0 || !Number.isFinite(new Date(numeric).getTime())) return null;
  return new Date(numeric).toISOString();
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function snapshotId(productType: OkxInstrumentProduct, outcome: MarketInstrumentSnapshot["outcome"], payload: unknown): string {
  const normalizedPayload = Array.isArray(payload) ? payload.map(stableJson).sort() : payload;
  const digest = createHash("sha256").update(stableJson({ productType, outcome, payload: normalizedPayload })).digest("hex");
  return `okx-instruments:${productType}:${digest}`;
}

function sourceUrl(productType: OkxInstrumentProduct): string {
  const url = new URL(OKX_PUBLIC_INSTRUMENTS_ENDPOINT);
  url.searchParams.set("instType", productType);
  return url.toString();
}

function catalogResult(input: {
  productType: OkxInstrumentProduct;
  observedAt: string;
  staleAfterMs: number;
  outcome: MarketInstrumentSnapshot["outcome"];
  instruments: OkxInstrumentCatalogResult["instruments"];
  rejectedRowCount?: number;
  warnings?: string[];
  digestPayload?: unknown;
}): OkxInstrumentCatalogResult {
  const { productType, observedAt, staleAfterMs, outcome, instruments } = input;
  const url = sourceUrl(productType);
  const snapshot: MarketInstrumentSnapshot = {
    snapshotId: snapshotId(productType, outcome, input.digestPayload ?? instruments.map(item => item.sourceRecord.rawProviderRecord)),
    sourceId: "okx_public_instruments",
    sourceUrl: url,
    coverage: { providerId: "okx", venueId: "okx", venueProductId: productType },
    observedAt,
    providerTimestamp: null,
    outcome,
    staleAfterMs,
    instruments: instruments.map(item => item.instrument),
  };
  const status: OkxInstrumentCatalogStatus = outcome === "complete" ? "available"
    : outcome === "partial" ? "partial"
      : outcome === "empty" ? "empty"
        : outcome === "rate_limited" ? "rate_limited" : "unavailable";
  return {
    provider: "OKX",
    productType,
    status,
    snapshot,
    observedAt,
    instruments,
    rejectedRowCount: input.rejectedRowCount ?? 0,
    warnings: input.warnings ?? [],
  };
}

function readSourceRecord(row: OkxInstrumentRow): OkxInstrumentSourceRecord | null {
  const instId = providerString(row.instId);
  const instType = providerString(row.instType);
  const state = providerString(row.state);
  if (!instId || !instType || !state) return null;
  return {
    instId,
    instType,
    instFamily: providerString(row.instFamily),
    uly: providerString(row.uly),
    category: providerString(row.category),
    baseCcy: providerString(row.baseCcy),
    quoteCcy: providerString(row.quoteCcy),
    settleCcy: providerString(row.settleCcy),
    ctVal: providerString(row.ctVal),
    ctValCcy: providerString(row.ctValCcy),
    ctMult: providerString(row.ctMult),
    ctType: providerString(row.ctType),
    state,
    listTime: providerString(row.listTime),
    rawProviderRecord: { ...row },
  };
}

function descriptorFor(source: OkxInstrumentSourceRecord, productType: OkxInstrumentProduct, observedAt: string, url: string): MarketInstrumentDescriptorV1 | null {
  const identity = {
    providerId: "okx",
    venueId: "okx",
    venueProductId: productType,
    nativeInstrumentId: source.instId,
  };
  let id: string;
  try {
    id = buildMarketInstrumentId(identity);
  } catch {
    return null;
  }
  const instrument: MarketInstrumentDescriptorV1 = {
    schemaVersion: "tidelight.market-instrument/v1",
    id,
    ...identity,
    instrumentType: "unknown",
    underlying: null,
    sector: null,
    baseUnit: source.baseCcy,
    priceUnit: source.quoteCcy,
    quoteCurrency: source.quoteCcy,
    settlementCurrency: source.settleCcy,
    venueStatus: source.state,
    contract: null,
    riskFlags: [],
    evidence: [{
      kind: "catalog",
      sourceUrl: url,
      observedAt,
      providerTimestamp: null,
      effectiveAt: decimalMillisToIso(source.listTime),
      publisher: "OKX",
      recordId: source.instId,
    }],
  };
  return isMarketInstrumentDescriptorV1(instrument) ? instrument : null;
}

export function parseOkxInstrumentPayload(input: {
  payload: unknown;
  productType: OkxInstrumentProduct;
  observedAtMs: number;
  staleAfterMs?: number;
}): OkxInstrumentCatalogResult {
  const { productType } = input;
  const observedAt = observationTime(input.observedAtMs);
  const staleAfterMs = input.staleAfterMs ?? OKX_INSTRUMENT_STALE_AFTER_MS;
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs <= 0) throw new Error("OKX catalog stale window must be a positive number of milliseconds.");

  if (!isRecord(input.payload) || input.payload.code !== "0" || !Array.isArray(input.payload.data)) {
    const code = isRecord(input.payload) ? providerString(input.payload.code) : null;
    const outcome = code === "50011" ? "rate_limited" : "unavailable";
    return catalogResult({
      productType, observedAt, staleAfterMs, outcome, instruments: [],
      warnings: [outcome === "rate_limited" ? "OKX public instruments endpoint rate limited the request." : "OKX public instruments response was invalid or returned an API error."],
      digestPayload: { code, data: isRecord(input.payload) && Array.isArray(input.payload.data) ? input.payload.data : null },
    });
  }

  const rows = input.payload.data as unknown[];
  if (rows.length === 0) {
    return catalogResult({ productType, observedAt, staleAfterMs, outcome: "empty", instruments: [], digestPayload: rows });
  }

  const url = sourceUrl(productType);
  const instruments: OkxInstrumentCatalogResult["instruments"] = [];
  let rejectedRowCount = 0;
  for (const value of rows) {
    if (!isRecord(value)) {
      rejectedRowCount += 1;
      continue;
    }
    const source = readSourceRecord(value);
    if (!source || source.instType !== productType) {
      rejectedRowCount += 1;
      continue;
    }
    const instrument = descriptorFor(source, productType, observedAt, url);
    if (!instrument) {
      rejectedRowCount += 1;
      continue;
    }
    instruments.push({ instrument, sourceRecord: source });
  }
  const outcome = rejectedRowCount > 0 ? "partial" : "complete";
  return catalogResult({
    productType,
    observedAt,
    staleAfterMs,
    outcome,
    instruments,
    rejectedRowCount,
    warnings: rejectedRowCount ? [`${rejectedRowCount} OKX instrument row(s) were rejected; omissions cannot verify absence.`] : [],
    digestPayload: rows,
  });
}

export async function getOkxInstrumentSnapshot(input: {
  productType: OkxInstrumentProduct;
  fetcher?: typeof fetch;
  now?: () => number;
  staleAfterMs?: number;
  timeoutMs?: number;
}): Promise<OkxInstrumentCatalogResult> {
  const fetcher = input.fetcher ?? fetch;
  const observedAtMs = (input.now ?? Date.now)();
  const observedAt = observationTime(observedAtMs);
  const staleAfterMs = input.staleAfterMs ?? OKX_INSTRUMENT_STALE_AFTER_MS;
  const timeoutMs = input.timeoutMs ?? 12_000;
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs <= 0) throw new Error("OKX catalog stale window must be a positive number of milliseconds.");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error("OKX catalog timeout must be a positive number of milliseconds.");
  const url = sourceUrl(input.productType);

  let response: Response;
  try {
    response = await fetcher(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return catalogResult({
      productType: input.productType,
      observedAt,
      staleAfterMs,
      outcome: "unavailable",
      instruments: [],
      warnings: ["OKX public instruments request failed before a response was received."],
      digestPayload: { outcome: "unavailable" },
    });
  }
  if (response.status === 429) {
    return catalogResult({
      productType: input.productType,
      observedAt,
      staleAfterMs,
      outcome: "rate_limited",
      instruments: [],
      warnings: ["OKX public instruments endpoint rate limited the request."],
      digestPayload: { status: 429 },
    });
  }
  if (!response.ok) {
    return catalogResult({
      productType: input.productType,
      observedAt,
      staleAfterMs,
      outcome: "unavailable",
      instruments: [],
      warnings: [`OKX public instruments endpoint returned HTTP ${response.status}.`],
      digestPayload: { status: response.status },
    });
  }
  let payload: OkxApiEnvelope;
  try {
    payload = await response.json() as OkxApiEnvelope;
  } catch {
    return catalogResult({
      productType: input.productType,
      observedAt,
      staleAfterMs,
      outcome: "unavailable",
      instruments: [],
      warnings: ["OKX public instruments endpoint returned invalid JSON."],
      digestPayload: { status: response.status, outcome: "invalid_json" },
    });
  }
  return parseOkxInstrumentPayload({ payload, productType: input.productType, observedAtMs, staleAfterMs });
}
