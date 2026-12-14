import { createHash } from "node:crypto";
import {
  buildMarketInstrumentId,
  isMarketInstrumentDescriptorV1,
  type MarketInstrumentDescriptorV1,
} from "./market-instrument-schema.ts";
import type { MarketInstrumentSnapshot } from "./market-instrument-registry.ts";

export const KRAKEN_ASSET_PAIRS_ENDPOINT = "https://api.kraken.com/0/public/AssetPairs";
export const KRAKEN_ASSET_PAIRS_REQUEST_URL = `${KRAKEN_ASSET_PAIRS_ENDPOINT}?aclass_base=tokenized_asset`;
export const KRAKEN_ASSET_PAIRS_DOCS = "https://docs.kraken.com/api-reference/market-data/get-tradable-asset-pairs";
export const KRAKEN_INSTRUMENT_SOURCE_ID = "kraken_public_asset_pairs";
export const KRAKEN_INSTRUMENT_STALE_AFTER_MS = 60 * 60 * 1000;
export const KRAKEN_ACTIVE_LISTING_STATUSES = ["online", "cancel_only", "post_only", "limit_only", "reduce_only"] as const;
export const KRAKEN_INACTIVE_LISTING_STATUSES = [] as const;
export const KRAKEN_ABSENCE_MEANS_INACTIVE = false;

export type KrakenInstrumentCatalogStatus = "available" | "partial" | "empty" | "rate_limited" | "unavailable";
export type KrakenInstrumentRequestScope = "all_tokenized_assets" | "filtered";
export type KrakenCommercialPermission = "prior_permission_required" | "approved" | "denied";

export const KRAKEN_COMMERCIAL_PERMISSION: KrakenCommercialPermission = "prior_permission_required";

export function isKrakenMarketDataClearedForCommercialUse(permission: KrakenCommercialPermission = KRAKEN_COMMERCIAL_PERMISSION) {
  return permission === "approved";
}

export type KrakenAssetPairSourceRecord = {
  resultKey: string;
  altname: string | null;
  wsname: string | null;
  aclass_base: string;
  base: string | null;
  aclass_quote: string | null;
  quote: string | null;
  status: string | null;
  execution_venue: string | null;
  sourceUrl: string;
  observedAt: string;
  providerTimestamp: null;
};

export type KrakenInstrumentCatalogEntry = {
  instrument: MarketInstrumentDescriptorV1;
  sourceRecord: KrakenAssetPairSourceRecord;
};

export type KrakenInstrumentCatalogResult = {
  provider: "Kraken";
  product: "tokenized_asset";
  status: KrakenInstrumentCatalogStatus;
  commercialPermission: KrakenCommercialPermission;
  snapshot: MarketInstrumentSnapshot;
  observedAt: string;
  instruments: KrakenInstrumentCatalogEntry[];
  rejectedRowCount: number;
  warnings: string[];
};

type KrakenAssetPairsPayload = { error?: unknown; result?: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || (typeof value === "string" && value.trim() !== "");
}

function optionalString(value: string | null | undefined): string | null {
  return typeof value === "string" ? value : null;
}

function observationTime(value: number): string {
  if (!Number.isSafeInteger(value) || value <= 0 || !Number.isFinite(new Date(value).getTime())) {
    throw new Error("Kraken catalog observation time must be a positive UTC timestamp.");
  }
  return new Date(value).toISOString();
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (isRecord(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

function snapshotId(outcome: MarketInstrumentSnapshot["outcome"], sourceUrl: string, records: readonly KrakenAssetPairSourceRecord[]): string {
  const normalizedRecords = records.map(record => ({
    resultKey: record.resultKey,
    altname: record.altname,
    wsname: record.wsname,
    aclass_base: record.aclass_base,
    base: record.base,
    aclass_quote: record.aclass_quote,
    quote: record.quote,
    status: record.status,
    execution_venue: record.execution_venue,
  }))
    .sort((left, right) => left.resultKey.localeCompare(right.resultKey));
  const digest = createHash("sha256").update(stableJson({ product: "tokenized_asset", outcome, sourceUrl, records: normalizedRecords })).digest("hex");
  return `kraken-tokenized-assets:${digest}`;
}

function catalogResult(input: {
  observedAt: string;
  staleAfterMs: number;
  outcome: MarketInstrumentSnapshot["outcome"];
  sourceUrl: string;
  instruments: KrakenInstrumentCatalogEntry[];
  rejectedRowCount?: number;
  warnings?: string[];
  digestRecords?: readonly KrakenAssetPairSourceRecord[];
}): KrakenInstrumentCatalogResult {
  const { observedAt, staleAfterMs, outcome, sourceUrl, instruments } = input;
  const snapshot: MarketInstrumentSnapshot = {
    snapshotId: snapshotId(outcome, sourceUrl, input.digestRecords ?? instruments.map(item => item.sourceRecord)),
    sourceId: KRAKEN_INSTRUMENT_SOURCE_ID,
    sourceUrl,
    coverage: { providerId: "kraken", venueId: "kraken", venueProductId: "tokenized_asset" },
    observedAt,
    providerTimestamp: null,
    outcome,
    staleAfterMs,
    instruments: instruments.map(item => item.instrument),
  };
  const status: KrakenInstrumentCatalogStatus = outcome === "complete" ? "available"
    : outcome === "partial" ? "partial"
      : outcome === "empty" ? "empty"
        : outcome === "rate_limited" ? "rate_limited" : "unavailable";
  return {
    provider: "Kraken",
    product: "tokenized_asset",
    status,
    commercialPermission: KRAKEN_COMMERCIAL_PERMISSION,
    snapshot,
    observedAt,
    instruments,
    rejectedRowCount: input.rejectedRowCount ?? 0,
    warnings: input.warnings ?? [],
  };
}

function rowStringFieldsValid(row: Record<string, unknown>): boolean {
  return ["altname", "wsname", "aclass_base", "base", "aclass_quote", "quote", "status", "execution_venue"]
    .every(key => isOptionalString(row[key]));
}

function readSourceRecord(resultKey: string, row: Record<string, unknown>, sourceUrl: string, observedAt: string): KrakenAssetPairSourceRecord | null {
  if (!resultKey.trim() || !rowStringFieldsValid(row) || row.aclass_base !== "tokenized_asset") return null;
  return {
    resultKey,
    altname: optionalString(row.altname as string | null | undefined),
    wsname: optionalString(row.wsname as string | null | undefined),
    aclass_base: "tokenized_asset",
    base: optionalString(row.base as string | null | undefined),
    aclass_quote: optionalString(row.aclass_quote as string | null | undefined),
    quote: optionalString(row.quote as string | null | undefined),
    status: optionalString(row.status as string | null | undefined),
    execution_venue: optionalString(row.execution_venue as string | null | undefined),
    sourceUrl,
    observedAt,
    providerTimestamp: null,
  };
}

function descriptorFor(source: KrakenAssetPairSourceRecord): MarketInstrumentDescriptorV1 | null {
  const identity = {
    providerId: "kraken",
    venueId: "kraken",
    venueProductId: "tokenized_asset",
    nativeInstrumentId: source.resultKey,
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
    baseUnit: source.base,
    priceUnit: source.quote,
    quoteCurrency: source.quote,
    settlementCurrency: null,
    venueStatus: source.status,
    contract: null,
    riskFlags: ["tokenized", "underlying_unverified", "eligibility_unverified", "session_unverified"],
    evidence: [{
      kind: "catalog",
      sourceUrl: source.sourceUrl,
      observedAt: source.observedAt,
      providerTimestamp: null,
      effectiveAt: null,
      publisher: "Kraken",
      recordId: source.resultKey,
    }],
  };
  return isMarketInstrumentDescriptorV1(instrument) ? instrument : null;
}

function apiFailureOutcome(payload: unknown): "rate_limited" | "unavailable" {
  if (!isRecord(payload) || !Array.isArray(payload.error)) return "unavailable";
  return payload.error.some(value => typeof value === "string" && /rate.?limit|throttl|temporary lockout/i.test(value))
    ? "rate_limited" : "unavailable";
}

export function parseKrakenAssetPairsPayload(input: {
  payload: unknown;
  observedAtMs: number;
  staleAfterMs?: number;
  requestScope?: KrakenInstrumentRequestScope;
  sourceUrl?: string;
}): KrakenInstrumentCatalogResult {
  const observedAt = observationTime(input.observedAtMs);
  const staleAfterMs = input.staleAfterMs ?? KRAKEN_INSTRUMENT_STALE_AFTER_MS;
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs <= 0) throw new Error("Kraken catalog stale window must be a positive number of milliseconds.");
  const sourceUrl = input.sourceUrl ?? KRAKEN_ASSET_PAIRS_REQUEST_URL;
  const requestScope = input.requestScope ?? "all_tokenized_assets";
  if (requestScope !== "all_tokenized_assets" && requestScope !== "filtered") throw new Error("Kraken catalog request scope is invalid.");

  if (!isRecord(input.payload) || !Array.isArray(input.payload.error) || !isRecord(input.payload.result) || input.payload.error.length > 0) {
    const outcome = apiFailureOutcome(input.payload);
    return catalogResult({
      observedAt, staleAfterMs, outcome, sourceUrl, instruments: [],
      warnings: [outcome === "rate_limited" ? "Kraken AssetPairs request was rate limited." : "Kraken AssetPairs response was invalid or returned an API error."],
    });
  }

  const rows = Object.entries(input.payload.result);
  if (rows.length === 0) {
    return catalogResult({ observedAt, staleAfterMs, outcome: "empty", sourceUrl, instruments: [] });
  }

  const instruments: KrakenInstrumentCatalogEntry[] = [];
  let rejectedRowCount = 0;
  for (const [resultKey, value] of rows) {
    if (!isRecord(value)) {
      rejectedRowCount += 1;
      continue;
    }
    const sourceRecord = readSourceRecord(resultKey, value, sourceUrl, observedAt);
    const instrument = sourceRecord ? descriptorFor(sourceRecord) : null;
    if (!sourceRecord || !instrument) {
      rejectedRowCount += 1;
      continue;
    }
    instruments.push({ instrument, sourceRecord });
  }

  const requestIsComplete = requestScope === "all_tokenized_assets" && sourceUrl === KRAKEN_ASSET_PAIRS_REQUEST_URL;
  const outcome = rejectedRowCount > 0 || !requestIsComplete ? "partial" : "complete";
  return catalogResult({
    observedAt,
    staleAfterMs,
    outcome,
    sourceUrl,
    instruments,
    rejectedRowCount,
    warnings: outcome === "partial" ? ["Kraken AssetPairs response was partial or filtered; omitted identities cannot be marked inactive."] : [],
    digestRecords: instruments.map(item => item.sourceRecord),
  });
}

export async function getKrakenInstrumentSnapshot(input: {
  fetcher?: typeof fetch;
  now?: () => number;
  staleAfterMs?: number;
  timeoutMs?: number;
} = {}): Promise<KrakenInstrumentCatalogResult> {
  const fetcher = input.fetcher ?? fetch;
  const observedAtMs = (input.now ?? Date.now)();
  const observedAt = observationTime(observedAtMs);
  const staleAfterMs = input.staleAfterMs ?? KRAKEN_INSTRUMENT_STALE_AFTER_MS;
  const timeoutMs = input.timeoutMs ?? 12_000;
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs <= 0) throw new Error("Kraken catalog stale window must be a positive number of milliseconds.");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error("Kraken catalog timeout must be a positive number of milliseconds.");

  const result = (outcome: "rate_limited" | "unavailable", warning: string) => catalogResult({
    observedAt, staleAfterMs, outcome, sourceUrl: KRAKEN_ASSET_PAIRS_REQUEST_URL, instruments: [], warnings: [warning],
  });

  let response: Response;
  try {
    response = await fetcher(KRAKEN_ASSET_PAIRS_REQUEST_URL, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return result("unavailable", "Kraken AssetPairs request failed before a response was received.");
  }
  if (response.status === 429) return result("rate_limited", "Kraken AssetPairs endpoint rate limited the request.");
  if (!response.ok) return result("unavailable", `Kraken AssetPairs endpoint returned HTTP ${response.status}.`);

  let payload: KrakenAssetPairsPayload;
  try {
    payload = await response.json() as KrakenAssetPairsPayload;
  } catch {
    return result("unavailable", "Kraken AssetPairs endpoint returned invalid JSON.");
  }
  return parseKrakenAssetPairsPayload({ payload, observedAtMs, staleAfterMs });
}
