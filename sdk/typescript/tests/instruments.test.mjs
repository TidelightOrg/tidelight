import assert from "node:assert/strict";
import test from "node:test";
import { indexMarketInstruments, marketInstrumentId } from "@tidelight/sdk/instruments";

const pair = { providerId: "Example", venueId: "North", venueProductId: "Perp", nativeInstrumentId: "abc:XYZ/USD" };
const source = {
  kind: "catalog", sourceUrl: "https://north.example/catalog",
  observedAt: "2026-12-15T10:00:00Z", providerTimestamp: null, effectiveAt: null,
};

function descriptor(identity = pair, overrides = {}) {
  return {
    schemaVersion: "tidelight.market-instrument/v1", id: marketInstrumentId(identity), ...identity,
    instrumentType: "us_stock_perpetual", venueStatus: "online", quoteCurrency: "USD", settlementCurrency: null,
    underlying: { assetId: "example:XYZ", symbol: "XYZ", assetClass: "equity" },
    contract: null, sector: null, riskFlags: ["leveraged"], evidence: [{ ...source }], ...overrides,
  };
}

test("IDs use four distinct segments and preserve native IDs exactly", () => {
  assert.equal(marketInstrumentId(pair), "example:north:Perp:abc%3AXYZ%2FUSD");
  assert.equal(marketInstrumentId({ ...pair, venueId: " NORTH ", venueProductId: " Perp " }), marketInstrumentId(pair));
  assert.equal(marketInstrumentId({ ...pair, venueId: null, venueProductId: null, nativeInstrumentId: "É% " }), "example:::%C3%89%25%20");
  for (const change of [
    { providerId: "Other" }, { venueId: "South" }, { venueProductId: "perp" },
    { nativeInstrumentId: "ABC:XYZ/USD" }, { nativeInstrumentId: "abc:XYZ/USD " },
  ]) assert.notEqual(marketInstrumentId({ ...pair, ...change }), marketInstrumentId(pair));
  for (const change of [
    { providerId: "" }, { venueId: undefined }, { venueProductId: " " },
    { nativeInstrumentId: 42 }, { nativeInstrumentId: "\ud800" },
  ]) assert.throws(() => marketInstrumentId({ ...pair, ...change }), TypeError);
});

test("exact identity and explicit underlying lookups never infer a mapping from a symbol", () => {
  const south = { ...pair, venueId: "South" };
  const unknown = { ...pair, venueProductId: "Spot" };
  const uncertain = { ...pair, venueId: "West" };
  const index = indexMarketInstruments([
    descriptor(), descriptor(south), descriptor(unknown, { underlying: null }),
    descriptor(uncertain, { riskFlags: ["underlying_unverified"] }),
  ]);
  assert.equal(index.size, 4);
  assert.equal(index.get({ ...pair, venueId: "East" }), null);
  assert.equal(index.get(unknown).underlying, null);
  assert.equal(index.get(uncertain).riskFlags[0], "underlying_unverified");
  assert.deepEqual(index.forUnderlying("example:XYZ").map(row => row.venueId), ["North", "South"]);
  assert.deepEqual(index.forUnderlying("example:xyz"), []);
  assert.throws(() => index.forUnderlying("XYZ"), TypeError);
  assert.throws(() => index.forUnderlying("example:XYZ "), TypeError);
  assert.equal(indexMarketInstruments([]).get(pair), null);
});

test("conflicts, malformed IDs and partial records fail rather than overwriting an instrument", () => {
  for (const row of [
    null, { symbol: "XYZ" }, descriptor(pair, { id: "example:north:Perp:XYZ" }),
    descriptor(pair, { schemaVersion: "tidelight.market-instrument/v2" }),
    descriptor(pair, { underlying: { assetId: "XYZ", symbol: "XYZ", assetClass: "equity" } }),
    descriptor(pair, { riskFlags: ["tokenized", "tokenized"] }), descriptor(pair, { riskFlags: ["underlying_unverified "] }),
    descriptor(pair, { riskFlags: ["UNDERLYING_UNVERIFIED"] }), descriptor(pair, { instrumentType: "unknown_shape" }),
    descriptor(pair, { underlying: { assetId: "example:XYZ", symbol: "XYZ", assetClass: "unsupported" } }),
    descriptor(pair, { evidence: [] }), descriptor(pair, { evidence: Array(1) }),
  ]) assert.throws(() => indexMarketInstruments([row]), TypeError);
  assert.throws(() => indexMarketInstruments([descriptor(), descriptor({ ...pair, venueId: "north" })]), /duplicate/i);
});

test("the index snapshots only the provenance projection and keeps independent clocks and unknowns", () => {
  const input = descriptor(pair, { lastPrice: 45, rawProviderRecord: { memo: "do not copy" } });
  input.evidence.push({
    ...source, kind: "reference", publisher: "Example", recordId: "catalog-01",
    providerTimestamp: "2026-12-15T10:59:59.000000001+01:00", effectiveAt: "2026-12-20T12:30Z",
    contentDigest: "a".repeat(64), raw: "omit",
  });
  const index = indexMarketInstruments([input]);
  const view = index.get(pair);
  assert.equal(view.evidence[0].providerTimestamp, null);
  assert.equal(view.evidence[0].effectiveAt, null);
  assert.equal(view.evidence[1].observedAt, source.observedAt);
  assert.equal(view.evidence[1].providerTimestamp, input.evidence[1].providerTimestamp);
  assert.equal(view.evidence[1].effectiveAt, input.evidence[1].effectiveAt);
  assert.equal(view.evidence[1].contentDigest, "a".repeat(64));
  assert.equal(view.baseUnit, null);
  assert.equal(view.priceUnit, null);
  assert.equal(view.settlementCurrency, null);
  assert.ok(!("raw" in view.evidence[1]) && !("rawProviderRecord" in view) && !("lastPrice" in view));
  input.underlying.symbol = "changed";
  input.evidence[0].sourceUrl = "https://changed.example";
  input.riskFlags.length = 0;
  assert.equal(view.underlying.symbol, "XYZ");
  assert.equal(view.evidence[0].sourceUrl, source.sourceUrl);
  assert.deepEqual(view.riskFlags, ["leveraged"]);
  assert.throws(() => { view.evidence[0].observedAt = "changed"; }, TypeError);
  assert.throws(() => index.forUnderlying("example:XYZ").pop(), TypeError);
});

test("rejects unsupported provenance and hides invalid source input", () => {
  for (const patch of [
    { sourceUrl: "http://invalid.example" }, { sourceUrl: "https://user@north.example" },
    { sourceUrl: "//north.example" }, { observedAt: "2026-02-29T12:30:00Z" },
    { providerTimestamp: "2026-12-11T12:30:00" }, { providerTimestamp: undefined },
    { effectiveAt: "2026-01-01T24:00Z" }, { contentDigest: "not a digest" }, { kind: "trade_permission" },
  ]) {
    const row = descriptor(pair, { evidence: [{ ...source, ...patch }] });
    assert.throws(() => indexMarketInstruments([row]), TypeError);
  }
  const malformed = descriptor(pair, { evidence: [{ ...source, sourceUrl: "https://[not-a-host" }] });
  assert.throws(() => indexMarketInstruments([malformed]), error => error instanceof TypeError && !("input" in error));
});
