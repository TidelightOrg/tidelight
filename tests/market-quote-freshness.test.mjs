import assert from "node:assert/strict";
import test from "node:test";
import {
  FUTURES_LIVE_QUOTE_MAX_AGE_MS,
  FUTURES_PAPER_QUOTE_MAX_AGE_MS,
  NIGHTWATCH_EXIT_QUOTE_MAX_AGE_MS,
  ORDER_QUOTE_FUTURE_SKEW_MS,
  isFreshMarketQuote,
} from "../lib/market-quote-freshness.ts";

const now = 1_800_000_000_000;

test("market order quotes accept the configured age and small clock skew", () => {
  assert.equal(isFreshMarketQuote(100, now - FUTURES_PAPER_QUOTE_MAX_AGE_MS, now, FUTURES_PAPER_QUOTE_MAX_AGE_MS), true);
  assert.equal(isFreshMarketQuote(100, now + ORDER_QUOTE_FUTURE_SKEW_MS, now, FUTURES_PAPER_QUOTE_MAX_AGE_MS), true);
});

test("market order quotes reject stale and materially future timestamps", () => {
  assert.equal(isFreshMarketQuote(100, now - FUTURES_PAPER_QUOTE_MAX_AGE_MS - 1, now, FUTURES_PAPER_QUOTE_MAX_AGE_MS), false);
  assert.equal(isFreshMarketQuote(100, now + ORDER_QUOTE_FUTURE_SKEW_MS + 1, now, FUTURES_PAPER_QUOTE_MAX_AGE_MS), false);
});

test("market order quotes require a positive price and known timestamp", () => {
  for (const price of [null, undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(isFreshMarketQuote(price, now, now, FUTURES_PAPER_QUOTE_MAX_AGE_MS), false);
  }
  for (const timestamp of [null, undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(isFreshMarketQuote(100, timestamp, now, FUTURES_PAPER_QUOTE_MAX_AGE_MS), false);
  }
});

test("caller-specific maximum quote ages remain explicit", () => {
  assert.equal(FUTURES_LIVE_QUOTE_MAX_AGE_MS, 30_000);
  assert.equal(FUTURES_PAPER_QUOTE_MAX_AGE_MS, 60_000);
  assert.equal(NIGHTWATCH_EXIT_QUOTE_MAX_AGE_MS, 120_000);
});
