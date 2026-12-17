import assert from "node:assert/strict";
import test from "node:test";
import { compareDisplayedTokenCoverage } from "../lib/displayed-token-coverage.ts";
import { buildMarketInstrumentId } from "../lib/market-instrument-schema.ts";
import { syntheticBookA, syntheticBookB } from "./fixtures/source-aware-market-data.mjs";

const now = 1_800_000_000_500;
const canonicalInstrumentId = "token:TEST:issuer-a";
const window = { observedAtMs: now - 800, effectiveAtMs: now - 2_000, expiresAtMs: now + 1_000 };

function book(fixture) {
  const { venueId, venueProductId } = fixture;
  const identity = { providerId: venueId, venueId, venueProductId, nativeInstrumentId: "tTEST-USD" };
  const instrumentId = buildMarketInstrumentId(identity);
  const sourceUrl = "https://" + venueId + ".example.test/";
  return {
    ...structuredClone(fixture), baseUnit: "tTEST",
    instrument: {
      schemaVersion: "tidelight.market-instrument/v1", id: instrumentId, ...identity,
      instrumentType: "stock_token", venueStatus: "online", riskFlags: ["tokenized"],
      underlying: { assetId: fixture.underlying.assetId, symbol: "TEST", assetClass: "equity" },
      sector: null, quoteCurrency: "USD", baseUnit: "tTEST", priceUnit: "USD", settlementCurrency: null, contract: null,
      evidence: [{ kind: "catalog", sourceUrl, observedAt: new Date(now - 800).toISOString(), providerTimestamp: null, effectiveAt: null }],
    },
    source: { id: venueId + "-depth", name: venueId, url: sourceUrl + "book" },
    snapshotEvidence: {
      format: "aggregated_price_level_snapshot", instrumentId, sourceId: venueId + "-depth",
      sourceUrl: sourceUrl + "depth-format", observedAtMs: now - 800,
    },
    exactInstrumentMapping: {
      ...window, instrumentId, canonicalInstrumentId, verified: true, evidenceUrls: [sourceUrl + "mapping"],
    },
    distributionEvidence: {
      ...window, instrumentId, canonicalInstrumentId, sourceId: venueId + "-depth",
      scope: "public_depth_comparison", termsUrl: sourceUrl + "terms",
    },
    sessionEvidence: {
      venueId, phase: "regular", sourceUrl: sourceUrl + "session", observedAtMs: now - 800,
      effectiveFromMs: now - 2_000, effectiveUntilMs: now + 2_000,
    },
  };
}

function pair() {
  return {
    left: book(syntheticBookA), right: book(syntheticBookB),
    evaluatedAtMs: now, maxBookAgeMs: 2_000, maxTimestampSkewMs: 500, depthBandBps: 50, targetBaseQuantity: 3,
  };
}

test("reports displayed quantities and the weaker side's fraction of the explicit target, without ranking", () => {
  const input = pair();
  const result = compareDisplayedTokenCoverage(input);
  assert.equal(result.status, "available");
  assert.equal(result.canonicalInstrumentId, canonicalInstrumentId);
  assert.equal(result.timestampSkewMs, 500);
  assert.equal(result.left.bidBaseQuantity, "5");
  assert.equal(result.left.askBaseQuantity, "5");
  assert.equal(result.left.twoSidedCoveragePct, 100);
  assert.equal(result.right.bidBaseQuantity, "2");
  assert.equal(result.right.askBaseQuantity, "2");
  assert.equal(result.right.twoSidedCoveragePct, 66.66);
  assert.equal(result.right.termsUrl, input.right.distributionEvidence.termsUrl);
  assert.equal(result.right.sourceUrl, input.right.source.url);
  assert.equal(result.right.snapshotFormat, "aggregated_price_level_snapshot");
  assert.equal(result.right.snapshotFormatSourceUrl, input.right.snapshotEvidence.sourceUrl);
  assert.equal(Object.hasOwn(result, "winner"), false);
  const reversed = compareDisplayedTokenCoverage({ ...input, left: input.right, right: input.left });
  assert.deepEqual(reversed.right, result.left);
  assert.deepEqual(reversed.left, result.right);
  input.left.exactInstrumentMapping.evidenceUrls[0] = "changed";
  assert.notEqual(result.left.mappingEvidenceUrls[0], "changed");
});

test("one-sided depth cannot compensate for an empty or thin opposite side", () => {
  const input = pair();
  input.left.asks = [{ price: 100.1, quantity: 0.25 }];
  input.left.bids = [{ price: 99.9, quantity: 200 }];
  input.targetBaseQuantity = 1;
  input.depthBandBps = 10;
  const result = compareDisplayedTokenCoverage(input);
  assert.equal(result.status, "available");
  assert.equal(result.left.bidBaseQuantity, "200");
  assert.equal(result.left.askBaseQuantity, "0.25");
  assert.equal(result.left.twoSidedCoveragePct, 25);
  assert.equal(result.right.twoSidedCoveragePct, 0);
  assert.equal(result.right.askBaseQuantity, "0");
  assert.equal(result.right.bidBaseQuantity, "0");
});

test("the midpoint band is inclusive and decimal targets cannot round up to full coverage", () => {
  const input = pair();
  input.targetBaseQuantity = 0.3;
  input.depthBandBps = 10;
  input.left.bids = [{ price: 99.95, quantity: 0.1 }, { price: 99.9, quantity: 0.2 }];
  input.left.asks = [{ price: 100.05, quantity: 0.29999999999999993 }, { price: 100.10000000000001, quantity: 1 }];
  const result = compareDisplayedTokenCoverage(input);
  assert.equal(result.left.bidBaseQuantity, "0.3");
  assert.equal(result.left.askBaseQuantity, "0.29999999999999993");
  assert.equal(result.left.twoSidedCoveragePct, 99.99);
  input.left.asks[0].quantity = 0.3;
  assert.equal(compareDisplayedTokenCoverage(input).left.twoSidedCoveragePct, 100);
  input.left.asks[0].quantity = 1e-18;
  assert.equal(compareDisplayedTokenCoverage(input).left.askBaseQuantity, "0.000000000000000001");
  input.left.asks[0].quantity = 1e-19;
  assert.deepEqual(compareDisplayedTokenCoverage(input), { status: "unavailable", reason: "unsupported_precision" });
});

test("requires explicit capture limits, band, size, book order, permission and live session evidence", () => {
  const invalid = [
    ["invalid_inputs", x => { x.left = null; }],
    ["invalid_inputs", x => { delete x.depthBandBps; }],
    ["invalid_inputs", x => { x.depthBandBps = 0; }],
    ["invalid_inputs", x => { x.depthBandBps = 10_000; }],
    ["invalid_inputs", x => { x.targetBaseQuantity = 1e-19; }],
    ["invalid_inputs", x => { delete x.targetBaseQuantity; }],
    ["invalid_inputs", x => { delete x.maxTimestampSkewMs; }],
    ["invalid_inputs", x => { x.maxBookAgeMs = -1; }],
    ["crossed_book", x => { x.left.bids[0].price = 101; }],
    ["invalid_depth", x => { x.left.asks.reverse(); }],
    ["invalid_depth", x => { x.left.bids = []; }],
    ["invalid_depth", x => { x.left.bids = Array(101).fill(x.left.bids[0]); }],
    ["duplicate_price_levels", x => { x.left.bids.push({ ...x.left.bids.at(-1), quantity: 900 }); }],
    ["duplicate_price_levels", x => { x.right.asks[1].price = x.right.asks[0].price; }],
    ["stale_book", x => { x.maxBookAgeMs = 499; }],
    ["timestamp_mismatch", x => { x.maxTimestampSkewMs = 499; }],
    ["inconsistent_clocks", x => { x.left.observedAtMs--; }],
    ["session_unverified", x => { x.left.sessionEvidence.effectiveUntilMs = now; }],
    ["session_unverified", x => { x.left.sessionEvidence.phase = "extended"; }],
    ["session_unverified", x => { x.right.session = x.right.sessionEvidence.phase = "closed"; }],
    ["source_permission_not_cleared", x => { x.left.distributionPermission = "pending"; }],
    ["source_permission_not_cleared", x => { x.left.distributionEvidence.scope = "public_quote_comparison"; }],
    ["source_permission_not_cleared", x => { x.left.distributionEvidence.sourceId = x.right.source.id; }],
    ["source_permission_not_cleared", x => { x.left.distributionEvidence.expiresAtMs = now; }],
    ["source_permission_not_cleared", x => { x.left.distributionEvidence.effectiveAtMs = now; }],
    ["source_permission_not_cleared", x => { x.left.distributionEvidence.termsUrl = "https://a:b@example.test/"; }],
  ];
  for (const [reason, mutate] of invalid) {
    const input = pair();
    mutate(input);
    assert.deepEqual(compareDisplayedTokenCoverage(input), { status: "unavailable", reason }, String(mutate));
  }
});

test("an underlying match is not an exact token or venue-unit match", () => {
  for (const mutate of [
    x => { x.left.exactInstrumentMapping.verified = false; },
    x => { x.left.underlying = undefined; },
    x => { x.left.exactInstrumentMapping.instrumentId = x.right.instrument.id; },
    x => { x.left.exactInstrumentMapping.observedAtMs = now + 1; },
    x => { x.left.exactInstrumentMapping.evidenceUrls = []; },
    x => { x.left.exactInstrumentMapping.evidenceUrls = Array(1); },
    x => { x.left.exactInstrumentMapping.canonicalInstrumentId = " " + x.left.underlying.assetId; },
    x => { x.left.instrument.underlying.assetId = "us-equity:OTHER"; },
    x => { x.left.instrument.evidence = Array(1); },
    x => { x.right.instrument.evidence.length++; },
    x => { x.left.instrument.venueStatus = "suspended"; },
    x => { x.left.instrument.instrumentType = "us_stock_perpetual"; },
    x => { x.left.instrument.evidence[0].observedAt = new Date(now + 1).toISOString(); },
    x => { x.left.exactInstrumentMapping.canonicalInstrumentId = x.left.underlying.assetId; },
    x => { x.left.venueProductId = x.right.venueProductId; },
  ]) {
    const input = pair();
    mutate(input);
    assert.deepEqual(compareDisplayedTokenCoverage(input), { status: "unavailable", reason: "unverified_token" }, String(mutate));
  }
  for (const mutate of [
    x => { x.left.exactInstrumentMapping.canonicalInstrumentId = x.left.distributionEvidence.canonicalInstrumentId = "token:TEST:issuer-b"; },
    x => { x.left.instrument.instrumentType = "reality_token"; },
    x => { x.left.instrument.underlying.symbol = "OTHER"; },
    x => { x.left.baseUnit = x.left.instrument.baseUnit = "TTEST"; },
    x => { x.left.quoteCurrency = x.left.instrument.quoteCurrency = x.left.instrument.priceUnit = "USDT"; },
  ]) {
    const input = pair();
    mutate(input);
    assert.deepEqual(compareDisplayedTokenCoverage(input), { status: "unavailable", reason: "different_instrument" }, String(mutate));
  }
});

test("unknown formats, order rows and book deltas cannot be interpreted as normalized price levels", () => {
  for (const mutate of [
    x => { delete x.left.snapshotEvidence; },
    x => { x.left.snapshotEvidence.format = "constituent_order_rows"; },
    x => { x.left.snapshotEvidence.format = "aggregated_price_level_delta"; },
    x => { x.left.snapshotEvidence.format = "unknown"; },
    x => { x.left.snapshotEvidence.sourceId = x.right.source.id; },
    x => { x.left.snapshotEvidence.instrumentId = x.right.instrument.id; },
    x => { x.left.snapshotEvidence.sourceUrl = "http://venue-a.example.test/depth"; },
    x => { x.left.snapshotEvidence.observedAtMs = x.left.observedAtMs + 1; },
    x => { x.left.snapshotEvidence.observedAtMs = "1800000000000"; },
  ]) {
    const input = pair();
    mutate(input);
    assert.deepEqual(compareDisplayedTokenCoverage(input), { status: "unavailable", reason: "depth_schema_unverified" }, String(mutate));
  }
});

test("a nominally different venue is not distinct provenance when provider, direct host or source is reused", () => {
  for (const mutate of [
    x => {
      const sourceId = " " + x.left.source.id.toUpperCase() + " ";
      x.right.source.id = x.right.distributionEvidence.sourceId = x.right.snapshotEvidence.sourceId = sourceId;
    },
    x => { x.right.source.url = "https://www.Venue-A.example.test.:443/another-book#latest"; },
    x => {
      x.right.instrument.providerId = x.left.instrument.providerId.toUpperCase();
      const newId = buildMarketInstrumentId(x.right.instrument);
      x.right.instrument.id = x.right.distributionEvidence.instrumentId = x.right.exactInstrumentMapping.instrumentId = x.right.snapshotEvidence.instrumentId = newId;
    },
  ]) {
    const input = pair();
    mutate(input);
    assert.deepEqual(compareDisplayedTokenCoverage(input), { status: "unavailable", reason: "source_conflict" }, String(mutate));
  }
});

test("identity, session and disclosure evidence cannot be postdated or retrofitted", () => {
  const nanosLater = ms => new Date(ms).toISOString().replace(/Z$/, "000001Z");
  for (const [reason, mutate] of [
    ["unverified_token", x => { x.left.instrument.evidence[0].observedAt = nanosLater(x.left.observedAtMs); }],
    ["unverified_token", x => {
      x.left.instrument.evidence[0].providerTimestamp = nanosLater(Date.parse(x.left.instrument.evidence[0].observedAt));
    }],
    ["unverified_token", x => { x.right.instrument.evidence[0].effectiveAt = nanosLater(x.left.providerTimestampMs); }],
    ["unverified_token", x => { x.left.exactInstrumentMapping.observedAtMs = x.left.observedAtMs + 1; }],
    ["unverified_token", x => { x.right.exactInstrumentMapping.effectiveAtMs = x.left.providerTimestampMs + 1; }],
    ["session_unverified", x => { x.left.sessionEvidence.observedAtMs = x.left.observedAtMs + 1; }],
    ["session_unverified", x => { x.right.sessionEvidence.effectiveFromMs = x.left.providerTimestampMs + 1; }],
    ["source_permission_not_cleared", x => { x.left.distributionEvidence.observedAtMs = x.left.observedAtMs + 1; }],
    ["source_permission_not_cleared", x => { x.right.distributionEvidence.effectiveAtMs = x.left.providerTimestampMs + 1; }],
  ]) {
    const input = pair();
    mutate(input);
    assert.deepEqual(compareDisplayedTokenCoverage(input), { status: "unavailable", reason }, String(mutate));
  }
  const inclusive = pair();
  inclusive.left.instrument.evidence[0].observedAt = new Date(inclusive.left.observedAtMs).toISOString();
  inclusive.left.instrument.evidence[0].providerTimestamp = inclusive.left.instrument.evidence[0].observedAt;
  inclusive.right.instrument.evidence[0].effectiveAt = inclusive.left.instrument.evidence[0].observedAt;
  inclusive.right.sessionEvidence.effectiveFromMs = inclusive.left.providerTimestampMs;
  inclusive.right.exactInstrumentMapping.effectiveAtMs = inclusive.left.providerTimestampMs;
  inclusive.right.distributionEvidence.effectiveAtMs = inclusive.left.providerTimestampMs;
  assert.equal(compareDisplayedTokenCoverage(inclusive).status, "available");
});
