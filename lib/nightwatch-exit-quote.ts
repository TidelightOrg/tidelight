import { isFreshMarketQuote, NIGHTWATCH_EXIT_QUOTE_MAX_AGE_MS } from "./market-quote-freshness.ts";

export function isFreshNightwatchExitQuote(price: number | null, providerTimestamp: number | null, now = Date.now()): boolean {
  return isFreshMarketQuote(price, providerTimestamp, now, NIGHTWATCH_EXIT_QUOTE_MAX_AGE_MS);
}
