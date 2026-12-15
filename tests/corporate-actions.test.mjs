import test from "node:test";
import assert from "node:assert/strict";
import {
  applySplitAdjustmentsToHistory,
  createProtectiveOrderReconciliationPlan,
  validateCorporateActionEvent,
} from "../lib/corporate-actions.ts";
import {
  SYNTHETIC_BASE_MS,
  syntheticCashDividend,
  syntheticDateOnlySplit,
  syntheticOneForTwoReverseSplit,
  syntheticThreeForOneSplit,
  syntheticVenueRuleSplit,
} from "./fixtures/corporate-actions.mjs";

const hour = 60 * 60 * 1000;
const context = {
  underlyingAssetId: "fixture:equity:synthetic",
  underlyingVenue: "TEST-VENUE",
  intervalMs: hour,
  candlePriceBasis: "unadjusted",
  instrumentUnitBasis: "share_equivalent",
};
const candle = index => ({
  timestamp: SYNTHETIC_BASE_MS + index * hour,
  open: 100,
  high: 110,
  low: 90,
  close: 100,
  volume: 30,
  turnover: 3000,
});

test("corporate-action inputs require explicit instrument identity, venue time, and source provenance", () => {
  assert.equal(validateCorporateActionEvent(syntheticThreeForOneSplit).underlyingAssetId, "fixture:equity:synthetic");
  assert.throws(() => validateCorporateActionEvent({ ...syntheticThreeForOneSplit, underlyingAssetId: "" }), /explicit underlying asset ID/);
  assert.throws(() => validateCorporateActionEvent({ ...syntheticThreeForOneSplit, effectiveAtMs: null }), /requires an epoch timestamp/);
  assert.throws(() => validateCorporateActionEvent({ ...syntheticThreeForOneSplit, effectiveDate: "2030-01-02" }), /venue-local effective date/);
  assert.throws(() => validateCorporateActionEvent({ ...syntheticThreeForOneSplit, source: { ...syntheticThreeForOneSplit.source, contentSha256: "not-a-digest" } }), /source provenance/);
  assert.equal(validateCorporateActionEvent(syntheticVenueRuleSplit).effectiveTimeEvidence.contentSha256, "e".repeat(64));
  assert.throws(() => validateCorporateActionEvent({ ...syntheticVenueRuleSplit, effectiveTimeEvidence: null }), /session-rule evidence/);
});

test("split-adjusted OHLCV scales pre-effective history and preserves quote turnover", () => {
  const candles = Array.from({ length: 6 }, (_, index) => candle(index));
  const adjusted = applySplitAdjustmentsToHistory(candles, [syntheticThreeForOneSplit, syntheticOneForTwoReverseSplit], context);

  assert.equal(adjusted.status, "adjusted");
  assert.deepEqual(adjusted.audit.map(item => item.outcome), ["applied", "applied"]);
  assert.ok(Math.abs(adjusted.candles[0].close - 100 * 2 / 3) < 1e-10);
  assert.equal(adjusted.candles[0].volume, 45);
  assert.equal(adjusted.candles[0].turnover, 3000);
  assert.equal(adjusted.candles[2].close, 200);
  assert.equal(adjusted.candles[2].volume, 15);
  assert.deepEqual(adjusted.candles[4], candles[4], "the candle at the reverse-split effective instant stays on the new basis");
  const venueRule = applySplitAdjustmentsToHistory(candles, [syntheticVenueRuleSplit], context);
  assert.equal(venueRule.status, "adjusted");
  assert.equal(venueRule.audit[0].effectiveTimeSourceSha256, "e".repeat(64));
});

test("identical action IDs are deduplicated and conflicting records are rejected", () => {
  const candles = Array.from({ length: 4 }, (_, index) => candle(index));
  const duplicate = applySplitAdjustmentsToHistory(candles, [syntheticThreeForOneSplit, { ...syntheticThreeForOneSplit }], context);
  assert.equal(duplicate.status, "adjusted");
  assert.equal(duplicate.audit.length, 1);
  assert.ok(Math.abs(duplicate.candles[0].close - 100 / 3) < 1e-10);
  assert.equal(duplicate.candles[0].volume, 90);

  const conflicting = { ...syntheticThreeForOneSplit, ratio: { newShares: 4, oldShares: 1 } };
  assert.throws(() => applySplitAdjustmentsToHistory(candles, [syntheticThreeForOneSplit, conflicting], context), /has conflicting records/);
});

test("corporate-action audit preserves action and venue-time lineage and rejects a reused ID with changed timing evidence", () => {
  const candles = Array.from({ length: 4 }, (_, index) => candle(index));
  const adjusted = applySplitAdjustmentsToHistory(candles, [syntheticVenueRuleSplit], context);
  assert.equal(adjusted.audit[0].sourceSha256, syntheticVenueRuleSplit.source.contentSha256);
  assert.equal(adjusted.audit[0].effectiveTimeSourceSha256, syntheticVenueRuleSplit.effectiveTimeEvidence.contentSha256);

  const changedTimingEvidence = {
    ...syntheticVenueRuleSplit,
    effectiveTimeEvidence: {
      ...syntheticVenueRuleSplit.effectiveTimeEvidence,
      recordId: "fixture-session-close",
      url: "https://example.test/venue-session/session-close",
      contentSha256: "d".repeat(64),
    },
  };
  assert.throws(
    () => applySplitAdjustmentsToHistory(candles, [syntheticVenueRuleSplit, changedTimingEvidence], context),
    /has conflicting records/,
  );
});

test("dividend cash actions remain distinct from splits and ordinary funding", () => {
  const original = [candle(0), candle(1), candle(2), candle(3)];
  const result = applySplitAdjustmentsToHistory(original, [syntheticCashDividend], context);

  assert.equal(result.status, "not_applicable");
  assert.equal(result.audit[0].reason, "cash_dividend_is_not_a_split_adjustment_and_does_not_create_funding");
  assert.deepEqual(result.candles, original);
  assert.equal("fundingSettlements" in result, false);
});

test("date-only or unknown events, unverified candle basis, and mixed effective candles fail closed", () => {
  const candles = Array.from({ length: 6 }, (_, index) => candle(index));
  const dateOnly = applySplitAdjustmentsToHistory(candles, [syntheticDateOnlySplit], context);
  assert.equal(dateOnly.status, "blocked");
  assert.equal(dateOnly.audit[0].reason, "effective_instant_is_date_only_or_unknown");
  assert.deepEqual(dateOnly.candles, candles);

  const adjustedBasis = applySplitAdjustmentsToHistory(candles, [syntheticThreeForOneSplit], { ...context, candlePriceBasis: "unknown" });
  assert.equal(adjustedBasis.status, "blocked");
  assert.equal(adjustedBasis.audit[0].reason, "candle_adjustment_basis_is_not_verified_unadjusted");

  const crossing = { ...syntheticThreeForOneSplit, effectiveAtMs: syntheticThreeForOneSplit.effectiveAtMs + 1_000 };
  const mixedBar = applySplitAdjustmentsToHistory(candles, [crossing], context);
  assert.equal(mixedBar.status, "blocked");
  assert.equal(mixedBar.audit[0].reason, "venue_effective_instant_falls_inside_a_candle_and_ohlc_cannot_be_safely_split");
  assert.deepEqual(mixedBar.candles, candles);

  const actionBeforeHistory = { ...syntheticThreeForOneSplit, effectiveAtMs: SYNTHETIC_BASE_MS - hour, effectiveDate: "2029-12-31" };
  const noPreActionHistory = applySplitAdjustmentsToHistory(candles, [actionBeforeHistory], context);
  assert.equal(noPreActionHistory.status, "blocked");
  assert.equal(noPreActionHistory.audit[0].reason, "no_pre_effective_candles_in_history");
});

test("a source action for another canonical asset or venue does not alter history", () => {
  const result = applySplitAdjustmentsToHistory([candle(0), candle(1), candle(2)], [syntheticThreeForOneSplit], {
    ...context,
    underlyingAssetId: "fixture:equity:other",
  });
  assert.equal(result.status, "no_action");
  assert.deepEqual(result.candles, [candle(0), candle(1), candle(2)]);
});

test("protective-order reconciliation is deterministic, review-only, and has no executable writes", () => {
  const order = Object.freeze({ orderId: "stop-1", orderType: "stop_loss", status: "open", triggerPrice: 90, quantity: 12 });
  const input = Object.freeze({
    capturedAtMs: SYNTHETIC_BASE_MS + 5 * hour,
    underlyingAssetId: "fixture:equity:synthetic",
    underlyingVenue: "TEST-VENUE",
    position: Object.freeze({ positionId: "position-1", side: "long", quantity: 12 }),
    orderSnapshotBasis: "pre_action",
    venueAdjustmentPolicy: "not_auto_adjusted",
    orders: Object.freeze([order]),
  });
  const plan = createProtectiveOrderReconciliationPlan(syntheticThreeForOneSplit, input);

  assert.equal(plan.readOnly, true);
  assert.equal(plan.writesPerformed, 0);
  assert.deepEqual(plan.executableOperations, []);
  assert.equal(plan.disposition, "manual_review_required");
  assert.equal(plan.orders[0].theoreticalSplitAdjustedTriggerPrice, 30);
  assert.equal(plan.orders[0].theoreticalSplitAdjustedQuantity, 36);
  assert.match(plan.planId, /^[a-f0-9]{64}$/);
  assert.deepEqual(order, { orderId: "stop-1", orderType: "stop_loss", status: "open", triggerPrice: 90, quantity: 12 });
  const reordered = createProtectiveOrderReconciliationPlan(syntheticThreeForOneSplit, { ...input, orders: [order] });
  assert.equal(reordered.planId, plan.planId);
});

test("protective reconciliation is disabled without an exact or venue-rule-derived instant", () => {
  const plan = createProtectiveOrderReconciliationPlan(syntheticDateOnlySplit, {
    capturedAtMs: SYNTHETIC_BASE_MS + 5 * hour,
    underlyingAssetId: "fixture:equity:synthetic",
    underlyingVenue: "TEST-VENUE",
    position: { positionId: "position-1", side: "long", quantity: 12 },
    orderSnapshotBasis: "pre_action",
    venueAdjustmentPolicy: "not_auto_adjusted",
    orders: [{ orderId: "stop-1", orderType: "stop_loss", status: "open", triggerPrice: 90, quantity: 12 }],
  });
  assert.equal(plan.disposition, "effective_time_unverified");
  assert.equal(plan.orders[0].theoreticalSplitAdjustedTriggerPrice, null);
  assert.equal(plan.orders[0].theoreticalSplitAdjustedQuantity, null);
  assert.deepEqual(plan.executableOperations, []);
});

test("the synthetic fixture effective instant uses the venue-local date", () => {
  assert.equal(new Date(syntheticThreeForOneSplit.effectiveAtMs).toISOString().slice(0, 10), "2030-01-01");
  assert.ok(syntheticThreeForOneSplit.effectiveAtMs >= SYNTHETIC_BASE_MS);
});

test("source links and venue timing labels must be strings even when arrays stringify identically", () => {
  const event = syntheticVenueRuleSplit;
  for (const key of ["source", "effectiveTimeEvidence"]) {
    const evidence = event[key];
    assert.throws(() => validateCorporateActionEvent({ ...event, [key]: { ...evidence, url: [evidence.url] } }), /source URL/);
  }
  for (const key of ["effectiveSession", "effectiveTimeBasis"]) {
    assert.throws(() => validateCorporateActionEvent({ ...event, [key]: [event[key]] }), /session|effective-time basis/);
  }
});
