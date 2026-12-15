import { isVerifiedUnderlyingReference, type DistributionPermissionStatus, type MarketSessionPhase, type VerifiedUnderlyingReference } from "./source-aware-market-data.ts";

export type OrderBookLevel = { price: number; quantity: number };

export type VenueOrderBookObservation = {
  venueId: string;
  venueProductId: string;
  underlying: VerifiedUnderlyingReference | null;
  quoteCurrency: string;
  baseUnit: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  providerTimestampMs: number | null;
  observedAtMs: number;
  session: MarketSessionPhase;
  distributionPermission: DistributionPermissionStatus;
};

export type VenueLiquidityMetrics = {
  midpoint: number;
  spreadBps: number;
  depthBandBps: number;
  bidDepthQuote: number;
  askDepthQuote: number;
  targetBaseQuantity: number;
  buySlippageBps: number | null;
  sellSlippageBps: number | null;
  bidLevelsUsed: number;
  askLevelsUsed: number;
};

export type VenueLiquidityComparison =
  | { status: "unavailable"; reason: "invalid_inputs" | "source_permission_not_cleared" | "underlying_not_verified" | "different_underlying" | "same_venue" | "quote_currency_mismatch" | "base_unit_mismatch" | "session_mismatch" | "provider_timestamp_missing" | "stale_book" | "timestamp_mismatch" | "invalid_depth" | "crossed_book" | "non_finite_metrics" }
  | {
      status: "available";
      evaluatedAtMs: number;
      timestampSkewMs: number;
      depthBandBps: number;
      targetBaseQuantity: number;
      left: { venueId: string; venueProductId: string; metrics: VenueLiquidityMetrics };
      right: { venueId: string; venueProductId: string; metrics: VenueLiquidityMetrics };
      spreadDifferenceBps: number;
    };

export const MAX_ORDER_BOOK_LEVELS = 100;
const SLIPPAGE_FILL_RELATIVE_TOLERANCE = 1e-12;

export function compareVenueLiquidity(input: {
  left: VenueOrderBookObservation;
  right: VenueOrderBookObservation;
  evaluatedAtMs: number;
  maxBookAgeMs: number;
  maxTimestampSkewMs: number;
  depthBandBps?: number;
  targetBaseQuantity?: number;
}): VenueLiquidityComparison {
  const { left, right } = input;
  const depthBandBps = input.depthBandBps ?? 100;
  const targetBaseQuantity = input.targetBaseQuantity ?? 1;
  if (!Number.isFinite(input.evaluatedAtMs) || input.evaluatedAtMs <= 0
    || !Number.isFinite(input.maxBookAgeMs) || input.maxBookAgeMs < 0
    || !Number.isFinite(input.maxTimestampSkewMs) || input.maxTimestampSkewMs < 0
    || !Number.isFinite(depthBandBps) || depthBandBps < 0 || depthBandBps >= 10_000
    || !Number.isFinite(targetBaseQuantity) || targetBaseQuantity <= 0) {
    return { status: "unavailable", reason: "invalid_inputs" };
  }
  if (left.distributionPermission !== "approved" || right.distributionPermission !== "approved") return { status: "unavailable", reason: "source_permission_not_cleared" };
  if (!isVerifiedUnderlyingReference(left.underlying) || !isVerifiedUnderlyingReference(right.underlying)) return { status: "unavailable", reason: "underlying_not_verified" };
  if (left.underlying.assetId !== right.underlying.assetId) return { status: "unavailable", reason: "different_underlying" };
  if (!isNonEmptyString(left.venueId) || !isNonEmptyString(right.venueId)
    || !isNonEmptyString(left.venueProductId) || !isNonEmptyString(right.venueProductId)
    || !isNonEmptyString(left.quoteCurrency) || !isNonEmptyString(right.quoteCurrency)
    || !isNonEmptyString(left.baseUnit) || !isNonEmptyString(right.baseUnit)) return { status: "unavailable", reason: "invalid_inputs" };
  if (left.venueId.trim().toLowerCase() === right.venueId.trim().toLowerCase()) return { status: "unavailable", reason: "same_venue" };
  if (left.quoteCurrency.trim().toUpperCase() !== right.quoteCurrency.trim().toUpperCase()) return { status: "unavailable", reason: "quote_currency_mismatch" };
  if (left.baseUnit.trim().toLowerCase() !== right.baseUnit.trim().toLowerCase()) return { status: "unavailable", reason: "base_unit_mismatch" };
  if (left.session === "unknown" || right.session === "unknown" || left.session !== right.session) return { status: "unavailable", reason: "session_mismatch" };
  if (!isPositiveTimestamp(left.providerTimestampMs) || !isPositiveTimestamp(right.providerTimestampMs)) return { status: "unavailable", reason: "provider_timestamp_missing" };
  if (!isPositiveTimestamp(left.observedAtMs) || !isPositiveTimestamp(right.observedAtMs)
    || left.providerTimestampMs > input.evaluatedAtMs || right.providerTimestampMs > input.evaluatedAtMs
    || left.observedAtMs > input.evaluatedAtMs || right.observedAtMs > input.evaluatedAtMs
    || input.evaluatedAtMs - left.providerTimestampMs > input.maxBookAgeMs
    || input.evaluatedAtMs - right.providerTimestampMs > input.maxBookAgeMs
    || input.evaluatedAtMs - left.observedAtMs > input.maxBookAgeMs
    || input.evaluatedAtMs - right.observedAtMs > input.maxBookAgeMs) {
    return { status: "unavailable", reason: "stale_book" };
  }
  const timestampSkewMs = Math.abs(left.providerTimestampMs - right.providerTimestampMs);
  if (timestampSkewMs > input.maxTimestampSkewMs) return { status: "unavailable", reason: "timestamp_mismatch" };

  const leftResult = calculateVenueLiquidityMetrics(left, depthBandBps, targetBaseQuantity);
  if (leftResult.status === "unavailable") return leftResult;
  const rightResult = calculateVenueLiquidityMetrics(right, depthBandBps, targetBaseQuantity);
  if (rightResult.status === "unavailable") return rightResult;

  return {
    status: "available",
    evaluatedAtMs: input.evaluatedAtMs,
    timestampSkewMs,
    depthBandBps,
    targetBaseQuantity,
    left: { venueId: left.venueId, venueProductId: left.venueProductId, metrics: leftResult.metrics },
    right: { venueId: right.venueId, venueProductId: right.venueProductId, metrics: rightResult.metrics },
    spreadDifferenceBps: rightResult.metrics.spreadBps - leftResult.metrics.spreadBps,
  };
}

function calculateVenueLiquidityMetrics(book: VenueOrderBookObservation, depthBandBps: number, targetBaseQuantity: number):
  | { status: "available"; metrics: VenueLiquidityMetrics }
  | { status: "unavailable"; reason: "invalid_depth" | "crossed_book" | "non_finite_metrics" } {
  if (!isValidBookSide(book.bids, "descending") || !isValidBookSide(book.asks, "ascending")) return { status: "unavailable", reason: "invalid_depth" };
  if (book.bids[0].price >= book.asks[0].price) return { status: "unavailable", reason: "crossed_book" };
  const midpoint = book.bids[0].price + (book.asks[0].price - book.bids[0].price) / 2;
  const spreadBps = (book.asks[0].price - book.bids[0].price) / midpoint * 10_000;
  const bidFloor = midpoint * (1 - depthBandBps / 10_000);
  const askCeiling = midpoint * (1 + depthBandBps / 10_000);
  const bidDepthQuote = book.bids.filter(level => level.price >= bidFloor).reduce((sum, level) => sum + level.price * level.quantity, 0);
  const askDepthQuote = book.asks.filter(level => level.price <= askCeiling).reduce((sum, level) => sum + level.price * level.quantity, 0);
  const buy = estimateSlippage(book.asks, "buy", targetBaseQuantity, midpoint);
  const sell = estimateSlippage(book.bids, "sell", targetBaseQuantity, midpoint);
  if (![midpoint, spreadBps, bidDepthQuote, askDepthQuote].every(Number.isFinite) || buy.invalid || sell.invalid) {
    return { status: "unavailable", reason: "non_finite_metrics" };
  }
  return {
    status: "available",
    metrics: {
      midpoint,
      spreadBps,
      depthBandBps,
      bidDepthQuote,
      askDepthQuote,
      targetBaseQuantity,
      buySlippageBps: buy.slippageBps,
      sellSlippageBps: sell.slippageBps,
      bidLevelsUsed: sell.levelsUsed,
      askLevelsUsed: buy.levelsUsed,
    },
  };
}

function estimateSlippage(levels: OrderBookLevel[], side: "buy" | "sell", targetBaseQuantity: number, midpoint: number) {
  let remaining = targetBaseQuantity;
  let totalQuote = 0;
  let filledBase = 0;
  let vwap: number | null = null;
  let levelsUsed = 0;
  const fillTolerance = targetBaseQuantity * SLIPPAGE_FILL_RELATIVE_TOLERANCE;
  for (const level of levels) {
    if (remaining <= fillTolerance) break;
    const quantity = Math.min(remaining, level.quantity);
    const quoteValue = quantity * level.price;
    if (!Number.isFinite(quoteValue) || !Number.isFinite(totalQuote + quoteValue)) return { slippageBps: null, levelsUsed, invalid: true };
    totalQuote += quoteValue;
    const nextFilledBase = filledBase + quantity;
    const quantityWeight = quantity / nextFilledBase;
    // A weighted mean avoids deriving a zero VWAP when a positive quote notional underflows.
    const nextVwap: number = vwap === null ? level.price : vwap + (level.price - vwap) * quantityWeight;
    if (!Number.isFinite(nextFilledBase) || nextFilledBase <= 0 || !Number.isFinite(nextVwap)) return { slippageBps: null, levelsUsed, invalid: true };
    filledBase = nextFilledBase;
    vwap = nextVwap;
    remaining -= quantity;
    levelsUsed += 1;
  }
  if (remaining <= fillTolerance && filledBase > 0) {
    remaining = 0;
    filledBase = targetBaseQuantity;
  }
  if (remaining > 0 || filledBase <= 0 || vwap === null) return { slippageBps: null, levelsUsed, invalid: false };
  const slippageBps = side === "buy" ? (vwap - midpoint) / midpoint * 10_000 : (midpoint - vwap) / midpoint * 10_000;
  if (!Number.isFinite(vwap) || !Number.isFinite(slippageBps)) return { slippageBps: null, levelsUsed, invalid: true };
  return { slippageBps, levelsUsed, invalid: false };
}

function isValidBookSide(levels: OrderBookLevel[], ordering: "ascending" | "descending") {
  if (!Array.isArray(levels) || levels.length === 0 || levels.length > MAX_ORDER_BOOK_LEVELS) return false;
  for (let index = 0; index < levels.length; index += 1) {
    const level = levels[index];
    if (!level || !Number.isFinite(level.price) || level.price <= 0 || !Number.isFinite(level.quantity) || level.quantity <= 0) return false;
    const previous = levels[index - 1];
    if (previous && (ordering === "ascending" ? level.price < previous.price : level.price > previous.price)) return false;
  }
  return true;
}

function isPositiveTimestamp(value: number | null): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
