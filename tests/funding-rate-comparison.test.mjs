import assert from "node:assert/strict";
import test from "node:test";
import { assessFundingRateComparison } from "../lib/funding-rate-comparison.ts";
import { syntheticFundingComparisonFixtures as fixtures } from "./fixtures/funding-comparison.mjs";

const { evaluatedAtMs, compatiblePair, syntheticObservation } = fixtures;

test("funding compatibility requires evidence-backed matching perpetual identity and keeps source clocks", () => {
  const result = assessFundingRateComparison({ ...compatiblePair, evaluatedAtMs });
  assert.equal(result.status, "compatible");
  assert.equal(result.status === "compatible" ? result.canonicalInstrumentId : null, "example-equity:TEST");
  assert.equal(result.status === "compatible" ? result.settlementIntervalMs : null, 4 * 60 * 60 * 1000);
  assert.equal(result.status === "compatible" ? result.left.nativeInstrumentId : null, "TEST-USD-SWAP");
  assert.equal(result.status === "compatible" ? result.right.retrievedAtMs : null, evaluatedAtMs - 500);
  assert.deepEqual(result.status === "compatible" ? result.right.exactMappingEvidenceUrls : null, ["https://mapping.example.test/instruments/TESTUSDT-PERP"]);
  assert.equal(result.status === "compatible" ? result.right.permissionEvidence.scope : null, "cross_venue_funding_comparison");
  assert.equal(result.status === "compatible" && "rate" in result.left, false);
  assert.equal(result.status === "compatible" && "differenceBps" in result, false);
});

test("unverified or different product identities are unavailable", () => {
  const unverified = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP",
    exactInstrumentMapping: { ...compatiblePair.left.exactInstrumentMapping, verified: false },
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: unverified, evaluatedAtMs }), {
    status: "unavailable", reason: "instrument_identity_unverified",
  });

  const missingUnderlying = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP",
    instrument: { ...compatiblePair.right.instrument, underlying: null },
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: missingUnderlying, evaluatedAtMs }), {
    status: "unavailable", reason: "instrument_identity_unverified",
  });

  const different = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "OTHERUSDT-PERP",
    exactInstrumentMapping: { ...compatiblePair.left.exactInstrumentMapping, canonicalInstrumentId: "example-equity:OTHER" },
    instrument: fixtures.syntheticInstrument({
      providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "OTHERUSDT-PERP",
      underlyingAssetId: "example-equity:OTHER", underlyingSymbol: "OTHER",
    }),
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: different, evaluatedAtMs }), {
    status: "unavailable", reason: "different_instrument",
  });
});

test("unequal and unknown settlement cadence never become comparable", () => {
  const differentCadence = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP",
    schedule: { ...compatiblePair.left.schedule, intervalMs: 8 * 60 * 60 * 1000 },
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: differentCadence, evaluatedAtMs }), {
    status: "unavailable", reason: "settlement_cadence_mismatch",
  });

  const unknownCadence = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP",
    schedule: { ...compatiblePair.left.schedule, intervalMs: null, intervalStatus: "unknown" },
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: unknownCadence, evaluatedAtMs }), {
    status: "unavailable", reason: "settlement_cadence_unknown",
  });
});

test("different rate units, rate types, settlement times, or non-perpetual products are unavailable", () => {
  const cases = [
    ["rate_unit_mismatch", { rateUnit: "basis_points_per_settlement" }],
    ["rate_type_mismatch", { rateType: "historical_realized" }],
    ["settlement_time_mismatch", { schedule: { ...compatiblePair.left.schedule, settlementTimeMs: evaluatedAtMs + 2 * 60 * 60 * 1000 } }],
    ["instrument_type_mismatch", { instrument: fixtures.syntheticInstrument({ providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP", instrumentType: "us_equity" }) }],
  ];
  for (const [reason, override] of cases) {
    const right = syntheticObservation({
      providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP", ...override,
    });
    assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right, evaluatedAtMs }), {
      status: "unavailable", reason,
    });
  }

  const spotPair = {
    left: { ...compatiblePair.left, instrument: fixtures.syntheticInstrument({ providerId: "provider-a", venueId: "venue-a", nativeInstrumentId: "TEST-USD-SWAP", instrumentType: "crypto_spot" }) },
    right: { ...compatiblePair.right, instrument: fixtures.syntheticInstrument({ providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP", instrumentType: "crypto_spot" }) },
  };
  assert.deepEqual(assessFundingRateComparison({ ...spotPair, evaluatedAtMs }), {
    status: "unavailable", reason: "unsupported_instrument_type",
  });
});

test("unknown or mismatched native currencies remain unavailable", () => {
  const mismatchedQuote = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP",
    instrument: fixtures.syntheticInstrument({
      providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP", quoteCurrency: "USD",
    }),
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: mismatchedQuote, evaluatedAtMs }), {
    status: "unavailable", reason: "quote_currency_mismatch",
  });

  const unknownSettlement = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP",
    instrument: fixtures.syntheticInstrument({
      providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP", settlementCurrency: null,
    }),
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: unknownSettlement, evaluatedAtMs }), {
    status: "unavailable", reason: "settlement_currency_unknown",
  });
});

test("stale clocks and uncleared rights stay explicitly unavailable", () => {
  const stale = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP",
    providerTimestampMs: evaluatedAtMs - 60_001,
    retrievedAtMs: evaluatedAtMs - 60_001,
    freshness: "stale",
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: stale, evaluatedAtMs }), {
    status: "unavailable", reason: "stale_observation",
  });

  const unlicensed = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP",
    permission: { ...compatiblePair.right.permission, status: "review_required" },
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: unlicensed, evaluatedAtMs }), {
    status: "unavailable", reason: "source_permission_not_cleared",
  });
});

test("missing feeds and malformed rates do not turn into zero or inferred coverage", () => {
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: null, evaluatedAtMs }), {
    status: "unavailable", reason: "invalid_observation",
  });
  const malformed = syntheticObservation({
    providerId: "provider-b", venueId: "venue-b", nativeInstrumentId: "TESTUSDT-PERP", rate: "NaN",
  });
  assert.deepEqual(assessFundingRateComparison({ left: compatiblePair.left, right: malformed, evaluatedAtMs }), {
    status: "unavailable", reason: "invalid_observation",
  });
});

test("funding comparisons reject a settlement at or before evaluation", () => {
  for (const offsetMs of [-500, 0, 1]) {
    const settlementTimeMs = evaluatedAtMs + offsetMs;
    const withSettlement = (observation) => ({
      ...observation,
      schedule: { ...observation.schedule, settlementTimeMs },
    });
    const result = assessFundingRateComparison({
      left: withSettlement(compatiblePair.left),
      right: withSettlement(compatiblePair.right),
      evaluatedAtMs,
    });
    if (offsetMs <= 0) {
      assert.deepEqual(result, { status: "unavailable", reason: "settlement_period_ended" });
    } else {
      assert.equal(result.status, "compatible");
    }
  }
});
