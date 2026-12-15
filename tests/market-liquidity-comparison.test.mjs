import assert from "node:assert/strict";
import test from "node:test";
import { compareVenueLiquidity } from "../lib/market-liquidity-comparison.ts";
import { syntheticBookA, syntheticBookB } from "./fixtures/source-aware-market-data.mjs";

const now = 1_800_000_000_000;
const common = { evaluatedAtMs: now + 500, maxBookAgeMs: 2_000, maxTimestampSkewMs: 1_000, depthBandBps: 100, targetBaseQuantity: 3 };

test("fixture-only venue liquidity comparison calculates spread, banded depth, and simulated slippage", () => {
  const result = compareVenueLiquidity({ ...common, left: syntheticBookA, right: syntheticBookB });
  assert.equal(result.status, "available");
  if (result.status !== "available") return;
  assert.equal(result.timestampSkewMs, 500);
  assert.equal(result.left.venueProductId, "TEST-USD-A");
  assert.equal(result.right.venueProductId, "TEST/USD-B");
  assert.ok(Math.abs(result.left.metrics.spreadBps - 20) < 0.000001);
  assert.ok(Math.abs(result.right.metrics.spreadBps - 40) < 0.000001);
  assert.ok(Math.abs(result.spreadDifferenceBps - 20) < 0.000001);
  assert.ok(Math.abs(result.left.metrics.bidDepthQuote - 498.3) < 0.000001);
  assert.ok(Math.abs(result.left.metrics.askDepthQuote - 501.7) < 0.000001);
  assert.ok(Math.abs(result.left.metrics.buySlippageBps - 23.3333333333) < 0.000001);
  assert.ok(Math.abs(result.left.metrics.sellSlippageBps - 23.3333333333) < 0.000001);
  assert.equal(result.left.metrics.askLevelsUsed, 2);
  assert.equal(result.left.metrics.bidLevelsUsed, 2);
});

test("fractional book levels that sum to the target quantity remain fully fillable", () => {
  const fractionalBook = {
    ...syntheticBookA,
    bids: Array.from({ length: 10 }, (_, index) => ({ price: 99.9 - index * 0.01, quantity: 0.1 })),
    asks: Array.from({ length: 10 }, (_, index) => ({ price: 100.1 + index * 0.01, quantity: 0.1 })),
  };
  const result = compareVenueLiquidity({ ...common, targetBaseQuantity: 1, left: fractionalBook, right: syntheticBookB });
  assert.equal(result.status, "available");
  if (result.status !== "available") return;
  assert.ok(Number.isFinite(result.left.metrics.buySlippageBps));
  assert.ok(Number.isFinite(result.left.metrics.sellSlippageBps));
  assert.equal(result.left.metrics.askLevelsUsed, 10);
  assert.equal(result.left.metrics.bidLevelsUsed, 10);
});

test("unavailable liquidity comparisons name the blocker instead of manufacturing metrics", () => {
  const unapproved = compareVenueLiquidity({
    ...common,
    left: { ...syntheticBookA, distributionPermission: "pending" },
    right: syntheticBookB,
  });
  assert.deepEqual(unapproved, { status: "unavailable", reason: "source_permission_not_cleared" });

  assert.deepEqual(compareVenueLiquidity({
    ...common,
    left: { ...syntheticBookA, underlying: null },
    right: syntheticBookB,
  }), { status: "unavailable", reason: "underlying_not_verified" });

  assert.deepEqual(compareVenueLiquidity({
    ...common,
    left: syntheticBookA,
    right: { ...syntheticBookB, baseUnit: "token" },
  }), { status: "unavailable", reason: "base_unit_mismatch" });

  assert.deepEqual(compareVenueLiquidity({
    ...common,
    left: syntheticBookA,
    right: { ...syntheticBookB, session: "unknown" },
  }), { status: "unavailable", reason: "session_mismatch" });
});

test("liquidity comparisons require fresh, closely timestamped snapshots", () => {
  assert.deepEqual(compareVenueLiquidity({
    ...common,
    evaluatedAtMs: now + 3_000,
    left: syntheticBookA,
    right: syntheticBookB,
  }), { status: "unavailable", reason: "stale_book" });

  assert.deepEqual(compareVenueLiquidity({
    ...common,
    maxTimestampSkewMs: 100,
    left: syntheticBookA,
    right: syntheticBookB,
  }), { status: "unavailable", reason: "timestamp_mismatch" });

  assert.deepEqual(compareVenueLiquidity({
    ...common,
    left: { ...syntheticBookA, providerTimestampMs: null },
    right: syntheticBookB,
  }), { status: "unavailable", reason: "provider_timestamp_missing" });
});

test("malformed or crossed books are unavailable and thin depth keeps slippage unknown", () => {
  assert.deepEqual(compareVenueLiquidity({
    ...common,
    left: { ...syntheticBookA, bids: [{ price: 99, quantity: 1 }, { price: 99.5, quantity: 1 }] },
    right: syntheticBookB,
  }), { status: "unavailable", reason: "invalid_depth" });

  assert.deepEqual(compareVenueLiquidity({
    ...common,
    left: { ...syntheticBookA, asks: [{ price: 99.8, quantity: 1 }] },
    right: syntheticBookB,
  }), { status: "unavailable", reason: "crossed_book" });

  const thin = compareVenueLiquidity({
    ...common,
    targetBaseQuantity: 99,
    left: { ...syntheticBookA, bids: [{ price: 99.9, quantity: 0.25 }], asks: [{ price: 100.1, quantity: 0.25 }] },
    right: syntheticBookB,
  });
  assert.equal(thin.status, "available");
  if (thin.status === "available") {
    assert.equal(thin.left.metrics.buySlippageBps, null);
    assert.equal(thin.left.metrics.sellSlippageBps, null);
  }
});


test("liquidity comparison rejects malformed or non-HTTPS identity evidence URLs", () => {
  for (const evidenceUrl of ["not a URL", "http://example.test/identity", "javascript:alert(1)"]) {
    const result = compareVenueLiquidity({
      ...common,
      left: {
        ...syntheticBookA,
        underlying: {
          ...syntheticBookA.underlying,
          evidenceUrls: [evidenceUrl],
        },
      },
      right: syntheticBookB,
    });
    assert.deepEqual(result, { status: "unavailable", reason: "underlying_not_verified" });
  }
});
