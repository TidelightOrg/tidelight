import test from "node:test";
import assert from "node:assert/strict";
import { BACKTEST_PARAMETERS, BACKTEST_VARIANT_KEYS, buildSignals, createBacktestVariantLedger, parseBacktestVariantLedger, parseBacktestReferenceBaselines, runBacktest, runBacktestReferenceBaselines, runCostSensitivity, runRandomEntryPlacebo, runWalkForward } from "../lib/backtest.ts";
import { backtestMetricsMatch } from "../lib/backtest-result-integrity.ts";

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const ONE_DAY = 24 * 60 * 60 * 1000;
const start = Date.UTC(2025, 0, 1);

function fixture(count = 1_000, interval = FOUR_HOURS, firstTimestamp = start) {
  const candles = [];
  let prior = 100;
  for (let i = 0; i < count; i += 1) {
    const close = 100 + i * 0.025 + 6 * Math.sin(i / 17) + 2 * Math.sin(i / 5);
    const open = prior;
    candles.push({
      timestamp: firstTimestamp + i * interval,
      open,
      high: Math.max(open, close) + 0.15,
      low: Math.min(open, close) - 0.15,
      close,
      volume: 1_000 + i,
      turnover: 100_000 + i,
    });
    prior = close;
  }
  return candles;
}

test("runs a chronological holdout over at least 60 days with costs and a trade ledger", () => {
  const candles = fixture();
  const result = runBacktest("RAAPLUSDT", "4H", candles);
  assert.equal(result.candleCount, 1_000);
  assert.ok(result.dataEnd - result.dataStart >= 60 * 24 * 60 * 60 * 1000);
  assert.ok(result.dataEnd - candles[result.splitIndex].timestamp >= 30 * 24 * 60 * 60 * 1000);
  assert.ok(result.test.candles >= 20);
  assert.ok(result.test.tradeLog.length > 0);
  assert.ok(result.test.tradeLog.every((trade) => Number.isFinite(trade.returnPct)));
  assert.ok(result.test.equityCurve.every((point) => Number.isFinite(point.equity) && point.equity > 0));
  assert.ok(result.validation.trainingDays >= 30);
  assert.ok(result.validation.holdoutDays >= 30);
  assert.equal(result.validation.holdoutExcessReturnPct, result.test.totalReturnPct - result.test.buyAndHoldReturnPct);
  assert.ok(["outperformed_benchmark", "matched_benchmark", "underperformed_benchmark", "insufficient_trades"].includes(result.validation.verdict));
});

test("cash and fixed-exposure baselines use the exact holdout close window and both modeled costs", () => {
  const candles = fixture(540);
  const result = runBacktest("RAAPLUSDT", "4H", candles, candles.at(-1).timestamp + FOUR_HOURS);
  const baselines = runBacktestReferenceBaselines(candles, result.splitIndex, candles.length);
  const cost = (BACKTEST_PARAMETERS.feeBpsPerSide + BACKTEST_PARAMETERS.slippageBpsPerSide) / 10_000;
  const budget = BACKTEST_PARAMETERS.initialEquity * 0.5;
  const startClose = candles[result.splitIndex].close;
  const endClose = candles.at(-1).close;
  const quantity = budget / (startClose * (1 + cost));
  const expectedEndingEquity = BACKTEST_PARAMETERS.initialEquity - budget + quantity * endClose * (1 - cost);
  assert.equal(baselines.cash.returnPct, 0);
  assert.equal(baselines.cash.maxDrawdownPct, 0);
  assert.equal(baselines.cash.endingEquity, BACKTEST_PARAMETERS.initialEquity);
  assert.equal(baselines.fixedExposure.allocationPct, 50);
  assert.equal(baselines.fixedExposure.returnPct, (expectedEndingEquity / BACKTEST_PARAMETERS.initialEquity - 1) * 100);
  assert.ok(Math.abs(baselines.fixedExposure.grossTurnoverPct - ((quantity * startClose + quantity * endClose) / BACKTEST_PARAMETERS.initialEquity) * 100) < 1e-9);

  const changedTraining = candles.map((candle, index) => index < result.splitIndex
    ? { ...candle, open: candle.open + 500, high: candle.high + 500, low: candle.low + 500, close: candle.close + 500 }
    : candle);
  assert.deepEqual(runBacktestReferenceBaselines(changedTraining, result.splitIndex, candles.length), baselines, "training candles cannot change a same-window reference result");
  assert.deepEqual(parseBacktestReferenceBaselines({ ...baselines, momentum: {}, randomEntry: {} }), baselines);
  assert.equal(parseBacktestReferenceBaselines({ cash: baselines.cash }), null, "older or incomplete archived baselines are omitted safely");
  assert.throws(() => runBacktestReferenceBaselines(candles, candles.length, candles.length), /non-empty completed holdout window/);
  const invalidHoldout = [...candles];
  invalidHoldout[result.splitIndex] = { ...invalidHoldout[result.splitIndex], close: 0 };
  assert.throws(() => runBacktestReferenceBaselines(invalidHoldout, result.splitIndex), /finite, positive holdout close prices/);
});

test("fixed-rule ledger records all variants on one capture and rejects incomplete archives", () => {
  const candles = fixture(540);
  const evaluatedAt = candles.at(-1).timestamp + FOUR_HOURS;
  const results = BACKTEST_VARIANT_KEYS.map(strategyKey => ({ strategyKey, result: runBacktest("RAAPLUSDT", "4H", candles, evaluatedAt, strategyKey) }));
  const ledger = createBacktestVariantLedger(results, "rsi_reversion_v1");
  assert.equal(ledger.variants.length, BACKTEST_VARIANT_KEYS.length);
  assert.equal(ledger.selectedStrategyKey, "rsi_reversion_v1");
  assert.deepEqual(ledger.variants.map(item => item.strategyKey), BACKTEST_VARIANT_KEYS);
  assert.deepEqual(ledger.variants.map(item => item.selected), BACKTEST_VARIANT_KEYS.map(key => key === "rsi_reversion_v1"));
  assert.equal(parseBacktestVariantLedger(ledger)?.selectedStrategyKey, "rsi_reversion_v1");
  assert.equal(parseBacktestVariantLedger({ ...ledger, variants: ledger.variants.slice(1) }), null);
  assert.equal(parseBacktestVariantLedger({ ...ledger, variants: ledger.variants.map(item => ({ ...item, selected: false })) }), null);
  assert.equal(parseBacktestVariantLedger({ ...ledger, variants: ledger.variants.map((item, index) => index ? item : { ...item, holdout: { ...item.holdout, maxDrawdownPct: -1 } }) }), null);
  assert.throws(() => createBacktestVariantLedger(results.slice(1), "rsi_reversion_v1"), /complete fixed-rule comparison/);
});

test("a deterministic replay matches its archived training and holdout metrics", () => {
  const candles = fixture(540);
  const result = runBacktest("RAAPLUSDT", "4H", candles, candles.at(-1).timestamp + FOUR_HOURS);
  assert.equal(backtestMetricsMatch(result.train, result.train), true);
  assert.equal(backtestMetricsMatch(result.test, result.test), true);
  assert.equal(backtestMetricsMatch({ ...result.test, totalReturnPct: result.test.totalReturnPct + 1 }, result.test), false);
  assert.equal(backtestMetricsMatch({ ...result.test, grossTurnoverPct: result.test.grossTurnoverPct + 1 }, result.test), false);
  const earlierArchive = { ...result.test };
  delete earlierArchive.exposurePct;
  delete earlierArchive.grossTurnoverPct;
  assert.equal(backtestMetricsMatch(earlierArchive, result.test), true, "older saved metrics remain reproducible without additive fields");
});

test("reports holdout exposure bars and cumulative gross turnover from actual trade notionals", () => {
  const candles = fixture(540);
  const result = runBacktest("RAAPLUSDT", "4H", candles, candles.at(-1).timestamp + FOUR_HOURS);
  const signals = buildSignals(candles, result.strategyKey);
  let held = false;
  let heldBars = 0;
  for (let i = result.splitIndex; i < candles.length; i += 1) {
    const hasSignal = i > 0 && signals[i - 1] === true;
    if (!held && hasSignal) held = true;
    else if (held && !hasSignal) held = false;
    if (held) heldBars += 1;
  }
  assert.equal(result.test.exposurePct, (heldBars / result.test.candles) * 100);

  const cost = (BACKTEST_PARAMETERS.feeBpsPerSide + BACKTEST_PARAMETERS.slippageBpsPerSide) / 10_000;
  let equity = BACKTEST_PARAMETERS.initialEquity;
  let grossNotional = 0;
  for (const trade of result.test.tradeLog) {
    const quantity = equity / (trade.entryPrice * (1 + cost));
    grossNotional += quantity * trade.entryPrice + quantity * trade.exitPrice;
    equity = quantity * trade.exitPrice * (1 - cost);
  }
  assert.ok(result.test.tradeLog.length > 0);
  const expectedTurnoverPct = (grossNotional / BACKTEST_PARAMETERS.initialEquity) * 100;
  assert.ok(Math.abs(result.test.grossTurnoverPct - expectedTurnoverPct) < 1e-9);
});

test("no-trade holdouts report zero exposure and turnover", () => {
  let prior = 100;
  const candles = Array.from({ length: 540 }, (_, index) => {
    const close = 100 + index * 0.01;
    const open = prior;
    prior = close;
    return { timestamp: start + index * FOUR_HOURS, open, high: close + 0.1, low: open - 0.1, close, volume: 1_000, turnover: 100_000 };
  });
  const result = runBacktest("RAAPLUSDT", "4H", candles, candles.at(-1).timestamp + FOUR_HOURS, "rsi_reversion_v1");
  assert.equal(result.test.trades, 0);
  assert.equal(result.test.exposurePct, 0);
  assert.equal(result.test.grossTurnoverPct, 0);
});

test("uses current Bitget-sized 4H history while preserving 30-day training and holdout windows", () => {
  const candles = fixture(540);
  const result = runBacktest("RTSLAUSDT", "4H", candles);
  const day = 24 * 60 * 60 * 1000;
  assert.equal(result.parameters.trainFraction, 0.66);
  assert.ok(candles.at(-1).timestamp - candles[0].timestamp >= 60 * day);
  assert.ok(candles.at(-1).timestamp - candles[result.splitIndex].timestamp >= 30 * day);
  assert.ok(candles[result.splitIndex - 1].timestamp - candles[result.parameters.slowWindow].timestamp >= 30 * day);
});

test("moves the split back when missing candles would make the calendar holdout shorter than 30 days", () => {
  const complete = fixture(540);
  const candles = complete.filter((_, index) => index === 0 || index > 13);
  const countBasedSplit = Math.floor(candles.length * 0.66);
  const asOf = candles.at(-1).timestamp + FOUR_HOURS;
  const result = runBacktest("RAAPLUSDT", "4H", candles, asOf);

  assert.ok(result.splitIndex < countBasedSplit);
  assert.ok(result.validation.trainingDays >= 30);
  assert.ok(result.validation.holdoutDays >= 30);
  assert.ok(result.test.candles >= 20);

  const baseCost = runCostSensitivity("RAAPLUSDT", "4H", candles, asOf, result.strategyKey)[0];
  assert.equal(baseCost.returnPct, result.test.totalReturnPct, "base cost sensitivity uses the exact replay holdout");

  const placebo = runRandomEntryPlacebo(candles, "4H", asOf, result.strategyKey, result.test.totalReturnPct);
  const changedHoldout = [...candles];
  const changedIndex = result.splitIndex + 1;
  const changedClose = changedHoldout[changedIndex].close + 20;
  changedHoldout[changedIndex] = { ...changedHoldout[changedIndex], close: changedClose, high: Math.max(changedHoldout[changedIndex].open, changedClose) + 0.15 };
  const placeboAfterHoldoutChange = runRandomEntryPlacebo(changedHoldout, "4H", asOf, result.strategyKey, result.test.totalReturnPct);
  assert.deepEqual(placeboAfterHoldoutChange, placebo, "the placebo training rates and seed exclude all candles after the resolved split");
});

test("rejects 90 daily candles when the SMA warm-up leaves too little evaluated training data", () => {
  assert.throws(() => runBacktest("RAAPLUSDT", "1D", fixture(90, ONE_DAY)), /required 30-day training window after indicator warm-up/);
});

test("excludes the current unfinished candle from the run and its score", () => {
  const asOf = Date.UTC(2026, 9, 5, 13, 30);
  const currentBarStart = Math.floor(asOf / FOUR_HOURS) * FOUR_HOURS;
  const candles = fixture(540, FOUR_HOURS, currentBarStart - 539 * FOUR_HOURS);
  const changedForming = [...candles];
  changedForming[539] = { ...changedForming[539], open: 90, high: 240, low: 89, close: 230 };

  const result = runBacktest("RTSLAUSDT", "4H", candles, asOf);
  const changedResult = runBacktest("RTSLAUSDT", "4H", changedForming, asOf);
  assert.equal(result.candleCount, 539);
  assert.equal(result.dataEnd, currentBarStart - FOUR_HOURS);
  assert.deepEqual(changedResult, result);
});

test("produces the same result when provider candles arrive in reverse order", () => {
  const candles = fixture();
  assert.deepEqual(runBacktest("RAAPLUSDT", "4H", candles), runBacktest("RAAPLUSDT", "4H", [...candles].reverse()));
});

test("rejects malformed OHLC, negative volume, and duplicate timestamps", () => {
  const badOhlc = fixture();
  badOhlc[900] = { ...badOhlc[900], high: 1 };
  assert.throws(() => runBacktest("RAAPLUSDT", "4H", badOhlc), /inconsistent OHLC/);

  const badVolume = fixture();
  badVolume[900] = { ...badVolume[900], volume: -1 };
  assert.throws(() => runBacktest("RAAPLUSDT", "4H", badVolume), /invalid volume/);

  const duplicate = fixture();
  duplicate[900] = { ...duplicate[900], timestamp: duplicate[899].timestamp };
  assert.throws(() => runBacktest("RAAPLUSDT", "4H", duplicate), /duplicate timestamps/);
});

test("rejects data that cannot support the required overall and holdout windows", () => {
  assert.throws(() => runBacktest("RAAPLUSDT", "4H", fixture(79)), /At least 80/);
  assert.throws(() => runBacktest("RAAPLUSDT", "4H", fixture(400)), /required 30-day training window after indicator warm-up/);
});

test("changing a future candle cannot rewrite trades that already exited", () => {
  const original = fixture();
  const changedAt = 850;
  const revised = [...original];
  revised[changedAt] = { ...revised[changedAt], open: 220, high: 230, low: 210, close: 225 };
  const before = runBacktest("RAAPLUSDT", "4H", original);
  const after = runBacktest("RAAPLUSDT", "4H", revised);
  const cutoff = original[changedAt].timestamp;
  assert.deepEqual(
    after.test.tradeLog.filter((trade) => trade.exitTime < cutoff),
    before.test.tradeLog.filter((trade) => trade.exitTime < cutoff),
  );
});

test("walk-forward windows are disjoint, chronological, and reproducible", () => {
  const candles = fixture(1_000);
  const result = runWalkForward("RAAPLUSDT", "4H", candles);
  assert.equal(result.totalFolds, 3);
  assert.equal(result.folds[0].testStart, candles.at(-1 - Math.floor((candles.length - 50) / 4) * 3 + 1).timestamp);
  assert.ok(result.folds[0].testEnd < result.folds[1].testStart);
  assert.ok(result.folds[1].testEnd < result.folds[2].testStart);
  assert.ok(result.folds.every((fold) => fold.metrics.candles >= 60));
  assert.deepEqual(result, runWalkForward("RAAPLUSDT", "4H", candles));
});

test("cost stress uses identical candles and shows increasing assumed friction", () => {
  const scenarios = runCostSensitivity("RAAPLUSDT", "4H", fixture());
  assert.deepEqual(scenarios.map(({ label }) => label), ["Base", "Elevated", "Stress"]);
  assert.ok(scenarios[0].feeBpsPerSide < scenarios[1].feeBpsPerSide);
  assert.ok(scenarios[1].slippageBpsPerSide < scenarios[2].slippageBpsPerSide);
  assert.ok(scenarios.every((item) => Number.isFinite(item.returnPct)));
  assert.ok(scenarios[2].returnPct <= scenarios[0].returnPct);
});

test("random long/cash placebo is reproducible and seeds only from the training window", () => {
  const candles = fixture(1_000);
  const result = runBacktest("RAAPLUSDT", "4H", candles);
  const placebo = runRandomEntryPlacebo(candles, "4H", Date.now(), result.strategyKey, result.test.totalReturnPct);
  const repeated = runRandomEntryPlacebo(candles, "4H", Date.now(), result.strategyKey, result.test.totalReturnPct);
  assert.deepEqual(placebo, repeated);
  assert.equal(placebo.version, 4);
  assert.equal(placebo.simulations, 100);
  assert.equal(runRandomEntryPlacebo(candles, "4H", Date.now(), result.strategyKey, result.test.totalReturnPct, Number.NaN).simulations, 100);
  assert.ok(placebo.p05ReturnPct <= placebo.medianReturnPct);
  assert.ok(placebo.medianReturnPct <= placebo.p95ReturnPct);
  assert.ok(placebo.beatsStrategyPct >= 0 && placebo.beatsStrategyPct <= 100);

  const changedHoldout = [...candles];
  changedHoldout[900] = { ...changedHoldout[900], open: 220, high: 230, low: 210, close: 225 };
  const changed = runRandomEntryPlacebo(changedHoldout, "4H", Date.now(), result.strategyKey, result.test.totalReturnPct);
  assert.equal(changed.seed, placebo.seed, "holdout prices cannot influence placebo randomization");
  assert.equal(changed.trainingEntryRatePerBar, placebo.trainingEntryRatePerBar);
  assert.equal(changed.trainingExitRatePerBar, placebo.trainingExitRatePerBar);
});

test("random placebo uses state-conditional training hazards and can enter at the first holdout open", () => {
  const interval = FOUR_HOURS;
  const candles = [];
  let priorClose = 100;
  for (let i = 0; i < 1_000; i += 1) {
    const close = i < 660 ? 100 + i * 0.1 : 100 + 659 * 0.1;
    const open = priorClose;
    candles.push({ timestamp: start + i * interval, open, high: Math.max(open, close) + 0.1, low: Math.min(open, close) - 0.1, close, volume: 1_000, turnover: 100_000 });
    priorClose = close;
  }
  const splitIndex = Math.floor(candles.length * 0.66);
  const firstHoldout = candles[splitIndex];
  const surge = firstHoldout.open * 1.4;
  candles[splitIndex] = { ...firstHoldout, high: surge + 0.1, close: surge };
  for (let i = splitIndex + 1; i < candles.length; i += 1) candles[i] = { ...candles[i], open: surge, high: surge + 0.1, low: surge - 0.1, close: surge };

  const placebo = runRandomEntryPlacebo(candles, "4H", Date.now(), "sma_trend_v1", 39, 500);
  assert.equal(placebo.trainingEntryRatePerBar, 1, "the sole observed cash-state transition is one entry per eligible cash bar");
  assert.equal(placebo.trainingExitRatePerBar, 0, "no exit from the long state was observed in training");
  assert.ok(placebo.p05ReturnPct > 30, "training-only initialization permits placebo exposure at the first holdout open");
});

test("all-long training occupancy initializes the placebo long without future data", () => {
  const candles = fixture(1_000).map((candle, index) => ({ ...candle, open: 100 + index, close: 101 + index, high: 101.1 + index, low: 99 + index }));
  const result = runBacktest("NVDAUSDT", "4H", candles, Date.now(), "channel_breakout_v1");
  const placebo = runRandomEntryPlacebo(candles, "4H", Date.now(), result.strategyKey, result.test.totalReturnPct, 100);
  assert.equal(placebo.initialState, "training_long_occupancy");
  assert.equal(placebo.trainingEntryRatePerBar, 0);
  assert.equal(placebo.trainingExitRatePerBar, 0);
  assert.ok(placebo.p05ReturnPct > 0, "all-long training initializes simulated exposure long during holdout");
});

test("placebo initial exposure follows the stationary training-state probability", () => {
  const split = 660;
  const candles = [];
  let previous = 100;
  for (let i = 0; i < 1_000; i += 1) {
    const close = i < split ? 100 + 15 * Math.sin(i / 28) : previous;
    candles.push({ timestamp: start + i * FOUR_HOURS, open: previous, high: Math.max(previous, close) + 0.1, low: Math.min(previous, close) - 0.1, close, volume: 1_000, turnover: 100_000 });
    previous = close;
  }
  const surge = candles[split].open * 1.4;
  candles[split] = { ...candles[split], high: surge + 0.1, close: surge };
  for (let i = split + 1; i < candles.length; i += 1) candles[i] = { ...candles[i], open: surge, close: surge, high: surge + 0.1, low: surge - 0.1 };
  const placebo = runRandomEntryPlacebo(candles, "4H", Date.now(), "sma_trend_v1", 20, 500);
  const expected = placebo.trainingEntryRatePerBar / (placebo.trainingEntryRatePerBar + placebo.trainingExitRatePerBar);
  assert.ok(expected > 0.1 && expected < 0.9);
  assert.ok(Math.abs(placebo.beatsStrategyPct / 100 - expected) < 0.08, "the first holdout move reveals the initial long share");
});

test("trend pullback and semiconductor breakout are deterministic, boolean, causal rules", () => {
  const candles = fixture();
  for (const strategy of ["trend_pullback_v1", "semi_breakout_v1"]) {
    const signals = buildSignals(candles, strategy);
    assert.equal(signals.length, candles.length);
    assert.ok(signals.every((signal) => typeof signal === "boolean"));
    assert.deepEqual(signals, buildSignals(candles, strategy));

    const changed = [...candles];
    const changedAt = 800;
    changed[changedAt] = { ...changed[changedAt], open: 125, high: 150, low: 120, close: 149, volume: 1_000_000 };
    assert.deepEqual(buildSignals(changed, strategy).slice(0, changedAt), signals.slice(0, changedAt));
  }
});

test("the volume-confirmed semiconductor rule stays flat when volume is unavailable", () => {
  const candles = fixture().map((candle) => ({ ...candle, volume: null }));
  assert.ok(buildSignals(candles, "semi_breakout_v1").every((signal) => signal === false));
});
