import test from "node:test";
import assert from "node:assert/strict";
import { summarizeBacktestCandleSpacing } from "../lib/backtest-candle-spacing.ts";

const HOUR = 60 * 60 * 1000;
const base = Date.UTC(2026, 0, 5);

function candle(timestamp) {
  return { timestamp, open: 100, high: 101, low: 99, close: 100, volume: 10, turnover: 1_000 };
}

test("summarizes observed spacing independent of archive input order", () => {
  const summary = summarizeBacktestCandleSpacing([candle(base + 12 * HOUR), candle(base), candle(base + 4 * HOUR), candle(base + 6 * HOUR), candle(base + 16 * HOUR)], "4H");

  assert.deepEqual(summary, {
    intervalMs: 4 * HOUR,
    candleCount: 5,
    adjacentPairs: 4,
    onIntervalPairs: 2,
    longerSpacings: 1,
    shorterSpacings: 1,
    largestLongerSpacing: { fromTimestamp: base + 6 * HOUR, toTimestamp: base + 12 * HOUR, elapsedMs: 6 * HOUR },
  });
});

test("regular spacing reports no longer-than-interval gap", () => {
  const summary = summarizeBacktestCandleSpacing([candle(base), candle(base + 4 * HOUR), candle(base + 8 * HOUR)], "4H");
  assert.equal(summary.onIntervalPairs, 2);
  assert.equal(summary.longerSpacings, 0);
  assert.equal(summary.shorterSpacings, 0);
  assert.equal(summary.largestLongerSpacing, null);
});

test("reports a weekend-sized daily timestamp gap without classifying its cause", () => {
  const summary = summarizeBacktestCandleSpacing([candle(base), candle(base + 3 * 24 * HOUR)], "1D");
  assert.equal(summary.longerSpacings, 1);
  assert.equal(summary.largestLongerSpacing?.elapsedMs, 3 * 24 * HOUR);
  assert.equal("missingCandles" in summary, false);
  assert.equal("cause" in summary, false);
});

test("empty and single-candle archives have no adjacent spacings", () => {
  for (const candles of [[], [candle(base)]]) {
    const summary = summarizeBacktestCandleSpacing(candles, "1H");
    assert.equal(summary.adjacentPairs, 0);
    assert.equal(summary.onIntervalPairs, 0);
    assert.equal(summary.longerSpacings, 0);
    assert.equal(summary.shorterSpacings, 0);
    assert.equal(summary.largestLongerSpacing, null);
  }
});

test("rejects invalid UTC candle timestamps", () => {
  assert.throws(() => summarizeBacktestCandleSpacing([candle(0)], "1H"), /positive, integer UTC timestamps/);
  assert.throws(() => summarizeBacktestCandleSpacing([candle(Number.NaN)], "1H"), /positive, integer UTC timestamps/);
});
