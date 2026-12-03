import test from "node:test";
import assert from "node:assert/strict";
import { summarizeBacktestTradeDistribution } from "../lib/backtest-outcomes.ts";

test("summarizes holdout trade wins, losses, flat trades, and interpolated return quantiles", () => {
  const trades = [-4, -2, 0, 2, 6, 8].map(returnPct => ({ returnPct }));
  assert.deepEqual(summarizeBacktestTradeDistribution(trades), {
    trades: 6,
    wins: 3,
    losses: 2,
    flat: 1,
    medianReturnPct: 1,
    p05ReturnPct: -3.5,
    p95ReturnPct: 7.5,
    medianWinPct: 6,
    medianLossPct: -3,
  });
});

test("empty trade logs report zero counts without inventing return statistics", () => {
  assert.deepEqual(summarizeBacktestTradeDistribution([]), {
    trades: 0,
    wins: 0,
    losses: 0,
    flat: 0,
    medianReturnPct: null,
    p05ReturnPct: null,
    p95ReturnPct: null,
    medianWinPct: null,
    medianLossPct: null,
  });
});

test("missing or invalid archived trade logs fail closed", () => {
  assert.equal(summarizeBacktestTradeDistribution(undefined), null);
  assert.equal(summarizeBacktestTradeDistribution([{ returnPct: "2" }]), null);
  assert.equal(summarizeBacktestTradeDistribution([{ returnPct: Number.NaN }]), null);
  assert.equal(summarizeBacktestTradeDistribution(Array.from({ length: 1_001 }, () => ({ returnPct: 1 }))), null);
});
