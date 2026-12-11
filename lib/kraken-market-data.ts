import type { DistributionPermissionStatus, MarketSessionPhase, SourceAwareMarketQuote } from "./source-aware-market-data.ts";

export const KRAKEN_ASSET_PAIRS_ENDPOINT = "https://api.kraken.com/0/public/AssetPairs";
export const KRAKEN_TICKER_ENDPOINT = "https://api.kraken.com/0/public/Ticker";
export const KRAKEN_ASSET_PAIRS_DOCS = "https://docs.kraken.com/api-reference/market-data/get-tradable-asset-pairs";
export const KRAKEN_TICKER_DOCS = "https://docs.kraken.com/api-reference/market-data/get-ticker-information";
export const KRAKEN_API_TERMS_DOCS = "https://docs-legacy.kraken.com/api/docs/guides/global-intro/";

export type KrakenTokenizedAssetPair = {
  id: string;
  instrumentType: "tokenized_asset";
  venueId: "kraken";
  venueProductId: string;
  nativeInstrumentId: string;
  underlying: null;
  quoteCurrency: string;
  settlementCurrency: null;
  riskFlags: ["tokenized_asset"];
  venueStatus: string | null;
  availabilityState: "available" | "unavailable" | "unknown";
  evidence: Array<{
    kind: "venue_listing";
    sourceUrl: string;
    observedAt: string;
    providerTimestamp: null;
    effectiveAt: null;
  }>;
};

export type KrakenTickerQuote = SourceAwareMarketQuote & {
  sourceId: "kraken_spot_rest";
  instrumentId: string;
  underlying: null;
  priceBasis: "last_trade";
  providerTimestampMs: null;
  session: MarketSessionPhase;
  distributionPermission: DistributionPermissionStatus;
  availabilityState: "available" | "unavailable" | "unknown";
  bid: number | null;
  ask: number | null;
  midpoint: number | null;
  volume24h: number | null;
};

export type KrakenCommercialPermission = "prior_permission_required" | "approved" | "denied";

export const KRAKEN_COMMERCIAL_PERMISSION: KrakenCommercialPermission = "prior_permission_required";

export function isKrakenMarketDataClearedForCommercialUse(permission: KrakenCommercialPermission = KRAKEN_COMMERCIAL_PERMISSION) {
  return permission === "approved";
}

export function parseKrakenTokenizedAssetPairs(payload: unknown, observedAtMs: number): KrakenTokenizedAssetPair[] {
  if (!isRecord(payload) || !Array.isArray(payload.error) || payload.error.length > 0 || !isRecord(payload.result)) {
    throw new Error("Kraken AssetPairs response is invalid or reports an API error.");
  }
  if (!Number.isSafeInteger(observedAtMs) || observedAtMs <= 0) throw new Error("Kraken pair observation time must be a positive UTC timestamp.");

  const observedAt = new Date(observedAtMs).toISOString();
  return Object.entries(payload.result).flatMap(([pairKey, raw]): KrakenTokenizedAssetPair[] => {
    if (!isRecord(raw) || raw.aclass_base !== "tokenized_asset") return [];
    const nativeInstrumentId = stringValue(raw.base);
    const quoteCurrency = normalizeCurrency(raw.quote);
    const venueProductId = stringValue(raw.wsname) ?? stringValue(raw.altname) ?? pairKey;
    const rawVenueStatus = stringValue(raw.status);
    if (!nativeInstrumentId || !quoteCurrency || !venueProductId) return [];
    return [{
      id: `kraken:tokenized_asset:${pairKey}`,
      instrumentType: "tokenized_asset",
      venueId: "kraken",
      venueProductId,
      nativeInstrumentId,
      underlying: null,
      quoteCurrency,
      settlementCurrency: null,
      riskFlags: ["tokenized_asset"],
      venueStatus: rawVenueStatus,
      availabilityState: availabilityFromVenueStatus(rawVenueStatus),
      evidence: [{
        kind: "venue_listing",
        sourceUrl: `${KRAKEN_ASSET_PAIRS_ENDPOINT}?aclass_base=tokenized_asset&assetVersion=1`,
        observedAt,
        providerTimestamp: null,
        effectiveAt: null,
      }],
    }];
  });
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
  const ticker = Object.values(payload.result).find((value) => isRecord(value) && (value.pair === pair.venueProductId || value.wsname === pair.venueProductId))
    ?? payload.result[pair.venueProductId]
    ?? payload.result[pair.venueProductId.replace("/", "")];
  if (!isRecord(ticker)) throw new Error("Kraken Ticker response did not include the requested pair.");

  const lastTrade = tupleValue(ticker.c, 0);
  if (lastTrade === null || lastTrade <= 0) throw new Error("Kraken Ticker response did not include a valid last-trade price.");
  const bid = positiveTupleValue(ticker.b, 0);
  const ask = positiveTupleValue(ticker.a, 0);
  return {
    sourceId: "kraken_spot_rest",
    sourceUrl: `${KRAKEN_TICKER_ENDPOINT}?asset_class=tokenized_asset&pair=${encodeURIComponent(pair.venueProductId)}`,
    instrumentId: pair.id,
    underlying: null,
    price: lastTrade,
    priceBasis: "last_trade",
    quoteCurrency: pair.quoteCurrency,
    observedAtMs,
    providerTimestampMs: null,
    session: "unknown",
    distributionPermission: "pending",
    availabilityState: pair.availabilityState,
    bid,
    ask,
    midpoint: bid !== null && ask !== null ? (bid + ask) / 2 : null,
    volume24h: tupleValue(ticker.v, 1),
  };
}

function availabilityFromVenueStatus(rawStatus: string | null): "available" | "unavailable" | "unknown" {
  const status = rawStatus?.toLowerCase();
  if (status === "online") return "available";
  if (status === "offline" || status === "delisted" || status === "suspended" || status === "maintenance") return "unavailable";
  return "unknown";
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

function normalizeCurrency(value: unknown): string | null {
  const currency = stringValue(value)?.toUpperCase();
  if (!currency) return null;
  if (currency === "ZUSD") return "USD";
  if (currency === "ZEUR") return "EUR";
  if (currency === "ZGBP") return "GBP";
  if (currency === "ZJPY") return "JPY";
  return currency;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
