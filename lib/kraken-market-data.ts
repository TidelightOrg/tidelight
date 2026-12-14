import type { DistributionPermissionStatus, MarketSessionPhase, SourceAwareMarketQuote } from "./source-aware-market-data.ts";
import {
  type KrakenInstrumentCatalogEntry,
  parseKrakenAssetPairsPayload,
} from "./kraken-instrument-catalog.ts";

export {
  KRAKEN_ASSET_PAIRS_ENDPOINT,
  KRAKEN_ASSET_PAIRS_DOCS,
  KRAKEN_ASSET_PAIRS_REQUEST_URL,
  KRAKEN_INSTRUMENT_SOURCE_ID,
  KRAKEN_INSTRUMENT_STALE_AFTER_MS,
  KRAKEN_ACTIVE_LISTING_STATUSES,
  KRAKEN_INACTIVE_LISTING_STATUSES,
  KRAKEN_ABSENCE_MEANS_INACTIVE,
  KRAKEN_COMMERCIAL_PERMISSION,
  isKrakenMarketDataClearedForCommercialUse,
  getKrakenInstrumentSnapshot,
  parseKrakenAssetPairsPayload,
} from "./kraken-instrument-catalog.ts";
export type {
  KrakenAssetPairSourceRecord,
  KrakenInstrumentCatalogEntry,
  KrakenInstrumentCatalogResult,
  KrakenInstrumentCatalogStatus,
  KrakenInstrumentRequestScope,
  KrakenCommercialPermission,
} from "./kraken-instrument-catalog.ts";

export const KRAKEN_TICKER_ENDPOINT = "https://api.kraken.com/0/public/Ticker";
export const KRAKEN_TICKER_DOCS = "https://docs.kraken.com/api-reference/market-data/get-ticker-information";
export const KRAKEN_API_TERMS_DOCS = "https://docs-legacy.kraken.com/api/docs/guides/global-intro/";

export type KrakenTokenizedAssetPair = KrakenInstrumentCatalogEntry;

export type KrakenTickerQuote = SourceAwareMarketQuote & {
  sourceId: "kraken_spot_rest";
  instrumentId: string;
  underlying: null;
  priceBasis: "last_trade";
  providerTimestampMs: null;
  session: MarketSessionPhase;
  distributionPermission: DistributionPermissionStatus;
  availabilityState: "unknown";
  bid: number | null;
  ask: number | null;
  midpoint: number | null;
  volume24h: number | null;
};

export function parseKrakenTokenizedAssetPairs(payload: unknown, observedAtMs: number): KrakenTokenizedAssetPair[] {
  const result = parseKrakenAssetPairsPayload({ payload, observedAtMs });
  if (result.status === "unavailable" || result.status === "rate_limited") {
    throw new Error("Kraken AssetPairs response is invalid or reports an API error.");
  }
  return result.instruments;
}

export function parseKrakenTickerQuote(input: {
  payload: unknown;
  pair: KrakenTokenizedAssetPair;
  observedAtMs: number;
}): KrakenTickerQuote {
  const { payload, pair, observedAtMs } = input;
  if (!isRecord(payload) || !Array.isArray(payload.error) || payload.error.length > 0 || !isRecord(payload.result)) {
    throw new Error("Kraken Ticker response is invalid or reports an API error.");
  }
  if (!Number.isSafeInteger(observedAtMs) || observedAtMs <= 0) throw new Error("Kraken quote observation time must be a positive UTC timestamp.");
  const quoteCurrency = pair.instrument.quoteCurrency;
  if (!quoteCurrency) throw new Error("Kraken pair quote currency is unknown.");
  const tickerKey = pair.sourceRecord.wsname ?? pair.sourceRecord.altname ?? pair.sourceRecord.resultKey;
  const ticker = Object.values(payload.result).find((value) => isRecord(value) && (value.pair === tickerKey || value.wsname === tickerKey))
    ?? payload.result[tickerKey]
    ?? payload.result[tickerKey.replace("/", "")];
  if (!isRecord(ticker)) throw new Error("Kraken Ticker response did not include the requested pair.");

  const lastTrade = tupleValue(ticker.c, 0);
  if (lastTrade === null || lastTrade <= 0) throw new Error("Kraken Ticker response did not include a valid last-trade price.");
  const bid = positiveTupleValue(ticker.b, 0);
  const ask = positiveTupleValue(ticker.a, 0);
  return {
    sourceId: "kraken_spot_rest",
    sourceUrl: `${KRAKEN_TICKER_ENDPOINT}?asset_class=tokenized_asset&pair=${encodeURIComponent(tickerKey)}`,
    instrumentId: pair.instrument.id,
    underlying: null,
    price: lastTrade,
    priceBasis: "last_trade",
    quoteCurrency,
    observedAtMs,
    providerTimestampMs: null,
    session: "unknown",
    distributionPermission: "pending",
    availabilityState: "unknown",
    bid,
    ask,
    midpoint: bid !== null && ask !== null ? (bid + ask) / 2 : null,
    volume24h: tupleValue(ticker.v, 1),
  };
}

function tupleValue(value: unknown, index: number): number | null {
  if (!Array.isArray(value)) return null;
  const item = value[index];
  const numeric = typeof item === "number" ? item : typeof item === "string" && item.trim() ? Number(item) : Number.NaN;
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
}

function positiveTupleValue(value: unknown, index: number): number | null {
  const numeric = tupleValue(value, index);
  return numeric !== null && numeric > 0 ? numeric : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
