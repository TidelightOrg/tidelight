import test from "node:test";
import assert from "node:assert/strict";
import { BACKTEST_PARAMETERS, BACKTEST_VARIANT_KEYS, createBacktestVariantLedger, resolveBacktestSplitIndex, runBacktest, runBacktestReferenceBaselines, runCostSensitivity, runRandomEntryPlacebo, runWalkForward } from "../lib/backtest.ts";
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
  assert.ok(result.train.endingEquity >= 0 && result.test.endingEquity >= 0);
});

test("v4 liquidates at the mark low after funding raises the threshold above entry", () => {
  const risingCandles = candles.map((candle, index) => {
    const open = 100 + index * 0.15;
    const close = open + 0.15;
    return { ...candle, open, high: close + 0.05, low: open - 0.05, close };
  });
  const splitIndex = resolveBacktestSplitIndex(risingCandles);
  const recoveryCandles = risingCandles.map((candle, index) => {
    if (index === splitIndex + 1) return { ...candle, open: risingCandles[index - 1].close, high: 500, low: risingCandles[index - 1].close - 0.05, close: 500 };
    if (index === splitIndex + 2) return { ...candle, open: 500, high: 1000, low: 180, close: 1000 };
    if (index > splitIndex + 2) {
      const open = 1000 + (index - splitIndex - 3) * 0.15;
      const close = open + 0.15;
      return { ...candle, open, high: close + 0.05, low: open - 0.05, close };
    }
    return candle;
  });
  const recoveryMarks = recoveryCandles.slice(50).map(({ timestamp, open, high, low, close }) => ({ timestamp, open, high, low, close }));
  const fundingWithRecovery = fundingSettlements.map(item => {
    const mark = recoveryMarks.find(candle => candle.timestamp === item.timestamp - FOUR_HOURS);
    const recoverySettlement = recoveryCandles[splitIndex + 1].timestamp + FOUR_HOURS;
    return { ...item, rate: item.timestamp === recoverySettlement ? 200 / mark.close : 0, markPrice: mark.close, markCandleTimestamp: mark.timestamp };
  });
  const result = runBacktest("NVDAUSDT", "4H", recoveryCandles, capturedAt, "sma_trend_v1", fundingWithRecovery, 8, { ...exchangeExecution, markCandles: recoveryMarks });

  assert.ok(result.test.liquidationCount > 0);
  assert.ok(result.test.tradeLog.some(trade => trade.exitReason === "liquidation" && trade.exitPrice <= 180));
});

test("v4 annualized return ratios match the finalized equity curve including the last candle", () => {
  const risingCandles = candles.map((candle, index) => {
    const open = 100 + index * 0.15;
    const close = open + 0.15;
    return { ...candle, open, high: close + 0.05, low: open - 0.05, close };
  });
  const risingMarks = risingCandles.slice(50).map(({ timestamp, open, high, low, close }) => ({ timestamp, open, high, low, close }));
  const risingSettlements = fundingSettlements.map(item => {
    const mark = risingMarks.find(candle => candle.timestamp === item.timestamp - FOUR_HOURS);
    return { ...item, rate: 0, markPrice: mark.close, markCandleTimestamp: mark.timestamp };
  });
  const result = runBacktest("NVDAUSDT", "4H", risingCandles, capturedAt, "sma_trend_v1", risingSettlements, 8, { ...exchangeExecution, markCandles: risingMarks }).test;
  const returns = [BACKTEST_PARAMETERS.initialEquity, ...result.equityCurve.map(point => point.equity)].slice(1).map((equity, index) => equity / (index ? result.equityCurve[index - 1].equity : BACKTEST_PARAMETERS.initialEquity) - 1);
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length;
  const downside = returns.filter(value => value < 0);
  const downsideDeviation = Math.sqrt(downside.reduce((sum, value) => sum + value ** 2, 0) / returns.length);

  assert.ok(Math.abs(returns.at(-1)) > 1e-8, "the final candle must contribute a nonzero return after exit costs");
  assert.ok(Math.abs(result.sharpeRatio - mean / Math.sqrt(variance) * Math.sqrt(2190)) < 1e-9);
  if (downsideDeviation > 0) assert.ok(Math.abs(result.sortinoRatio - mean / downsideDeviation * Math.sqrt(2190)) < 1e-9);
  else assert.equal(result.sortinoRatio, null);
});

test("v4 fixed-exposure reference stays in cash after its single entry is liquidated", () => {
  const risingCandles = candles.map((candle, index) => {
    const open = 100 + index * 0.15;
    const close = open + 0.15;
    return { ...candle, open, high: close + 0.05, low: open - 0.05, close };
  });
  const risingMarks = risingCandles.slice(50).map(({ timestamp, open, high, low, close }) => ({ timestamp, open, high, low, close }));
  const ruinousSettlements = fundingSettlements.map(item => {
    const mark = risingMarks.find(candle => candle.timestamp === item.timestamp - FOUR_HOURS);
    return { ...item, rate: 0.1, markPrice: mark.close, markCandleTimestamp: mark.timestamp };
  });
  const baselines = runBacktestReferenceBaselines(risingCandles, 350, risingCandles.length, ruinousSettlements, 8, capturedAt, { ...exchangeExecution, markCandles: risingMarks });

  assert.ok(baselines.fixedExposure.endingEquity > 4_000, `remaining cash should survive liquidation: ${baselines.fixedExposure.endingEquity}`);
  assert.ok(baselines.fixedExposure.grossTurnoverPct <= 110, `the reference should have at most one open and close: ${baselines.fixedExposure.grossTurnoverPct}`);
  const collateralLimited = runBacktestReferenceBaselines(risingCandles, 350, risingCandles.length, ruinousSettlements.map(item => ({ ...item, rate: 1 })), 8, capturedAt, { ...exchangeExecution, markCandles: risingMarks });
  assert.ok(collateralLimited.fixedExposure.endingEquity >= 5_000, `liquidation must leave the untouched cash reserve intact: ${collateralLimited.fixedExposure.endingEquity}`);

  const earlyLiquidationTiers = [{ symbol: "NVDAUSDT", level: "1", startUnit: "0", endUnit: "100000", leverage: "100", keepMarginRate: "0.5" }];
  const allInResult = runBacktest("NVDAUSDT", "4H", risingCandles, capturedAt, "sma_trend_v1", ruinousSettlements, 8, { ...exchangeExecution, markCandles: risingMarks, positionTiers: earlyLiquidationTiers });
  assert.ok(allInResult.test.buyAndHoldReturnPct > -95, `buy-and-hold should keep the one-entry liquidation proceeds in cash: ${allInResult.test.buyAndHoldReturnPct}`);
});
