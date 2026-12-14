import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMarketInstrumentId,
  isMarketInstrumentDescriptorV1,
} from "../lib/market-instrument-schema.ts";

const evidence = {
  kind: "catalog",
  sourceUrl: "https://api.example.test/v1/instruments",
  observedAt: "2026-12-11T10:00:00.000Z",
  providerTimestamp: "2026-12-11T09:59:59.500Z",
  effectiveAt: null,
  publisher: "Example Venue",
  recordId: "NVDA-USD",
  contentDigest: "a".repeat(64),
};

function descriptor(overrides = {}) {
  const identity = {
    providerId: "Example Provider",
    venueId: "Example Venue",
    venueProductId: "USDT-FUTURES",
    nativeInstrumentId: "NVDAUSDT",
  };
  return {
    schemaVersion: "tidelight.market-instrument/v1",
    id: buildMarketInstrumentId(identity),
    instrumentType: "us_stock_perpetual",
    ...identity,
    underlying: { assetId: "sec-cik:0001045810", symbol: "NVDA", assetClass: "equity" },
    sector: null,
    quoteCurrency: "USDT",
    settlementCurrency: "USDT",
    venueStatus: "online",
    contract: { multiplier: "1", settlementType: "token", expiryDate: null, strikePrice: null, optionType: null, maxLeverage: "10", isInverse: false },
    riskFlags: ["leveraged"],
    evidence: [evidence],
    ...overrides,
  };
}

test("provider, venue, product, and native ID form a stable namespaced identity", () => {
  const bitget = buildMarketInstrumentId({ providerId: "BITGET", venueId: "BITGET", venueProductId: "USDT-FUTURES", nativeInstrumentId: "NVDAUSDT" });
  const kraken = buildMarketInstrumentId({ providerId: "KRAKEN", venueId: "KRAKEN", venueProductId: "xStocks", nativeInstrumentId: "NVDAUSDT" });
  const spot = buildMarketInstrumentId({ providerId: "BITGET", venueId: "BITGET", venueProductId: "SPOT", nativeInstrumentId: "NVDAUSDT" });
  assert.equal(bitget, "bitget:bitget:USDT-FUTURES:NVDAUSDT");
  assert.notEqual(bitget, kraken);
  assert.notEqual(bitget, spot);
  assert.notEqual(
    buildMarketInstrumentId({ providerId: "BITGET", venueId: "BITGET", venueProductId: "SPOT", nativeInstrumentId: "NVDA" }),
    buildMarketInstrumentId({ providerId: "BITGET", venueId: "BITGET", venueProductId: "SPOT", nativeInstrumentId: "nvda" }),
  );
  assert.notEqual(
    buildMarketInstrumentId({ providerId: "BITGET", venueId: "BITGET", venueProductId: "SPOT", nativeInstrumentId: "NVDA" }),
    buildMarketInstrumentId({ providerId: "BITGET", venueId: "BITGET", venueProductId: "SPOT", nativeInstrumentId: "NVDA " }),
  );
  assert.notEqual(buildMarketInstrumentId({ providerId: "A:B", venueId: null, venueProductId: null, nativeInstrumentId: "X:Y" }), "a:b::x:y");
  assert.throws(() => buildMarketInstrumentId({ providerId: " ", venueId: null, venueProductId: null, nativeInstrumentId: "X" }), /needs a provider/);
  assert.throws(() => buildMarketInstrumentId({ providerId: "provider", venueId: null, venueProductId: null, nativeInstrumentId: " " }), /native instrument ID/);
});

test("verified descriptor keeps the underlying identity separate from its display symbol", () => {
  assert.equal(isMarketInstrumentDescriptorV1(descriptor()), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ underlying: { assetId: "NVDA", symbol: "NVDA", assetClass: "equity" } })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ underlying: { assetId: "sec-cik:0001045810 ", symbol: "NVDA", assetClass: "equity" } })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ underlying: null })), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ instrumentType: "stock_token" })), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ instrumentType: "us_etf_perpetual", underlying: { assetId: "test-security:SPY", symbol: "SPY", assetClass: "etf" } })), true);
});

test("sector classifications stay nullable and carry their own source clocks", () => {
  const sector = {
    taxonomyId: "gics",
    sectorId: "45",
    name: "Information Technology",
    sourceUrl: "https://api.example.test/v1/instruments/NVDA",
    observedAt: "2026-12-11T10:00:00.000Z",
    providerTimestamp: null,
  };
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ sector })), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ sector: { ...sector, observedAt: "2026-12-11" } })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ sector: { ...sector, sourceUrl: "http://api.example.test/v1/instruments/NVDA" } })), false);
});

test("source clocks stay distinct and effective times are never invented", () => {
  assert.equal(isMarketInstrumentDescriptorV1(descriptor()), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, observedAt: "2026-12-11" }] })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, observedAt: "2026-02-31T10:00:00.000Z" }] })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, observedAt: "not-a-time" }] })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, providerTimestamp: "unknown" }] })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, effectiveAt: "not-a-time" }] })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, sourceUrl: "http://example.test" }] })), false);
});

test("evidence digests must be strings with 64 hexadecimal characters", () => {
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, contentDigest: "b".repeat(64) }] })), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, contentDigest: ["a".repeat(64)] }] })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ evidence: [{ ...evidence, contentDigest: { toString: () => "a".repeat(64) } }] })), false);
});

test("malformed UTF-16 identities fail closed without throwing during validation", () => {
  assert.throws(
    () => buildMarketInstrumentId({ providerId: "provider", venueId: null, venueProductId: null, nativeInstrumentId: "NVDA\ud800" }),
    /well-formed Unicode/,
  );
  assert.throws(
    () => buildMarketInstrumentId({ providerId: "provider\udc00", venueId: null, venueProductId: null, nativeInstrumentId: "NVDA" }),
    /well-formed Unicode/,
  );
  const malformedDescriptor = { ...descriptor(), nativeInstrumentId: "NVDA\ud800" };
  assert.doesNotThrow(() => isMarketInstrumentDescriptorV1(malformedDescriptor));
  assert.equal(isMarketInstrumentDescriptorV1(malformedDescriptor), false);
});

test("unknown contract details remain explicit and risk flags are constrained", () => {
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ contract: { multiplier: null, settlementType: "unknown", expiryDate: null, strikePrice: null, optionType: null, maxLeverage: null, isInverse: null } })), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ contract: { multiplier: null, settlementType: "unknown", expiryDate: "2026-02-31", strikePrice: null, optionType: null, maxLeverage: null, isInverse: null } })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ riskFlags: ["leveraged", "leveraged"] })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ riskFlags: ["eligible_for_live_trading"] })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ instrumentType: "stock_perpetual" })), false);
});

test("optional descriptor units preserve unknown values as null and reject coercion", () => {
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ baseUnit: null, priceUnit: null })), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ baseUnit: "rNVDA", priceUnit: "USDT" })), true);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ baseUnit: 12 })), false);
  assert.equal(isMarketInstrumentDescriptorV1(descriptor({ priceUnit: ["USD"] })), false);
});
