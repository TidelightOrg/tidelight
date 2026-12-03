import { describeInstrumentFreshness, type InstrumentFreshness } from "./instrument-identity.ts";

export const ORDER_QUOTE_FUTURE_SKEW_MS = 5_000;
export const FUTURES_PAPER_QUOTE_MAX_AGE_MS = 60_000;
export const FUTURES_LIVE_QUOTE_MAX_AGE_MS = 30_000;
export const NIGHTWATCH_EXIT_QUOTE_MAX_AGE_MS = 120_000;

export function describeMarketQuoteFreshness(
  providerTimestampMs: number | null | undefined,
  evaluatedAtMs: number,
  staleAfterMs: number,
): InstrumentFreshness {
  return describeInstrumentFreshness({
    providerTimestampMs: typeof providerTimestampMs === "number" ? providerTimestampMs : null,
    evaluatedAtMs,
    staleAfterMs,
    futureSkewMs: ORDER_QUOTE_FUTURE_SKEW_MS,
  });
}

export function isFreshMarketQuote(
  price: number | null | undefined,
  providerTimestampMs: number | null | undefined,
  evaluatedAtMs: number,
  staleAfterMs: number,
): boolean {
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return false;
  return describeMarketQuoteFreshness(providerTimestampMs, evaluatedAtMs, staleAfterMs).status === "fresh";
}
