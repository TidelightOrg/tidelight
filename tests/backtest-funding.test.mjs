import test from "node:test";
import assert from "node:assert/strict";
import { BACKTEST_VARIANT_KEYS, createBacktestVariantLedger, runBacktest, runBacktestReferenceBaselines, runCostSensitivity, runRandomEntryPlacebo, runWalkForward } from "../lib/backtest.ts";
import { backtestManifestMatchesRun, createBacktestExperimentManifest, verifyBacktestExperimentManifest } from "../lib/backtest-manifest.ts";
import { fingerprintBacktestFunding, validateBacktestFundingSettlements } from "../lib/backtest-funding.ts";
import { reproduceBacktestMetrics, reproduceBacktestReferenceBaselines, reproduceBacktestSupplementaryEvidence, reproduceBacktestVariantLedger } from "../lib/backtest-replay-verification.ts";

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const start = Date.UTC(2026, 0, 1);
const candles = Array.from({ length: 540 }, (_, index) => {
  const close = 100 + index * 0.025 + 6 * Math.sin(index / 17) + 2 * Math.sin(index / 5);
  const prior = index ? 100 + (index - 1) * 0.025 + 6 * Math.sin((index - 1) / 17) + 2 * Math.sin((index - 1) / 5) : close;
  return { timestamp: start + index * FOUR_HOURS, open: prior, high: Math.max(prior, close) + 0.15, low: Math.min(prior, close) - 0.15, close, volume: 1000 + index, turnover: close * (1000 + index) };
});
const capturedAt = candles.at(-1).timestamp + FOUR_HOURS;
const settlements = candles.flatMap((candle, index) => index >= 50 && index <= 538 && index % 2 === 0 ? [{ timestamp: candle.timestamp + FOUR_HOURS, rate: 0.001 }] : []);

function createManifest(result, fundingSettlements = settlements) {
  return createBacktestExperimentManifest({
    symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", assetName: "NVIDIA", assetKind: "stock-perpetual",
    strategyKey: result.strategyKey, candles, splitIndex: result.splitIndex, trainStart: result.trainStart,
    capturedAt, providerTimestamp: capturedAt, feeBpsPerSide: result.parameters.feeBpsPerSide,
    slippageBpsPerSide: result.parameters.slippageBpsPerSide, initialEquity: result.parameters.initialEquity,
    sourceRevision: "a".repeat(40), fundingSettlements, fundingReceivedAt: capturedAt,
  });
}

test("funding archive validation requires ordered 4-hour candle-close settlements and complete 4h/8h coverage", () => {
  assert.equal(validateBacktestFundingSettlements(settlements, candles, "4H", capturedAt), true);
  assert.equal(validateBacktestFundingSettlements([], candles, "4H", capturedAt), false);
  assert.equal(validateBacktestFundingSettlements(settlements, candles, "1D", capturedAt), false);
  assert.equal(validateBacktestFundingSettlements(settlements.map((item, index) => index ? item : { ...item, timestamp: item.timestamp + 1 }), candles, "4H", capturedAt), false);
  assert.equal(validateBacktestFundingSettlements(settlements.filter((_, index) => index !== 5), candles, "4H", capturedAt), false);
  assert.equal(validateBacktestFundingSettlements(settlements.map((item, index) => index ? item : { ...item, rate: Number.NaN }), candles, "4H", capturedAt), false);
  assert.notEqual(fingerprintBacktestFunding(settlements), fingerprintBacktestFunding(settlements.map((item, index) => index ? item : { ...item, rate: 0 })));
});

test("funding-aware results deduct held-position settlements from strategy, buy-and-hold and exposure baselines", () => {
  const priceOnly = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1");
  const funded = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", settlements);
  assert.ok(funded.test.fundingCost > 0);
  assert.ok(funded.test.totalReturnPct < priceOnly.test.totalReturnPct);
  assert.ok(funded.test.buyAndHoldReturnPct < priceOnly.test.buyAndHoldReturnPct);
  const priceOnlyBaselines = runBacktestReferenceBaselines(candles, priceOnly.splitIndex, candles.length);
  const fundedBaselines = runBacktestReferenceBaselines(candles, funded.splitIndex, candles.length, settlements);
  assert.ok(fundedBaselines.fixedExposure.returnPct < priceOnlyBaselines.fixedExposure.returnPct);
  assert.equal(typeof funded.test.fundingCost, "number");

  const negativeRates = settlements.map(item => ({ ...item, rate: -item.rate }));
  const receiving = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", negativeRates);
  assert.ok(receiving.test.fundingCost < 0);
  assert.ok(receiving.test.totalReturnPct > priceOnly.test.totalReturnPct);
});

test("funded manifest commits the settlement archive and rejects absent or changed rates", () => {
  const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", settlements);
  const manifest = createManifest(result);
  assert.equal(manifest.schemaVersion, 2);
  assert.equal(manifest.engine.version, "alpha-backtest-v2");
  assert.equal(manifest.execution.funding, "historical_settlements_included");
  assert.equal(manifest.execution.positionModel, "long_perpetual");
  assert.equal(manifest.dataset.funding.rowCount, settlements.length);
  assert.equal(verifyBacktestExperimentManifest(manifest, candles, settlements), true);
  assert.equal(verifyBacktestExperimentManifest(manifest, candles), false);
  assert.equal(verifyBacktestExperimentManifest(manifest, candles, settlements.map((item, index) => index ? item : { ...item, rate: 0 })), false);
  assert.equal(verifyBacktestExperimentManifest({ ...manifest, execution: { ...manifest.execution, funding: "excluded" } }, candles, settlements), false);
  const row = { symbol: "NVDAUSDT", interval: "4H", strategy_key: result.strategyKey, candle_count: candles.length, data_start: new Date(candles[0].timestamp).toISOString(), data_end: new Date(candles.at(-1).timestamp).toISOString() };
  const parameters = { marketCategory: "USDT-FUTURES", assetName: "NVIDIA", assetKind: "stock-perpetual", initialEquity: 10_000, feeBpsPerSide: 10, slippageBpsPerSide: 5, fundingReceivedAt: capturedAt };
  assert.equal(backtestManifestMatchesRun(row, parameters, manifest), true);
  assert.equal(backtestManifestMatchesRun(row, { ...parameters, fundingReceivedAt: capturedAt + 1 }, manifest), false);
});

test("funded private and public replay metrics, baselines, variants and supplementary evidence reproduce", () => {
  const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", settlements);
  const manifest = createManifest(result);
  const common = { engineVersion: manifest.engine.version, symbol: "NVDAUSDT", interval: "4H", strategyKey: result.strategyKey, candles, capturedAt, fundingSettlements: settlements };
  assert.equal(reproduceBacktestMetrics({ ...common, trainMetrics: result.train, holdoutMetrics: result.test }), true);
  const editedHoldout = { ...result.test };
  delete editedHoldout.fundingCost;
  assert.equal(reproduceBacktestMetrics({ ...common, trainMetrics: result.train, holdoutMetrics: editedHoldout }), false);

  const variantResults = BACKTEST_VARIANT_KEYS.map(strategyKey => ({ strategyKey, result: runBacktest("NVDAUSDT", "4H", candles, capturedAt, strategyKey, settlements) }));
  const ledger = createBacktestVariantLedger(variantResults, result.strategyKey);
  assert.equal(reproduceBacktestVariantLedger({ ...common, selectedStrategyKey: result.strategyKey, ledger }), true);

  const baselines = runBacktestReferenceBaselines(candles, result.splitIndex, candles.length, settlements);
  assert.equal(reproduceBacktestReferenceBaselines({ ...common, baselines }), true);

  const walkForward = runWalkForward("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, settlements);
  const costSensitivity = runCostSensitivity("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, settlements);
  const momentumResult = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "channel_breakout_v1", settlements);
  const randomEntry = runRandomEntryPlacebo(candles, "4H", capturedAt, result.strategyKey, result.test.totalReturnPct, 100, settlements);
  const supplementary = { ...common, walkForward, costSensitivity, momentum: { strategyKey: "channel_breakout_v1", returnPct: momentumResult.test.totalReturnPct, maxDrawdownPct: momentumResult.test.maxDrawdownPct, trades: momentumResult.test.trades }, randomEntry };
  assert.deepEqual(reproduceBacktestSupplementaryEvidence(supplementary), { walkForward: true, costSensitivity: true, momentum: true, randomEntry: true });
  const editedWalkForward = structuredClone(walkForward);
  delete editedWalkForward.folds[0].metrics.fundingCost;
  assert.equal(reproduceBacktestSupplementaryEvidence({ ...supplementary, walkForward: editedWalkForward }).walkForward, false);
  assert.equal(reproduceBacktestMetrics({ ...common, engineVersion: "alpha-backtest-v1", trainMetrics: result.train, holdoutMetrics: result.test }), null);
});
