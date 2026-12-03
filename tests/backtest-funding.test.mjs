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
const warmupStart = candles[50].timestamp + FOUR_HOURS;
const end = candles.at(-1).timestamp + FOUR_HOURS;
const settlements = Array.from({ length: Math.floor((end - Math.ceil(warmupStart / (2 * FOUR_HOURS)) * (2 * FOUR_HOURS)) / (2 * FOUR_HOURS)) + 1 }, (_, index) => ({ timestamp: Math.ceil(warmupStart / (2 * FOUR_HOURS)) * (2 * FOUR_HOURS) + index * 2 * FOUR_HOURS, rate: 0.001 }));

function createManifest(result, fundingSettlements = settlements) {
  return createBacktestExperimentManifest({
    symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", assetName: "NVIDIA", assetKind: "stock-perpetual",
    strategyKey: result.strategyKey, candles, splitIndex: result.splitIndex, trainStart: result.trainStart,
    capturedAt, providerTimestamp: capturedAt, feeBpsPerSide: result.parameters.feeBpsPerSide,
    slippageBpsPerSide: result.parameters.slippageBpsPerSide, initialEquity: result.parameters.initialEquity,
    sourceRevision: "a".repeat(40), fundingSettlements, fundingIntervalHours: 8, fundingReceivedAt: capturedAt,
  });
}

test("funding archive validation requires every timestamp on the captured 4-hour or 8-hour settlement schedule", () => {
  assert.equal(validateBacktestFundingSettlements(settlements, candles, "4H", capturedAt, 8), true);
  assert.equal(validateBacktestFundingSettlements([], candles, "4H", capturedAt, 8), false);
  assert.equal(validateBacktestFundingSettlements(settlements, candles, "1D", capturedAt, 8), false);
  assert.equal(validateBacktestFundingSettlements(settlements, candles, "4H", capturedAt, undefined), false);
  assert.equal(validateBacktestFundingSettlements(settlements, candles, "4H", capturedAt, 4), false);
  assert.equal(validateBacktestFundingSettlements(settlements.map((item, index) => index ? item : { ...item, timestamp: item.timestamp + 1 }), candles, "4H", capturedAt, 8), false);
  assert.equal(validateBacktestFundingSettlements(settlements.filter((_, index) => index !== 5), candles, "4H", capturedAt, 8), false);
  assert.equal(validateBacktestFundingSettlements(settlements.map((item, index) => index ? item : { ...item, rate: Number.NaN }), candles, "4H", capturedAt, 8), false);
  const fourHourSettlements = Array.from({ length: end / FOUR_HOURS - Math.ceil(warmupStart / FOUR_HOURS) + 1 }, (_, index) => ({ timestamp: Math.ceil(warmupStart / FOUR_HOURS) * FOUR_HOURS + index * FOUR_HOURS, rate: 0.0001 }));
  assert.equal(validateBacktestFundingSettlements(fourHourSettlements, candles, "4H", capturedAt, 4), true);
  assert.equal(validateBacktestFundingSettlements(fourHourSettlements.filter((_, index) => index !== 10), candles, "4H", capturedAt, 4), false);
  assert.notEqual(fingerprintBacktestFunding(settlements), fingerprintBacktestFunding(settlements.map((item, index) => index ? item : { ...item, rate: 0 })));
});

test("funding-aware results deduct held-position settlements from strategy, buy-and-hold and exposure baselines", () => {
  const priceOnly = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1");
  const funded = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", settlements, 8);
  assert.ok(funded.test.fundingCost > 0);
  assert.ok(funded.test.totalReturnPct < priceOnly.test.totalReturnPct);
  assert.ok(funded.test.buyAndHoldReturnPct < priceOnly.test.buyAndHoldReturnPct);
  const priceOnlyBaselines = runBacktestReferenceBaselines(candles, priceOnly.splitIndex, candles.length);
  const fundedBaselines = runBacktestReferenceBaselines(candles, funded.splitIndex, candles.length, settlements, 8, capturedAt);
  assert.ok(fundedBaselines.fixedExposure.returnPct < priceOnlyBaselines.fixedExposure.returnPct);
  assert.equal(typeof funded.test.fundingCost, "number");

  const negativeRates = settlements.map(item => ({ ...item, rate: -item.rate }));
  const receiving = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", negativeRates, 8);
  assert.ok(receiving.test.fundingCost < 0);
  assert.ok(receiving.test.totalReturnPct > priceOnly.test.totalReturnPct);
});

test("funded manifest commits the settlement archive and rejects absent or changed rates", () => {
  const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", settlements, 8);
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
  const parameters = { marketCategory: "USDT-FUTURES", assetName: "NVIDIA", assetKind: "stock-perpetual", initialEquity: 10_000, feeBpsPerSide: 10, slippageBpsPerSide: 5, fundingIntervalHours: 8, fundingReceivedAt: capturedAt };
  assert.equal(backtestManifestMatchesRun(row, parameters, manifest), true);
  assert.equal(backtestManifestMatchesRun(row, { ...parameters, fundingReceivedAt: capturedAt + 1 }, manifest), false);
  assert.equal(backtestManifestMatchesRun(row, { ...parameters, fundingIntervalHours: 4 }, manifest), false);
});

test("funded private and public replay metrics, baselines, variants and supplementary evidence reproduce", () => {
  const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", settlements, 8);
  const manifest = createManifest(result);
  const common = { engineVersion: manifest.engine.version, symbol: "NVDAUSDT", interval: "4H", strategyKey: result.strategyKey, candles, capturedAt, fundingSettlements: settlements, fundingIntervalHours: 8 };
  assert.equal(reproduceBacktestMetrics({ ...common, trainMetrics: result.train, holdoutMetrics: result.test }), true);
  const editedHoldout = { ...result.test };
  delete editedHoldout.fundingCost;
  assert.equal(reproduceBacktestMetrics({ ...common, trainMetrics: result.train, holdoutMetrics: editedHoldout }), false);

  const variantResults = BACKTEST_VARIANT_KEYS.map(strategyKey => ({ strategyKey, result: runBacktest("NVDAUSDT", "4H", candles, capturedAt, strategyKey, settlements, 8) }));
  const ledger = createBacktestVariantLedger(variantResults, result.strategyKey);
  assert.equal(reproduceBacktestVariantLedger({ ...common, selectedStrategyKey: result.strategyKey, ledger }), true);

  const baselines = runBacktestReferenceBaselines(candles, result.splitIndex, candles.length, settlements, 8, capturedAt);
  assert.throws(() => runBacktestReferenceBaselines(candles, result.splitIndex, candles.length, settlements, 4, capturedAt), /captured contract settlement schedule/);
  assert.equal(reproduceBacktestReferenceBaselines({ ...common, baselines }), true);

  const walkForward = runWalkForward("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, settlements, 8);
  assert.throws(() => runWalkForward("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, settlements, 4), /captured contract settlement schedule/);
  const costSensitivity = runCostSensitivity("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, settlements, 8);
  assert.throws(() => runCostSensitivity("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, settlements, 4), /captured contract settlement schedule/);
  const momentumResult = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "channel_breakout_v1", settlements, 8);
  const randomEntry = runRandomEntryPlacebo(candles, "4H", capturedAt, result.strategyKey, result.test.totalReturnPct, 100, settlements, 8);
  assert.throws(() => runRandomEntryPlacebo(candles, "4H", capturedAt, result.strategyKey, result.test.totalReturnPct, 100, settlements, 4), /captured contract settlement schedule/);
  const supplementary = { ...common, walkForward, costSensitivity, momentum: { strategyKey: "channel_breakout_v1", returnPct: momentumResult.test.totalReturnPct, maxDrawdownPct: momentumResult.test.maxDrawdownPct, trades: momentumResult.test.trades }, randomEntry };
  assert.deepEqual(reproduceBacktestSupplementaryEvidence(supplementary), { walkForward: true, costSensitivity: true, momentum: true, randomEntry: true });
  const editedWalkForward = structuredClone(walkForward);
  delete editedWalkForward.folds[0].metrics.fundingCost;
  assert.equal(reproduceBacktestSupplementaryEvidence({ ...supplementary, walkForward: editedWalkForward }).walkForward, false);
  assert.equal(reproduceBacktestMetrics({ ...common, engineVersion: "alpha-backtest-v1", trainMetrics: result.train, holdoutMetrics: result.test }), null);
});

test("buy-and-hold rejects intermediate insolvency even if later funding credits restore equity", () => {
  const flatCandles = candles.map(candle => ({ ...candle, open: 100, high: 100, low: 100, close: 100 }));
  const priceOnly = runBacktest("NVDAUSDT", "4H", flatCandles, capturedAt);
  const holdoutStart = priceOnly.splitIndex;
  const distressSettlements = flatCandles.flatMap((candle, index) => {
    if (index < 50) return [];
    const holdoutOffset = index - holdoutStart;
    const rate = holdoutOffset > 0 && holdoutOffset <= 60 ? 0.02 : holdoutOffset > 60 && holdoutOffset <= 120 ? -0.02 : 0;
    return [{ timestamp: candle.timestamp + FOUR_HOURS, rate }];
  });
  assert.throws(() => runBacktest("NVDAUSDT", "4H", flatCandles, capturedAt, "sma_trend_v1", distressSettlements, 4), /buy-and-hold comparison below zero before the final close/);
});

test("v3 funded runs fingerprint official historical mark closes and contract specifications", () => {
  const markedSettlements = settlements.map(item => ({ ...item, markPrice: 125, markCandleTimestamp: item.timestamp - FOUR_HOURS }));
  const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", markedSettlements, 8);
  const contractSpecification = {
    specification: {
      symbol: "NVDAUSDT", baseCoin: "NVDA", quoteCoin: "USDT", makerFeeRate: "0.0002", takerFeeRate: "0.0006",
      minTradeNum: "0.01", minTradeUSDT: "5", priceEndStep: "1", pricePlace: "2", volumePlace: "2", sizeMultiplier: "0.01",
      maxOrderQty: "71000", maxMarketOrderQty: "17000", minLever: "1", maxLever: "100", openCostUpRatio: "0.01", posLimit: "0.2",
      supportMarginCoins: ["USDT"], symbolType: "perpetual", symbolStatus: "normal", fundInterval: "8", isRwa: "YES",
    },
    providerTimestamp: capturedAt,
    receivedAt: capturedAt,
  };
  const manifest = createBacktestExperimentManifest({
    symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", assetName: "NVIDIA", assetKind: "stock-perpetual",
    strategyKey: result.strategyKey, candles, splitIndex: result.splitIndex, trainStart: result.trainStart, capturedAt,
    providerTimestamp: capturedAt, feeBpsPerSide: result.parameters.feeBpsPerSide, slippageBpsPerSide: result.parameters.slippageBpsPerSide,
    initialEquity: result.parameters.initialEquity, sourceRevision: "a".repeat(40), fundingSettlements: markedSettlements,
    fundingIntervalHours: 8, fundingReceivedAt: capturedAt, fundingMarkProviderTimestamp: capturedAt, fundingMarkReceivedAt: capturedAt,
    contractSpecification,
  });

  assert.equal(manifest.schemaVersion, 3);
  assert.equal(manifest.engine.version, "alpha-backtest-v3");
  assert.equal(manifest.dataset.markPrices.rowCount, markedSettlements.length);
  assert.equal(manifest.dataset.contractSpecification.specification.sizeMultiplier, "0.01");
  assert.equal(verifyBacktestExperimentManifest(manifest, candles, markedSettlements), true);
  assert.equal(verifyBacktestExperimentManifest(manifest, candles, markedSettlements.map((item, index) => index ? item : { ...item, markPrice: item.markPrice + 0.01 })), false);
  assert.equal(verifyBacktestExperimentManifest(manifest, candles, markedSettlements.map(item => ({ ...item, rate: 0 }))), false, "v3 integrity covers settlement rates as well as mark prices");
  const changedSpec = structuredClone(manifest);
  changedSpec.dataset.contractSpecification.specification.sizeMultiplier = "0.1";
  assert.equal(verifyBacktestExperimentManifest(changedSpec, candles, markedSettlements), false);
  assert.equal(reproduceBacktestMetrics({
    engineVersion: manifest.engine.version, symbol: "NVDAUSDT", interval: "4H", strategyKey: result.strategyKey, candles, capturedAt,
    trainMetrics: result.train, holdoutMetrics: result.test, fundingSettlements: markedSettlements, fundingIntervalHours: 8,
  }), true);
  const markedVariants = createBacktestVariantLedger(BACKTEST_VARIANT_KEYS.map(strategyKey => ({
    strategyKey,
    result: runBacktest("NVDAUSDT", "4H", candles, capturedAt, strategyKey, markedSettlements, 8),
  })), result.strategyKey);
  const markedBaselines = runBacktestReferenceBaselines(candles, result.splitIndex, candles.length, markedSettlements, 8, capturedAt);
  const markedWalkForward = runWalkForward("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, markedSettlements, 8);
  const markedCostSensitivity = runCostSensitivity("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, markedSettlements, 8);
  const markedMomentum = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "channel_breakout_v1", markedSettlements, 8);
  const markedRandomEntry = runRandomEntryPlacebo(candles, "4H", capturedAt, result.strategyKey, result.test.totalReturnPct, 100, markedSettlements, 8);
  const replayCommon = { engineVersion: manifest.engine.version, symbol: "NVDAUSDT", interval: "4H", strategyKey: result.strategyKey, candles, capturedAt, fundingSettlements: markedSettlements, fundingIntervalHours: 8 };
  assert.equal(reproduceBacktestVariantLedger({ ...replayCommon, selectedStrategyKey: result.strategyKey, ledger: markedVariants }), true);
  assert.equal(reproduceBacktestReferenceBaselines({ ...replayCommon, baselines: markedBaselines }), true);
  assert.deepEqual(reproduceBacktestSupplementaryEvidence({
    ...replayCommon, walkForward: markedWalkForward, costSensitivity: markedCostSensitivity,
    momentum: { strategyKey: "channel_breakout_v1", returnPct: markedMomentum.test.totalReturnPct, maxDrawdownPct: markedMomentum.test.maxDrawdownPct, trades: markedMomentum.test.trades },
    randomEntry: markedRandomEntry,
  }), { walkForward: true, costSensitivity: true, momentum: true, randomEntry: true });
  const proxy = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", settlements, 8);
  assert.notEqual(result.test.fundingCost, proxy.test.fundingCost, "historical mark closes, not the old candle-close proxy, determine v3 funding amounts");
  assert.equal(reproduceBacktestMetrics({
    engineVersion: manifest.engine.version, symbol: "NVDAUSDT", interval: "4H", strategyKey: result.strategyKey, candles, capturedAt,
    trainMetrics: proxy.train, holdoutMetrics: proxy.test, fundingSettlements: markedSettlements, fundingIntervalHours: 8,
  }), false, "v2 proxy metrics cannot be certified against the v3 mark archive");
});
