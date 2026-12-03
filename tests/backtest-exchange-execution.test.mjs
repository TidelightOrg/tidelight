import test from "node:test";
import assert from "node:assert/strict";
import { BACKTEST_VARIANT_KEYS, createBacktestVariantLedger, runBacktest, runBacktestReferenceBaselines, runCostSensitivity, runRandomEntryPlacebo, runWalkForward } from "../lib/backtest.ts";
import { createBacktestExperimentManifest, verifyBacktestExperimentManifest } from "../lib/backtest-manifest.ts";
import { BACKTEST_EXCHANGE_ENGINE_VERSION } from "../lib/backtest-manifest.ts";
import { reproduceBacktestMetrics, reproduceBacktestReferenceBaselines, reproduceBacktestSupplementaryEvidence, reproduceBacktestVariantLedger } from "../lib/backtest-replay-verification.ts";

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const start = Date.UTC(2026, 0, 1);
const candles = Array.from({ length: 540 }, (_, index) => {
  const close = 100 + index * 0.04 + 4 * Math.sin(index / 13) + Math.sin(index / 3);
  const prior = index ? 100 + (index - 1) * 0.04 + 4 * Math.sin((index - 1) / 13) + Math.sin((index - 1) / 3) : close;
  return { timestamp: start + index * FOUR_HOURS, open: prior, high: Math.max(prior, close) + 0.2, low: Math.min(prior, close) - 0.2, close, volume: 10_000 + index, turnover: close * (10_000 + index) };
});
const capturedAt = candles.at(-1).timestamp + FOUR_HOURS;
const firstSettlement = Math.ceil((candles[50].timestamp + FOUR_HOURS) / (2 * FOUR_HOURS)) * (2 * FOUR_HOURS);
const fundingSettlements = Array.from({ length: Math.floor((candles.at(-1).timestamp + FOUR_HOURS - firstSettlement) / (2 * FOUR_HOURS)) + 1 }, (_, index) => {
  const timestamp = firstSettlement + index * 2 * FOUR_HOURS;
  const mark = candles.find(candle => candle.timestamp === timestamp - FOUR_HOURS);
  return { timestamp, rate: 0.0001, markPrice: mark.close, markCandleTimestamp: mark.timestamp };
});
const markCandles = candles.slice(50).map(({ timestamp, open, high, low, close }) => ({ timestamp, open, high, low, close }));
const contractSpecification = {
  symbol: "NVDAUSDT", baseCoin: "NVDA", quoteCoin: "USDT", makerFeeRate: "0.0002", takerFeeRate: "0.0006",
  minTradeNum: "0.01", minTradeUSDT: "5", priceEndStep: "1", pricePlace: "2", volumePlace: "2", sizeMultiplier: "0.01",
  maxOrderQty: "71000", maxMarketOrderQty: "17000", minLever: "1", maxLever: "100", openCostUpRatio: "0.01", posLimit: "0.2",
  supportMarginCoins: ["USDT"], symbolType: "perpetual", symbolStatus: "normal", fundInterval: "8", isRwa: "YES",
};
const positionTiers = [
  { symbol: "NVDAUSDT", level: "1", startUnit: "0", endUnit: "20000", leverage: "100", keepMarginRate: "0.005" },
  { symbol: "NVDAUSDT", level: "2", startUnit: "20000", endUnit: "100000", leverage: "50", keepMarginRate: "0.01" },
];
const exchangeExecution = { contractSpecification, positionTiers, markCandles, leverage: 1 };

function manifestFor(result, settlements = fundingSettlements, riskMarks = markCandles, tiers = positionTiers) {
  return createBacktestExperimentManifest({
    symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", assetName: "NVIDIA", assetKind: "stock-perpetual",
    strategyKey: result.strategyKey, candles, splitIndex: result.splitIndex, trainStart: result.trainStart, capturedAt,
    providerTimestamp: capturedAt, feeBpsPerSide: result.parameters.feeBpsPerSide, slippageBpsPerSide: result.parameters.slippageBpsPerSide,
    initialEquity: result.parameters.initialEquity, sourceRevision: "a".repeat(40), fundingSettlements: settlements, fundingIntervalHours: 8,
    fundingReceivedAt: capturedAt, fundingMarkProviderTimestamp: capturedAt, fundingMarkReceivedAt: capturedAt,
    contractSpecification: { specification: contractSpecification, providerTimestamp: capturedAt, receivedAt: capturedAt },
    riskMarkCandles: riskMarks, riskMarkProviderTimestamp: capturedAt, riskMarkReceivedAt: capturedAt,
    positionTierCapture: { tiers, providerTimestamp: capturedAt, receivedAt: capturedAt },
  });
}

test("v4 applies captured taker fees, quantity steps, adverse tick rounding and mark-based maintenance tiers", () => {
  const legacy = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", fundingSettlements, 8);
  const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", fundingSettlements, 8, exchangeExecution);
  assert.equal(result.parameters.feeBpsPerSide, 6);
  assert.ok(result.test.exchangeFees > 0);
  assert.ok(result.test.modelledSlippageCost > 0);
  assert.equal(result.test.liquidationCount, 0);
  assert.ok(result.test.totalReturnPct !== legacy.test.totalReturnPct);
  for (const trade of result.test.tradeLog) {
    assert.equal(Math.abs(trade.quantity * 100 - Math.round(trade.quantity * 100)) < 1e-8, true);
    assert.equal(Math.abs(trade.entryPrice * 100 - Math.round(trade.entryPrice * 100)) < 1e-8, true);
    assert.equal(Math.abs(trade.exitPrice * 100 - Math.round(trade.exitPrice * 100)) < 1e-8, true);
    assert.ok(trade.entryFee > 0 && trade.exitFee > 0);
  }
});

test("v4 manifests bind the full mark OHLC and tier evidence and reproduce every saved comparison", () => {
  const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", fundingSettlements, 8, exchangeExecution);
  const manifest = manifestFor(result);
  assert.equal(manifest.engine.version, BACKTEST_EXCHANGE_ENGINE_VERSION);
  assert.equal(manifest.schemaVersion, 4);
  assert.equal(manifest.execution.feeModel, "captured_taker_fee_rate");
  assert.equal(manifest.dataset.riskMarkCandles.rowCount, candles.length - 50);
  assert.equal(manifest.dataset.positionTiers.rowCount, positionTiers.length);
  assert.equal(verifyBacktestExperimentManifest(manifest, candles, fundingSettlements, markCandles), true);
  assert.equal(verifyBacktestExperimentManifest(manifest, candles, fundingSettlements), false);
  assert.equal(verifyBacktestExperimentManifest(manifest, candles, fundingSettlements, markCandles.map((mark, index) => index ? mark : { ...mark, low: mark.low - 1 })), false);
  const changedTiers = structuredClone(manifest);
  changedTiers.dataset.positionTiers.tiers[0].keepMarginRate = "0.02";
  assert.equal(verifyBacktestExperimentManifest(changedTiers, candles, fundingSettlements, markCandles), false);

  const common = { engineVersion: manifest.engine.version, symbol: "NVDAUSDT", interval: "4H", strategyKey: result.strategyKey, candles, capturedAt, fundingSettlements, fundingIntervalHours: 8, exchangeExecution };
  assert.equal(reproduceBacktestMetrics({ ...common, trainMetrics: result.train, holdoutMetrics: result.test }), true);
  const variants = createBacktestVariantLedger(BACKTEST_VARIANT_KEYS.map(strategyKey => ({ strategyKey, result: runBacktest("NVDAUSDT", "4H", candles, capturedAt, strategyKey, fundingSettlements, 8, exchangeExecution) })), result.strategyKey);
  assert.equal(reproduceBacktestVariantLedger({ ...common, selectedStrategyKey: result.strategyKey, ledger: variants }), true);
  const baselines = runBacktestReferenceBaselines(candles, result.splitIndex, candles.length, fundingSettlements, 8, capturedAt, exchangeExecution);
  assert.equal(reproduceBacktestReferenceBaselines({ ...common, baselines }), true);
  const walkForward = runWalkForward("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, fundingSettlements, 8, exchangeExecution);
  const costSensitivity = runCostSensitivity("NVDAUSDT", "4H", candles, capturedAt, result.strategyKey, fundingSettlements, 8, exchangeExecution);
  const momentum = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "channel_breakout_v1", fundingSettlements, 8, exchangeExecution);
  const randomEntry = runRandomEntryPlacebo(candles, "4H", capturedAt, result.strategyKey, result.test.totalReturnPct, 100, fundingSettlements, 8, exchangeExecution);
  assert.deepEqual(reproduceBacktestSupplementaryEvidence({
    ...common, walkForward, costSensitivity,
    momentum: { strategyKey: "channel_breakout_v1", returnPct: momentum.test.totalReturnPct, maxDrawdownPct: momentum.test.maxDrawdownPct, trades: momentum.test.trades },
    randomEntry,
  }), { walkForward: true, costSensitivity: true, momentum: true, randomEntry: true });
});

test("v4 stops a position when captured funding drives isolated equity through maintenance margin", () => {
  const ruinousSettlements = fundingSettlements.map(item => ({ ...item, rate: 1 }));
  const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", ruinousSettlements, 8, exchangeExecution);
  assert.ok(result.train.liquidationCount + result.test.liquidationCount > 0);
  assert.ok([...result.train.tradeLog, ...result.test.tradeLog].some(trade => trade.exitReason === "liquidation"));
});
