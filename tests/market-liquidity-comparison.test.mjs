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

test("subnormal target quantities preserve bid and ask slippage on approved synthetic venues", () => {
  const subnormalBookA = {
    ...syntheticBookA,
    bids: [{ price: 0.25, quantity: 1 }],
    asks: [{ price: 0.4, quantity: 1 }],
  };
  const subnormalBookB = {
    ...syntheticBookB,
    bids: [{ price: 0.25, quantity: 1 }],
    asks: [{ price: 0.4, quantity: 1 }],
  };
  const result = compareVenueLiquidity({
    ...common,
    depthBandBps: 3_000,
    targetBaseQuantity: Number.MIN_VALUE,
    left: subnormalBookA,
    right: subnormalBookB,
  });

  assert.equal(result.status, "available");
  if (result.status !== "available") return;
  const expectedBuySlippageBps = (0.4 - 0.325) / 0.325 * 10_000;
  const expectedSellSlippageBps = (0.325 - 0.25) / 0.325 * 10_000;
  for (const venue of [result.left, result.right]) {
    assert.ok(Math.abs(venue.metrics.buySlippageBps - expectedBuySlippageBps) < 1e-9);
    assert.ok(Math.abs(venue.metrics.sellSlippageBps - expectedSellSlippageBps) < 1e-9);
    assert.ok(venue.metrics.bidDepthQuote > 0);
    assert.ok(venue.metrics.askDepthQuote > 0);
  }
});

test("liquidity math stays finite for large prices and refuses overflowing quote notionals", () => {
  const highPriceBook = {
    ...syntheticBookA,
    bids: [{ price: 1e308, quantity: 1 }],
    asks: [{ price: 1.1e308, quantity: 1 }],
  };
  const highPriceResult = compareVenueLiquidity({
    ...common,
    targetBaseQuantity: 1,
    left: highPriceBook,
    right: syntheticBookB,
  });
  assert.equal(highPriceResult.status, "available");
  if (highPriceResult.status === "available") {
    assert.ok(Number.isFinite(highPriceResult.left.metrics.midpoint));
    assert.ok(Math.abs(highPriceResult.left.metrics.midpoint / 1.05e308 - 1) < 1e-15);
    assert.ok(Math.abs(highPriceResult.left.metrics.spreadBps - 952.3809523809524) < 1e-6);
    assert.ok(Number.isFinite(highPriceResult.left.metrics.buySlippageBps));
    assert.ok(Number.isFinite(highPriceResult.left.metrics.sellSlippageBps));
  }

  const overflowingNotionalBook = {
    ...syntheticBookA,
    bids: [{ price: 99.9, quantity: 1e308 }],
    asks: [{ price: 100.1, quantity: 1e308 }],
  };
  assert.deepEqual(compareVenueLiquidity({
    ...common,
    left: overflowingNotionalBook,
    right: syntheticBookB,
  }), { status: "unavailable", reason: "non_finite_metrics" });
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
