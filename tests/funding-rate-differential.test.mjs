import assert from "node:assert/strict";
import test from "node:test";
import { assessFundingRateComparison } from "../lib/funding-rate-comparison.ts";
import { compareIndicativeFundingRates } from "../lib/funding-rate-differential.ts";
import { syntheticFundingComparisonFixtures as fixtures } from "./fixtures/funding-comparison.mjs";

const { evaluatedAtMs, compatiblePair } = fixtures;
function leg(side) {
  const observation = structuredClone(compatiblePair[side]);
  return {
    ...observation,
    instrument: {
      ...observation.instrument,
      contract: { multiplier: null, settlementType: null, expiryDate: null, strikePrice: null, optionType: null, maxLeverage: null, isInverse: false },
    },
    rateSourceId: observation.permission.sourceId,
    permission: { ...observation.permission, providerId: observation.instrument.providerId },
    fundingTerms: {
      instrumentId: observation.instrument.id,
      sourceUrl: "https://terms.example.test/" + side,
      verified: true,
      observedAtMs: evaluatedAtMs - 3_000,
      effectiveAtMs: evaluatedAtMs - 15_000,
      expiresAtMs: evaluatedAtMs + 10_000,
      rateUnit: observation.rateUnit,
      component: "periodic_funding",
      positivePayer: "long",
      basis: "position_notional",
    },
  };
}

function pair() {
  return { left: leg("left"), right: leg("right"), evaluatedAtMs };
}

function reject(change, reason) {
  for (const side of ["left", "right"]) {
    const input = pair();
    change(input[side]);
    assert.deepEqual(compareIndicativeFundingRates(input), { status: "unavailable", reason });
  }
}

test("compares signed indicative rates per settlement, retaining both native records without mutating either", () => {
  const input = pair();
  const before = structuredClone(input);
  const result = compareIndicativeFundingRates(input);
  assert.deepEqual(input, before);
  assert.equal(result.status, "available");
  assert.equal(result.rateUnit, "basis_points_per_settlement");
  assert.equal(result.positivePayer, "long");
  assert.equal(result.rateType, "indicative_current");
  assert.equal(result.evaluatedAtMs, evaluatedAtMs);
  assert.equal(result.settlementIntervalMs, 14_400_000);
  assert.equal(result.settlementTimeMs, input.right.schedule.settlementTimeMs);
  assert.equal(result.left.rateBps, "-1.25");
  assert.equal(result.right.rateBps, "2.5");
  assert.equal(result.leftMinusRightBps, "-3.75");
  for (const side of ["left", "right"]) {
    assert.equal(result[side].instrumentId, input[side].instrument.id);
    assert.equal(result[side].sourceUrl, input[side].sourceUrl);
    assert.equal(result[side].nativeRate, input[side].rate);
    assert.equal(result[side].nativeUnit, input[side].rateUnit);
    assert.deepEqual(result[side].fundingTerms, input[side].fundingTerms);
    assert.deepEqual(result[side].permissionEvidence, input[side].permission);
    assert.deepEqual(result[side].exactMappingEvidenceUrls, input[side].exactInstrumentMapping.evidenceUrls);
  }
  input.left.exactInstrumentMapping.evidenceUrls.length = 0;
  input.left.permission.status = "denied";
  assert.equal(result.left.exactMappingEvidenceUrls.length, 1);
  assert.equal(result.left.permissionEvidence.status, "approved");
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
});

test("normalizes express units and opposite payer conventions without changing the native preflight", () => {
  const input = pair();
  input.right.rateUnit = input.right.fundingTerms.rateUnit = "basis_points_per_settlement";
  input.right.rate = "1.2500";
  input.right.fundingTerms.positivePayer = "short";
  assert.deepEqual(assessFundingRateComparison(input), { status: "unavailable", reason: "rate_unit_mismatch" });
  const result = compareIndicativeFundingRates(input);
  assert.equal(result.right.nativePositivePayer, "short");
  assert.equal(result.right.nativeRate, "1.2500");
  assert.equal(result.right.nativeUnit, "basis_points_per_settlement");
  assert.equal(result.right.rateBps, "-1.25");
  assert.equal(result.leftMinusRightBps, "0");
  input.left.rateUnit = input.left.fundingTerms.rateUnit = "basis_points_per_settlement";
  input.left.rate = "-0.000";
  input.right.rate = "-4";
  const swapped = compareIndicativeFundingRates(input);
  assert.equal(swapped.left.rateBps, "0");
  assert.equal(swapped.leftMinusRightBps, "-4");
});

test("preserves differences that floating-point arithmetic would erase and reverses sign when swapped", () => {
  const input = pair();
  input.left.rate = "0.000100000000000000000000001";
  input.right.rate = "1";
  input.right.rateUnit = input.right.fundingTerms.rateUnit = "basis_points_per_settlement";
  assert.equal(Number(input.left.rate), 0.0001);
  assert.equal(compareIndicativeFundingRates(input).leftMinusRightBps, "0.00000000000000000000001");
  assert.equal(compareIndicativeFundingRates({ ...input, left: input.right, right: input.left }).leftMinusRightBps, "-0.00000000000000000000001");
});

test("does not annualize, guess cadence or mix current, next and realized rates", () => {
  const input = pair();
  for (const side of [input.left, input.right]) {
    side.rateType = "indicative_next_period";
    side.schedule.settlementTimeMs += side.schedule.intervalMs;
  }
  const result = compareIndicativeFundingRates(input);
  assert.equal(result.rateType, "indicative_next_period");
  assert.equal(result.leftMinusRightBps, "-3.75");
  assert.equal("annualized" in result, false);
  reject(side => { side.rateType = "historical_realized"; }, "rate_type_mismatch");
  reject(side => { side.rateType = "indicative_next_period"; }, "rate_type_mismatch");
  reject(side => { side.schedule.intervalMs *= 2; }, "settlement_cadence_mismatch");
  reject(side => { side.schedule.intervalStatus = "unknown"; }, "settlement_cadence_unknown");
  reject(side => { side.schedule.settlementTimeMs++; }, "settlement_time_mismatch");
});

test("does not treat dividends, ambiguous signs, unrelated terms or per-share amounts as ordinary funding", () => {
  for (const bad of [
    { verified: false }, { observedAtMs: evaluatedAtMs + 1 }, { effectiveAtMs: evaluatedAtMs - 750 },
    { expiresAtMs: evaluatedAtMs }, { expiresAtMs: undefined }, { rateUnit: "basis_points_per_settlement" },
    { component: "dividend_adjustment" }, { component: "unknown" }, { positivePayer: "unknown" },
    { basis: "per_share" }, { sourceUrl: "http://terms.example.test" },
    { sourceUrl: "https://user:pwd@terms.example.test" }, { instrumentId: "another:product" },
  ]) {
    reject(side => Object.assign(side.fundingTerms, bad), "unverified_funding_terms");
  }
  reject(side => { delete side.fundingTerms; }, "unverified_funding_terms");
});

test("retains permission, mapping, currency and freshness gates even after unit conversion", () => {
  for (const [change, reason] of [
    [side => { side.permission.status = "review_required"; }, "source_permission_not_cleared"],
    [side => { side.permission.providerId = "another"; }, "source_permission_not_cleared"],
    [side => { side.permission.sourceId = "another-feed"; }, "source_permission_not_cleared"],
    [side => { side.permission.effectiveAtMs = side.providerTimestampMs + 1; }, "source_permission_not_cleared"],
    [side => { side.permission.expiresAtMs = evaluatedAtMs; }, "source_permission_not_cleared"],
    [side => { side.permission.effectiveAtMs = evaluatedAtMs; }, "source_permission_not_cleared"],
    [side => { side.permission.observedAtMs = evaluatedAtMs + 1; }, "source_permission_not_cleared"],
    [side => { side.exactInstrumentMapping.verified = false; }, "instrument_identity_unverified"],
    [side => { side.instrument.quoteCurrency = "USD"; }, "quote_currency_mismatch"],
    [side => { side.instrument.settlementCurrency = null; }, "settlement_currency_unknown"],
    [side => { side.providerTimestampMs = evaluatedAtMs - 60_001; }, "stale_observation"],
    [side => { side.providerTimestampMs = evaluatedAtMs - 35_000; }, "timestamp_mismatch"],
    [side => { side.providerTimestampMs = null; }, "provider_timestamp_missing"],
    [side => { side.instrument.evidence[0].observedAt = new Date(evaluatedAtMs + 1).toISOString(); }, "inconsistent_clocks"],
    [side => { side.retrievedAtMs = evaluatedAtMs + 1; }, "inconsistent_clocks"],
    [side => { side.providerTimestampMs = side.retrievedAtMs + 1; }, "inconsistent_clocks"],
  ]) {
    reject(side => { side.rateUnit = side.fundingTerms.rateUnit = "basis_points_per_settlement"; change(side); }, reason);
  }
});

test("rejects inactive, inverse, settlement-uncertain and incorrectly classified perpetuals", () => {
  reject(side => { side.instrument.contract = null; }, "unsupported_contract");
  for (const isInverse of [true, null]) reject(side => { side.instrument.contract.isInverse = isInverse; }, "unsupported_contract");
  reject(side => { side.instrument.venueStatus = "delisted"; }, "unsupported_contract");
  reject(side => { side.instrument.underlying.assetClass = "etf"; }, "unsupported_contract");
  reject(side => { side.instrument.riskFlags.push("inverse"); }, "unsupported_contract");
  reject(side => { side.instrument.riskFlags.push("settlement_uncertain"); }, "unsupported_contract");
});

test("unknown units, overlong rates and absent or malformed values never yield a numeric result", () => {
  reject(side => { side.rateUnit = "unknown"; }, "rate_unit_unknown");
  reject(side => { side.rateUnit = "percent"; }, "invalid_observation");
  for (const rate of [null, undefined, 0, NaN, "1e-4", "0.15%", "0.1 ", "01.0", ".", "", "0." + "1".repeat(95)]) {
    reject(side => { side.rate = rate; }, "invalid_observation");
  }
  assert.deepEqual(compareIndicativeFundingRates({ ...pair(), left: null }), { status: "unavailable", reason: "invalid_observation" });
});
