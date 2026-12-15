export type MarketSessionPhase = "regular" | "extended" | "overnight" | "closed" | "unknown";
export type MarketPriceBasis = "last_trade" | "bid" | "ask" | "midpoint" | "official_close" | "nav";
export type QuoteFreshnessStatus = "fresh" | "stale" | "unverified";
export type RetrievalFreshnessStatus = "fresh" | "stale" | "unknown";
export type DistributionPermissionStatus = "approved" | "pending" | "denied";

export type VerifiedUnderlyingReference = {
  assetId: string;
  evidenceUrls: string[];
  verified: boolean;
};

export type SourceAwareMarketQuote = {
  sourceId: string;
  sourceUrl: string;
  instrumentId: string;
  underlying: VerifiedUnderlyingReference | null;
  price: number;
  priceBasis: MarketPriceBasis;
  quoteCurrency: string;
  observedAtMs: number;
  providerTimestampMs: number | null;
  session: MarketSessionPhase;
  distributionPermission: DistributionPermissionStatus;
};

export type QuoteQuality = {
  quoteFreshness: QuoteFreshnessStatus;
  retrievalFreshness: RetrievalFreshnessStatus;
  sessionLabel: string;
  ageMs: number | null;
};

export type PriceComparison =
  | { status: "not_comparable"; reason: "invalid_price" | "invalid_identity" | "invalid_comparison_config" | "underlying_not_verified" | "different_underlying" | "quote_currency_mismatch" | "price_basis_mismatch" | "market_session_mismatch" | "provider_timestamp_missing" | "source_permission_not_cleared" | "stale_quote" | "timestamp_mismatch" }
  | { status: "comparable"; differenceBps: number; thresholdBps: number; discrepancy: boolean };

export const DEFAULT_MARKET_QUOTE_STALE_AFTER_MS = 120_000;
export const DEFAULT_MARKET_OBSERVATION_STALE_AFTER_MS = 120_000;
export const DEFAULT_MARKET_QUOTE_FUTURE_SKEW_MS = 5_000;
export const DEFAULT_MARKET_COMPARISON_WINDOW_MS = 60_000;

const SESSION_LABELS: Record<MarketSessionPhase, string> = {
  regular: "Regular market hours",
  extended: "Extended market hours",
  overnight: "Overnight session",
  closed: "Market closed",
  unknown: "Market session unknown",
};

export function describeSourceAwareQuoteQuality(input: {
  quote: Pick<SourceAwareMarketQuote, "providerTimestampMs" | "observedAtMs" | "session">;
  evaluatedAtMs: number;
  quoteStaleAfterMs?: number;
  observationStaleAfterMs?: number;
  futureSkewMs?: number;
}): QuoteQuality {
  const quoteStaleAfterMs = input.quoteStaleAfterMs ?? DEFAULT_MARKET_QUOTE_STALE_AFTER_MS;
  const observationStaleAfterMs = input.observationStaleAfterMs ?? DEFAULT_MARKET_OBSERVATION_STALE_AFTER_MS;
  const futureSkewMs = input.futureSkewMs ?? DEFAULT_MARKET_QUOTE_FUTURE_SKEW_MS;
  const timestamp = input.quote.providerTimestampMs;
  const hasValidQuoteTimestamp = typeof timestamp === "number"
    && Number.isFinite(timestamp)
    && timestamp > 0
    && Number.isFinite(input.evaluatedAtMs)
    && timestamp <= input.evaluatedAtMs + futureSkewMs;
  const quoteFreshness: QuoteFreshnessStatus = !hasValidQuoteTimestamp
    ? "unverified"
    : input.evaluatedAtMs - timestamp! <= quoteStaleAfterMs
      ? "fresh"
      : "stale";

  const observationTimestamp = input.quote.observedAtMs;
  const validObservationTimestamp = Number.isFinite(observationTimestamp)
    && observationTimestamp > 0
    && Number.isFinite(input.evaluatedAtMs)
    && observationTimestamp <= input.evaluatedAtMs + futureSkewMs;
  const retrievalFreshness: RetrievalFreshnessStatus = !validObservationTimestamp
    ? "unknown"
    : input.evaluatedAtMs - observationTimestamp <= observationStaleAfterMs
      ? "fresh"
      : "stale";
  const ageMs = validObservationTimestamp ? Math.max(0, input.evaluatedAtMs - observationTimestamp) : null;
  const session = SESSION_LABELS[input.quote.session] ? input.quote.session : "unknown";
  return { quoteFreshness, retrievalFreshness, sessionLabel: SESSION_LABELS[session], ageMs };
}

export function compareVerifiedMarketQuotes(input: {
  left: SourceAwareMarketQuote;
  right: SourceAwareMarketQuote;
  evaluatedAtMs: number;
  thresholdBps?: number;
  quoteStaleAfterMs?: number;
  comparisonWindowMs?: number;
}): PriceComparison {
  const { left, right } = input;
  const thresholdBps = input.thresholdBps ?? 100;
  const comparisonWindowMs = input.comparisonWindowMs ?? DEFAULT_MARKET_COMPARISON_WINDOW_MS;
  const quoteStaleAfterMs = input.quoteStaleAfterMs ?? DEFAULT_MARKET_QUOTE_STALE_AFTER_MS;
  if (!Number.isFinite(input.evaluatedAtMs) || input.evaluatedAtMs <= 0
    || !Number.isFinite(thresholdBps) || thresholdBps < 0
    || !Number.isFinite(comparisonWindowMs) || comparisonWindowMs < 0
    || !Number.isFinite(quoteStaleAfterMs) || quoteStaleAfterMs < 0) {
    return { status: "not_comparable", reason: "invalid_comparison_config" };
  }
  if (!isValidPrice(left.price) || !isValidPrice(right.price)) return { status: "not_comparable", reason: "invalid_price" };
  if (left.distributionPermission !== "approved" || right.distributionPermission !== "approved") return { status: "not_comparable", reason: "source_permission_not_cleared" };
  if (!isVerifiedUnderlyingReference(left.underlying) || !isVerifiedUnderlyingReference(right.underlying)) return { status: "not_comparable", reason: "underlying_not_verified" };
  if (left.underlying.assetId !== right.underlying.assetId) return { status: "not_comparable", reason: "different_underlying" };
  if (!isNonEmptyString(left.quoteCurrency) || !isNonEmptyString(right.quoteCurrency) || !isNonEmptyString(left.priceBasis) || !isNonEmptyString(right.priceBasis)) return { status: "not_comparable", reason: "invalid_identity" };
  if (left.quoteCurrency !== right.quoteCurrency) return { status: "not_comparable", reason: "quote_currency_mismatch" };
  if (left.priceBasis !== right.priceBasis) return { status: "not_comparable", reason: "price_basis_mismatch" };
  if (left.session !== right.session || left.session === "unknown") return { status: "not_comparable", reason: "market_session_mismatch" };
  if (!isValidTimestamp(left.providerTimestampMs) || !isValidTimestamp(right.providerTimestampMs)) return { status: "not_comparable", reason: "provider_timestamp_missing" };

  const leftQuality = describeSourceAwareQuoteQuality({ quote: left, evaluatedAtMs: input.evaluatedAtMs, quoteStaleAfterMs });
  const rightQuality = describeSourceAwareQuoteQuality({ quote: right, evaluatedAtMs: input.evaluatedAtMs, quoteStaleAfterMs });
  if (leftQuality.quoteFreshness !== "fresh" || rightQuality.quoteFreshness !== "fresh"
    || leftQuality.retrievalFreshness !== "fresh" || rightQuality.retrievalFreshness !== "fresh") {
    return { status: "not_comparable", reason: "stale_quote" };
  }

  if (Math.abs(left.providerTimestampMs - right.providerTimestampMs) > comparisonWindowMs) return { status: "not_comparable", reason: "timestamp_mismatch" };
  const differenceBps = Math.abs(left.price - right.price) / ((left.price + right.price) / 2) * 10_000;
  if (!Number.isFinite(differenceBps)) return { status: "not_comparable", reason: "invalid_price" };
  return { status: "comparable", differenceBps, thresholdBps, discrepancy: differenceBps > thresholdBps };
}

function isValidPrice(value: number) {
  return Number.isFinite(value) && value > 0;
}

function isValidTimestamp(value: number | null): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isVerifiedUnderlyingReference(value: VerifiedUnderlyingReference | null): value is VerifiedUnderlyingReference {
  return value !== null && typeof value.assetId === "string" && value.verified && value.assetId.trim().length > 0
    && Array.isArray(value.evidenceUrls) && value.evidenceUrls.length > 0 && value.evidenceUrls.every(isHttpsEvidenceUrl);
}

function isHttpsEvidenceUrl(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
