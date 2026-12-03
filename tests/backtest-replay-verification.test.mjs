import test from "node:test";
import assert from "node:assert/strict";
import { BACKTEST_VARIANT_KEYS, createBacktestVariantLedger, runBacktest, runBacktestReferenceBaselines } from "../lib/backtest.ts";
import { createBacktestExperimentManifest, BACKTEST_ENGINE_VERSION } from "../lib/backtest-manifest.ts";
import { reproduceBacktestMetrics, reproduceBacktestReferenceBaselines, reproduceBacktestVariantLedger } from "../lib/backtest-replay-verification.ts";

const start = 1_750_000_000_000;
const day = 24 * 60 * 60 * 1000;
const candles = Array.from({ length: 250 }, (_, index) => {
  const close = 100 + index * 0.08 + Math.sin(index / 7) * 3;
  return { timestamp: start + index * day, open: close - 0.2, high: close + 1, low: close - 1, close, volume: 1000 + index, turnover: (1000 + index) * close };
});
const capturedAt = candles.at(-1).timestamp + day;
const result = runBacktest("RAAPLUSDT", "1D", candles, capturedAt, "sma_trend_v1");
const manifest = createBacktestExperimentManifest({
  symbol: "RAAPLUSDT",
  marketCategory: "SPOT",
  interval: "1D",
  assetName: "Apple Inc.",
  assetKind: "Reality rToken",
  strategyKey: "sma_trend_v1",
  candles,
  splitIndex: result.splitIndex,
  trainStart: result.trainStart,
  capturedAt,
  providerTimestamp: capturedAt - 1000,
  feeBpsPerSide: result.parameters.feeBpsPerSide,
  slippageBpsPerSide: result.parameters.slippageBpsPerSide,
  initialEquity: result.parameters.initialEquity,
  sourceRevision: "a".repeat(40),
});

const input = {
  engineVersion: manifest.engine.version,
  symbol: "RAAPLUSDT",
  interval: "1D",
  strategyKey: "sma_trend_v1",
  candles,
  capturedAt,
  trainMetrics: result.train,
  holdoutMetrics: result.test,
};
const variantResults = BACKTEST_VARIANT_KEYS.map(strategyKey => ({
  strategyKey,
  result: strategyKey === result.strategyKey ? result : runBacktest("RAAPLUSDT", "1D", candles, capturedAt, strategyKey),
}));
const variantLedger = createBacktestVariantLedger(variantResults, result.strategyKey);
const variantInput = { engineVersion: manifest.engine.version, symbol: "RAAPLUSDT", interval: "1D", selectedStrategyKey: "sma_trend_v1", candles, capturedAt, ledger: variantLedger };
const baselines = runBacktestReferenceBaselines(candles, result.splitIndex, candles.length);
const baselineInput = { engineVersion: manifest.engine.version, symbol: "RAAPLUSDT", interval: "1D", strategyKey: "sma_trend_v1", candles, capturedAt, baselines };

test("public and private replay verification reproduces both saved metric windows", () => {
  assert.equal(reproduceBacktestMetrics(input), true);
});

test("metric edits fail reproduction while unsupported engines remain explicitly unmeasured", () => {
  assert.equal(reproduceBacktestMetrics({ ...input, holdoutMetrics: { ...result.test, totalReturnPct: result.test.totalReturnPct + 1 } }), false);
  assert.equal(reproduceBacktestMetrics({ ...input, engineVersion: "alpha-backtest-v2" }), null);
  assert.equal(reproduceBacktestMetrics({ ...input, strategyKey: "unknown_strategy" }), null);
});

test("replay verification remains fail-closed on malformed archived candles", () => {
  assert.equal(reproduceBacktestMetrics({ ...input, engineVersion: BACKTEST_ENGINE_VERSION, candles: [] }), false);
});

test("all archived rule metrics reproduce and edited or misattributed selection ledgers fail closed", () => {
  assert.equal(reproduceBacktestVariantLedger(variantInput), true);
  const changedMetrics = structuredClone(variantLedger);
  changedMetrics.variants[1].training.totalReturnPct += 1;
  assert.equal(reproduceBacktestVariantLedger({ ...variantInput, ledger: changedMetrics }), false);
  assert.equal(reproduceBacktestVariantLedger({ ...variantInput, selectedStrategyKey: "channel_breakout_v1" }), false);
  assert.equal(reproduceBacktestVariantLedger({ ...variantInput, ledger: { ...variantLedger, variants: [] } }), false);
  assert.equal(reproduceBacktestVariantLedger({ ...variantInput, ledger: undefined }), null);
  assert.equal(reproduceBacktestVariantLedger({ ...variantInput, engineVersion: "alpha-backtest-v2" }), null);
});

test("archived reference baselines reproduce from the same verified holdout candles", () => {
  assert.equal(reproduceBacktestReferenceBaselines(baselineInput), true);
  assert.equal(reproduceBacktestReferenceBaselines({ ...baselineInput, baselines: { ...baselines, cash: { ...baselines.cash, returnPct: 2 } } }), false);
  assert.equal(reproduceBacktestReferenceBaselines({ ...baselineInput, baselines: { ...baselines, fixedExposure: { ...baselines.fixedExposure, grossTurnoverPct: baselines.fixedExposure.grossTurnoverPct + 1 } } }), false);
  assert.equal(reproduceBacktestReferenceBaselines({ ...baselineInput, baselines: undefined }), null);
  assert.equal(reproduceBacktestReferenceBaselines({ ...baselineInput, engineVersion: "alpha-backtest-v2" }), null);
  assert.equal(reproduceBacktestReferenceBaselines({ ...baselineInput, strategyKey: "unknown_strategy" }), null);
  assert.equal(reproduceBacktestReferenceBaselines({ ...baselineInput, candles: [] }), false);
});
