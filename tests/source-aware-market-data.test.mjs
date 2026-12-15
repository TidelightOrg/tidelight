import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MARKET_COMPARISON_WINDOW_MS,
  describeSourceAwareQuoteQuality,
  compareVerifiedMarketQuotes,
} from "../lib/source-aware-market-data.ts";
import { buildMarketInstrumentId } from "../lib/market-instrument-schema.ts";
import {
  KRAKEN_COMMERCIAL_PERMISSION,
  isKrakenMarketDataClearedForCommercialUse,
  parseKrakenTickerQuote,
  parseKrakenTokenizedAssetPairs,
} from "../lib/kraken-market-data.ts";
import {
  syntheticKrakenAssetPairsResponse,
  syntheticKrakenTickerResponse,
  syntheticVerifiedQuoteA,
  syntheticVerifiedQuoteB,
} from "./fixtures/source-aware-market-data.mjs";

const now = 1_800_000_000_000;

test("Kraken compatibility parser uses the shared descriptor and keeps native listing provenance", () => {
  const pairs = parseKrakenTokenizedAssetPairs(syntheticKrakenAssetPairsResponse, now);
  assert.equal(pairs.length, 2);
  const pair = pairs.find(item => item.sourceRecord.base === "TESTx");
  assert.equal(pair.instrument.id, buildMarketInstrumentId({
    providerId: "kraken", venueId: "kraken", venueProductId: "tokenized_asset", nativeInstrumentId: "TESTx/USD",
  }));
  assert.equal(pair.instrument.nativeInstrumentId, "TESTx/USD");
  assert.equal(pair.instrument.venueProductId, "tokenized_asset");
  assert.equal(pair.instrument.instrumentType, "unknown");
  assert.equal(pair.instrument.underlying, null);
  assert.equal(pair.instrument.quoteCurrency, "USD");
  assert.equal(pair.sourceRecord.altname, "TESTxUSD");
  assert.equal(pair.sourceRecord.wsname, "TESTx/USD");
  assert.equal(pair.sourceRecord.sourceUrl, "https://api.kraken.com/0/public/AssetPairs?aclass_base=tokenized_asset");
  assert.equal(pair.sourceRecord.providerTimestamp, null);
  assert.equal(pairs.find(item => item.sourceRecord.base === "MYSTERY")?.instrument.venueStatus, null);
});

test("Kraken ticker parsing preserves price basis and does not invent a provider timestamp", () => {
  const [pair] = parseKrakenTokenizedAssetPairs(syntheticKrakenAssetPairsResponse, now);
  const quote = parseKrakenTickerQuote({ payload: syntheticKrakenTickerResponse, pair, observedAtMs: now });
  assert.equal(quote.price, 101.2);
  assert.equal(quote.priceBasis, "last_trade");
  assert.equal(quote.bid, 101.15);
  assert.equal(quote.ask, 101.25);
  assert.equal(quote.midpoint, 101.2);
  assert.equal(quote.volume24h, 43.5);
  assert.equal(quote.providerTimestampMs, null);
  assert.equal(quote.session, "unknown");
  assert.equal(quote.availabilityState, "unknown");
  assert.match(quote.sourceUrl, /asset_class=tokenized_asset/);
});

test("Kraken parser rejects provider errors, missing requested pairs, and unusable last prices", () => {
  const [pair] = parseKrakenTokenizedAssetPairs(syntheticKrakenAssetPairsResponse, now);
  assert.throws(() => parseKrakenTokenizedAssetPairs({ error: ["EGeneral:Temporary lockout"], result: {} }, now), /API error/);
  assert.throws(() => parseKrakenTickerQuote({ payload: { error: [], result: {} }, pair, observedAtMs: now }), /requested pair/);
  assert.throws(() => parseKrakenTickerQuote({ payload: { error: [], result: { "TESTx/USD": { c: ["0"] } } }, pair, observedAtMs: now }), /valid last-trade price/);
});

test("retrieval age, quote age, and market session are labeled independently", () => {
  const untimestamped = {
    providerTimestampMs: null,
    observedAtMs: now,
    session: "extended",
  };
  assert.deepEqual(describeSourceAwareQuoteQuality({ quote: untimestamped, evaluatedAtMs: now }), {
    quoteFreshness: "unverified",
    retrievalFreshness: "fresh",
    sessionLabel: "Extended market hours",
    ageMs: 0,
  });
  assert.deepEqual(describeSourceAwareQuoteQuality({
    quote: { ...untimestamped, observedAtMs: now - DEFAULT_MARKET_COMPARISON_WINDOW_MS - 1, session: "unknown" },
    evaluatedAtMs: now,
    observationStaleAfterMs: DEFAULT_MARKET_COMPARISON_WINDOW_MS,
  }), {
    quoteFreshness: "unverified",
    retrievalFreshness: "stale",
    sessionLabel: "Market session unknown",
    ageMs: DEFAULT_MARKET_COMPARISON_WINDOW_MS + 1,
  });
  assert.equal(describeSourceAwareQuoteQuality({
    quote: { ...untimestamped, providerTimestampMs: now - 120_001, session: "overnight" },
    evaluatedAtMs: now,
  }).quoteFreshness, "stale");
});

test("cross-venue discrepancy requires verified identity, matching basis/session/currency, and fresh timestamps", () => {
  assert.deepEqual(compareVerifiedMarketQuotes({ left: syntheticVerifiedQuoteA, right: syntheticVerifiedQuoteB, evaluatedAtMs: now }), {
    status: "comparable",
    differenceBps: Math.abs(100 - 101.5) / ((100 + 101.5) / 2) * 10_000,
    thresholdBps: 100,
    discrepancy: true,
  });
  assert.deepEqual(compareVerifiedMarketQuotes({
    left: syntheticVerifiedQuoteA,
    right: { ...syntheticVerifiedQuoteB, underlying: null },
    evaluatedAtMs: now,
  }), { status: "not_comparable", reason: "underlying_not_verified" });
  assert.deepEqual(compareVerifiedMarketQuotes({
    left: syntheticVerifiedQuoteA,
    right: { ...syntheticVerifiedQuoteB, distributionPermission: "pending" },
    evaluatedAtMs: now,
  }), { status: "not_comparable", reason: "source_permission_not_cleared" });
  assert.deepEqual(compareVerifiedMarketQuotes({
    left: syntheticVerifiedQuoteA,
    right: { ...syntheticVerifiedQuoteB, quoteCurrency: "EUR" },
    evaluatedAtMs: now,
  }), { status: "not_comparable", reason: "quote_currency_mismatch" });
  assert.deepEqual(compareVerifiedMarketQuotes({
    left: syntheticVerifiedQuoteA,
    right: { ...syntheticVerifiedQuoteB, underlying: { assetId: "us-etf:REFERENCE", evidenceUrls: ["https://example.test/identity"], verified: true } },
    evaluatedAtMs: now,
  }), { status: "not_comparable", reason: "different_underlying" });
  assert.deepEqual(compareVerifiedMarketQuotes({
    left: syntheticVerifiedQuoteA,
    right: { ...syntheticVerifiedQuoteB, providerTimestampMs: null },
    evaluatedAtMs: now,
  }), { status: "not_comparable", reason: "provider_timestamp_missing" });
  assert.deepEqual(compareVerifiedMarketQuotes({
    left: syntheticVerifiedQuoteA,
    right: { ...syntheticVerifiedQuoteB, session: "extended" },
    evaluatedAtMs: now,
  }), { status: "not_comparable", reason: "market_session_mismatch" });
  assert.deepEqual(compareVerifiedMarketQuotes({
    left: syntheticVerifiedQuoteA,
    right: { ...syntheticVerifiedQuoteB, providerTimestampMs: now - 61_000 },
    evaluatedAtMs: now,
  }), { status: "not_comparable", reason: "timestamp_mismatch" });
  assert.deepEqual(compareVerifiedMarketQuotes({
    left: syntheticVerifiedQuoteA,
    right: { ...syntheticVerifiedQuoteB, providerTimestampMs: now - 120_001 },
    evaluatedAtMs: now,
  }), { status: "not_comparable", reason: "stale_quote" });
});

test("Kraken commercial use remains blocked until prior permission is recorded", () => {
  assert.equal(KRAKEN_COMMERCIAL_PERMISSION, "prior_permission_required");
  assert.equal(isKrakenMarketDataClearedForCommercialUse(), false);
  assert.equal(isKrakenMarketDataClearedForCommercialUse("approved"), true);
  assert.equal(isKrakenMarketDataClearedForCommercialUse("denied"), false);
});


test("quote comparison rejects malformed or non-HTTPS underlying evidence URLs", () => {
  for (const evidenceUrl of ["not a URL", "http://example.test/identity", "javascript:alert(1)"]) {
    const result = compareVerifiedMarketQuotes({
      left: syntheticVerifiedQuoteA,
      right: {
        ...syntheticVerifiedQuoteB,
        underlying: {
          ...syntheticVerifiedQuoteB.underlying,
          evidenceUrls: [evidenceUrl],
        },
      },
      evaluatedAtMs: now,
    });
    assert.deepEqual(result, { status: "not_comparable", reason: "underlying_not_verified" });
  }
});
