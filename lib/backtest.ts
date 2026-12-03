import type { BitgetHistoricalMarkCandle, BitgetStockPerpContractSpecification, BitgetStockPerpPositionTier, CandleInterval, MarketCandle } from "@/lib/bitget-market";
import { BACKTEST_FUNDING_INTERVAL, BacktestFundingUnavailableError, validateBacktestFundingSettlements, type BacktestFundingIntervalHours, type BacktestFundingSettlement } from "./backtest-funding.ts";

export const BACKTEST_STRATEGY = "sma_trend_v1" as const;
export type StrategyKey = "sma_trend_v1" | "rsi_reversion_v1" | "channel_breakout_v1" | "weekend_drift_v1" | "trend_pullback_v1" | "semi_breakout_v1";
export const ALPHA_STRATEGIES: Record<StrategyKey, { label: string; description: string }> = {
  sma_trend_v1: { label: "Trend · SMA 20/50", description: "20-period trend above the 50-period trend." },
  rsi_reversion_v1: { label: "Mean reversion · RSI 14", description: "Enter oversold and exit after rebound." },
  channel_breakout_v1: { label: "Momentum · 20/10 channel", description: "Enter above prior high and exit below prior low." },
  weekend_drift_v1: { label: "After-hours · weekend drift", description: "Test positive weekend continuation on 24/7 tokens." },
  trend_pullback_v1: { label: "Trend pullback · EMA / RSI", description: "Test a cooled pullback inside a rising trend, confirmed by a completed bullish candle." },
  semi_breakout_v1: { label: "Semiconductor · volume breakout", description: "Test a long-only channel break with trend, participation, candle-quality, and momentum filters." },
};

export const BACKTEST_PARAMETERS = {
  fastWindow: 20,
  slowWindow: 50,
  trainFraction: 0.66,
  feeBpsPerSide: 10,
  slippageBpsPerSide: 5,
  initialEquity: 10_000,
} as const;

export type BacktestMetrics = {
  totalReturnPct: number;
  buyAndHoldReturnPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number | null;
  sortinoRatio: number | null;
  trades: number;
  winRatePct: number | null;
  exposurePct: number;
  grossTurnoverPct: number;
  fundingCost: number;
  exchangeFees?: number;
  modelledSlippageCost?: number;
  liquidationCount?: number;
  rejectedEntryCount?: number;
  endingEquity: number;
  candles: number;
  tradeLog: Array<{ entryTime: number; exitTime: number; entryPrice: number; exitPrice: number; returnPct: number; quantity?: number; entryFee?: number; exitFee?: number; exitReason?: "signal" | "end_of_window" | "liquidation" }>;
  equityCurve: Array<{ timestamp: number; equity: number }>;
};

export type BacktestExchangeExecution = {
  contractSpecification: BitgetStockPerpContractSpecification;
  positionTiers: BitgetStockPerpPositionTier[];
  markCandles: BitgetHistoricalMarkCandle[];
  leverage: 1;
  allocationPct?: 50 | 100;
};

export type BacktestResult = {
  symbol: string;
  interval: CandleInterval;
  strategyKey: StrategyKey;
  parameters: Omit<typeof BACKTEST_PARAMETERS, "feeBpsPerSide"> & { feeBpsPerSide: number; strategyLabel: string };
  train: BacktestMetrics;
  test: BacktestMetrics;
  dataStart: number;
  dataEnd: number;
  candleCount: number;
  splitIndex: number;
  trainStart: number;
  validation: BacktestValidation;
};

export type BacktestValidation = {
  trainingDays: number;
  holdoutDays: number;
  holdoutExcessReturnPct: number;
  verdict: "outperformed_benchmark" | "matched_benchmark" | "underperformed_benchmark" | "insufficient_trades";
};

export type WalkForwardFold = { index: number; trainStart: number; testStart: number; testEnd: number; metrics: BacktestMetrics };
export type WalkForwardResult = { folds: WalkForwardFold[]; meanReturnPct: number; positiveFolds: number; totalFolds: number; evaluationStart: number; evaluationEnd: number };
export type RandomEntryPlacebo = { version: 4; initialState: "training_long_occupancy" | "training_cash_occupancy" | "randomized_from_stationary_occupancy"; simulations: number; seed: number; trainingEntryRatePerBar: number; trainingExitRatePerBar: number; medianReturnPct: number; p05ReturnPct: number; p95ReturnPct: number; beatsStrategyPct: number };
export type BacktestReferenceBaseline = { version: 1; allocationPct: 0 | 50; returnPct: number; maxDrawdownPct: number; endingEquity: number; grossTurnoverPct: number };
export type BacktestReferenceBaselines = { cash: BacktestReferenceBaseline & { allocationPct: 0 }; fixedExposure: BacktestReferenceBaseline & { allocationPct: 50 } };
export type BacktestVariantMetrics = { totalReturnPct: number; maxDrawdownPct: number; sharpeRatio: number | null; trades: number; winRatePct: number | null };
export const BACKTEST_VARIANT_CATALOG = "alpha-strategies-v1" as const;
export const BACKTEST_VARIANT_KEYS: readonly StrategyKey[] = ["sma_trend_v1", "rsi_reversion_v1", "channel_breakout_v1", "weekend_drift_v1", "trend_pullback_v1", "semi_breakout_v1"];
export type BacktestVariantLedger = {
  version: 1;
  catalog: typeof BACKTEST_VARIANT_CATALOG;
  selectedStrategyKey: StrategyKey;
  variants: Array<{ strategyKey: StrategyKey; label: string; selected: boolean; training: BacktestVariantMetrics; holdout: BacktestVariantMetrics }>;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function variantMetrics(metrics: BacktestMetrics): BacktestVariantMetrics {
  return { totalReturnPct: metrics.totalReturnPct, maxDrawdownPct: metrics.maxDrawdownPct, sharpeRatio: metrics.sharpeRatio, trades: metrics.trades, winRatePct: metrics.winRatePct };
}

export function createBacktestVariantLedger(results: Array<{ strategyKey: StrategyKey; result: BacktestResult }>, selectedStrategyKey: StrategyKey): BacktestVariantLedger {
  const byKey = new Map(results.map(item => [item.strategyKey, item.result]));
  if (results.length !== BACKTEST_VARIANT_KEYS.length || byKey.size !== BACKTEST_VARIANT_KEYS.length || BACKTEST_VARIANT_KEYS.some(key => !byKey.has(key)) || !BACKTEST_VARIANT_KEYS.includes(selectedStrategyKey)) {
    throw new Error("A complete fixed-rule comparison is required for this backtest run.");
  }
  return {
    version: 1,
    catalog: BACKTEST_VARIANT_CATALOG,
    selectedStrategyKey,
    variants: BACKTEST_VARIANT_KEYS.map(strategyKey => {
      const result = byKey.get(strategyKey)!;
      return { strategyKey, label: ALPHA_STRATEGIES[strategyKey].label, selected: strategyKey === selectedStrategyKey, training: variantMetrics(result.train), holdout: variantMetrics(result.test) };
    }),
  };
}

function parseVariantMetrics(value: unknown): BacktestVariantMetrics | null {
  const metrics = record(value);
  if (!metrics || Object.keys(metrics).length !== 5 || !["totalReturnPct", "maxDrawdownPct", "sharpeRatio", "trades", "winRatePct"].every(key => Object.hasOwn(metrics, key))) return null;
  if (typeof metrics.totalReturnPct !== "number" || !Number.isFinite(metrics.totalReturnPct)
    || typeof metrics.maxDrawdownPct !== "number" || !Number.isFinite(metrics.maxDrawdownPct) || metrics.maxDrawdownPct < 0
    || (metrics.sharpeRatio !== null && (typeof metrics.sharpeRatio !== "number" || !Number.isFinite(metrics.sharpeRatio)))
    || !Number.isSafeInteger(metrics.trades) || (metrics.trades as number) < 0 || (metrics.trades as number) > 1000
    || (metrics.winRatePct !== null && (typeof metrics.winRatePct !== "number" || !Number.isFinite(metrics.winRatePct) || metrics.winRatePct < 0 || metrics.winRatePct > 100))) return null;
  return { totalReturnPct: metrics.totalReturnPct, maxDrawdownPct: metrics.maxDrawdownPct, sharpeRatio: metrics.sharpeRatio as number | null, trades: metrics.trades as number, winRatePct: metrics.winRatePct as number | null };
}

export function parseBacktestVariantLedger(value: unknown): BacktestVariantLedger | null {
  const ledger = record(value);
  if (!ledger || Object.keys(ledger).length !== 4 || ledger.version !== 1 || ledger.catalog !== BACKTEST_VARIANT_CATALOG
    || typeof ledger.selectedStrategyKey !== "string" || !BACKTEST_VARIANT_KEYS.includes(ledger.selectedStrategyKey as StrategyKey)
    || !Array.isArray(ledger.variants) || ledger.variants.length !== BACKTEST_VARIANT_KEYS.length) return null;
  const variants: BacktestVariantLedger["variants"] = [];
  for (const [index, value] of ledger.variants.entries()) {
    const item = record(value);
    const expectedKey = BACKTEST_VARIANT_KEYS[index];
    const training = item ? parseVariantMetrics(item.training) : null;
    const holdout = item ? parseVariantMetrics(item.holdout) : null;
    if (!item || Object.keys(item).length !== 5 || item.strategyKey !== expectedKey || typeof item.label !== "string" || !item.label.trim() || item.label.length > 120
      || item.selected !== (item.strategyKey === ledger.selectedStrategyKey) || !training || !holdout) return null;
    variants.push({ strategyKey: expectedKey, label: item.label, selected: item.selected as boolean, training, holdout });
  }
  return { version: 1, catalog: BACKTEST_VARIANT_CATALOG, selectedStrategyKey: ledger.selectedStrategyKey as StrategyKey, variants };
}

export function parseBacktestReferenceBaselines(value: unknown): BacktestReferenceBaselines | null {
  const root = record(value);
  if (!root) return null;
  const parse = (input: unknown, allocationPct: 0 | 50): BacktestReferenceBaseline | null => {
    const item = record(input);
    if (!item || item.version !== 1 || item.allocationPct !== allocationPct) return null;
    const numbers = [item.returnPct, item.maxDrawdownPct, item.endingEquity, item.grossTurnoverPct];
    if (numbers.some(number => typeof number !== "number" || !Number.isFinite(number))
      || (item.maxDrawdownPct as number) < 0
      || (item.endingEquity as number) < 0
      || (item.grossTurnoverPct as number) < 0) return null;
    return { version: 1, allocationPct, returnPct: item.returnPct as number, maxDrawdownPct: item.maxDrawdownPct as number, endingEquity: item.endingEquity as number, grossTurnoverPct: item.grossTurnoverPct as number };
  };
  const cash = parse(root.cash, 0);
  const fixedExposure = parse(root.fixedExposure, 50);
  return cash && fixedExposure ? { cash: cash as BacktestReferenceBaselines["cash"], fixedExposure: fixedExposure as BacktestReferenceBaselines["fixedExposure"] } : null;
}

export function runBacktestReferenceBaselines(input: MarketCandle[], startIndex: number, endIndex = input.length, fundingSettlements?: BacktestFundingSettlement[], fundingIntervalHours?: BacktestFundingIntervalHours, capturedAt = (input.at(-1)?.timestamp ?? 0) + 4 * 60 * 60 * 1000, exchangeExecution?: BacktestExchangeExecution): BacktestReferenceBaselines {
  assertBacktestFundingArchive(input, BACKTEST_FUNDING_INTERVAL, capturedAt, fundingSettlements, fundingIntervalHours);
  if (!Number.isSafeInteger(startIndex) || !Number.isSafeInteger(endIndex) || startIndex < 0 || endIndex > input.length || endIndex <= startIndex) {
    throw new RangeError("A non-empty completed holdout window is required for reference baselines.");
  }
  if (input.slice(startIndex, endIndex).some(candle => !Number.isFinite(candle.close) || candle.close <= 0)) {
    throw new RangeError("Reference baselines require finite, positive holdout close prices.");
  }
  if (exchangeExecution) {
    const holdSignals = Array<boolean>(input.length).fill(false);
    holdSignals[Math.max(0, startIndex - 1)] = true;
    for (let index = startIndex; index < endIndex; index += 1) holdSignals[index] = true;
    const fixed = measureExchangeAware(input, startIndex, endIndex, "4H", exchangeFeeBps(exchangeExecution), BACKTEST_PARAMETERS.slippageBpsPerSide, holdSignals, fundingSettlements, { ...exchangeExecution, allocationPct: 50 }, false, true);
    return {
      cash: { version: 1, allocationPct: 0, returnPct: 0, maxDrawdownPct: 0, endingEquity: BACKTEST_PARAMETERS.initialEquity, grossTurnoverPct: 0 },
      fixedExposure: { version: 1, allocationPct: 50, returnPct: fixed.totalReturnPct, maxDrawdownPct: fixed.maxDrawdownPct, endingEquity: fixed.endingEquity, grossTurnoverPct: fixed.grossTurnoverPct },
    };
  }
  const initialEquity = BACKTEST_PARAMETERS.initialEquity;
  const cash: BacktestReferenceBaselines["cash"] = { version: 1, allocationPct: 0, returnPct: 0, maxDrawdownPct: 0, endingEquity: initialEquity, grossTurnoverPct: 0 };
  const cost = (BACKTEST_PARAMETERS.feeBpsPerSide + BACKTEST_PARAMETERS.slippageBpsPerSide) / 10_000;
  const allocation = initialEquity * 0.5;
  const heldCash = initialEquity - allocation;
  const entryPrice = input[startIndex].close;
  const exitPrice = input[endIndex - 1].close;
  const quantity = allocation / (entryPrice * (1 + cost));
  const startCloseAt = input[startIndex].timestamp + 4 * 60 * 60 * 1000;
  const fundingByClose = new Map((fundingSettlements ?? []).map(item => [item.timestamp, item]));
  let peak: number = initialEquity;
  let maxDrawdown = 0;
  let fundingCost = 0;

  for (let index = startIndex; index < endIndex; index += 1) {
    const isExit = index === endIndex - 1;
    const closeTimestamp = input[index].timestamp + 4 * 60 * 60 * 1000;
    if (closeTimestamp > startCloseAt) {
      const settlement = fundingByClose.get(closeTimestamp);
      fundingCost += quantity * (settlement?.markPrice ?? input[index].close) * (settlement?.rate ?? 0);
    }
    const equity = heldCash + quantity * input[index].close * (isExit ? 1 - cost : 1) - fundingCost;
    if (fundingSettlements && equity <= 0) throw new BacktestFundingUnavailableError("Historical funding pushes the fixed-exposure comparison below zero; replay is unavailable without a liquidation model.");
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, peak > 0 ? (peak - equity) / peak : 0);
  }

  const endingEquity = heldCash + quantity * exitPrice * (1 - cost) - fundingCost;
  if (fundingSettlements && endingEquity <= 0) throw new BacktestFundingUnavailableError("Historical funding pushes the fixed-exposure comparison below zero; replay is unavailable without a liquidation model.");
  const grossTradedNotional = quantity * entryPrice + quantity * exitPrice;
  const fixedExposure: BacktestReferenceBaselines["fixedExposure"] = {
    version: 1,
    allocationPct: 50,
    returnPct: (endingEquity / initialEquity - 1) * 100,
    maxDrawdownPct: maxDrawdown * 100,
    endingEquity,
    grossTurnoverPct: (grossTradedNotional / initialEquity) * 100,
  };
  return { cash, fixedExposure };
}

export class InsufficientBacktestHistoryError extends Error {
  readonly code = "insufficient_history";

  constructor(message: string) {
    super(message);
    this.name = "InsufficientBacktestHistoryError";
  }
}

function assertBacktestFundingArchive(candles: MarketCandle[], interval: CandleInterval, asOf: number, settlements?: BacktestFundingSettlement[], settlementIntervalHours?: BacktestFundingIntervalHours) {
  const requiresMarkPrices = settlements?.some(item => item.markPrice !== undefined || item.markCandleTimestamp !== undefined) ?? false;
  if (settlements && !validateBacktestFundingSettlements(settlements, candles, interval, asOf, settlementIntervalHours, requiresMarkPrices)) {
    throw new BacktestFundingUnavailableError("Historical funding coverage is incomplete or does not align with the captured contract settlement schedule.");
  }
}

function validateCandles(input: MarketCandle[]) {
  const candles = [...input].sort((a, b) => a.timestamp - b.timestamp);
  for (let i = 0; i < candles.length; i += 1) {
    const candle = candles[i];
    const prices = [candle.open, candle.high, candle.low, candle.close];
    if (!Number.isSafeInteger(candle.timestamp) || candle.timestamp <= 0 || prices.some((price) => !Number.isFinite(price) || price <= 0)) {
      throw new Error("Bitget candle history contains an invalid timestamp or price.");
    }
    if (candle.high < Math.max(candle.open, candle.close, candle.low) || candle.low > Math.min(candle.open, candle.close, candle.high)) {
      throw new Error("Bitget candle history contains inconsistent OHLC values.");
    }
    if ((candle.volume !== null && (!Number.isFinite(candle.volume) || candle.volume < 0)) || (candle.turnover !== null && (!Number.isFinite(candle.turnover) || candle.turnover < 0))) {
      throw new Error("Bitget candle history contains invalid volume data.");
    }
    if (i > 0 && candle.timestamp <= candles[i - 1].timestamp) {
      throw new Error("Bitget candle history contains duplicate timestamps.");
    }
  }
  return candles;
}

function candleDuration(interval: CandleInterval) {
  return interval === "1H" ? 60 * 60 * 1000 : interval === "4H" ? 4 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
}

export function prepareBacktestCandles(input: MarketCandle[], interval: CandleInterval, asOf = Date.now()) {
  const duration = candleDuration(interval);
  for (const candle of input) {
    if (!Number.isSafeInteger(candle.timestamp) || candle.timestamp <= 0) {
      throw new Error("Bitget candle history contains an invalid timestamp or price.");
    }
  }
  const completed = input.filter((candle) => candle.timestamp + duration <= asOf);
  return validateCandles(completed);
}

function movingAverages(candles: MarketCandle[], window: number) {
  const values: (number | null)[] = Array(candles.length).fill(null);
  let sum = 0;
  for (let i = 0; i < candles.length; i += 1) {
    sum += candles[i].close;
    if (i >= window) sum -= candles[i - window].close;
    if (i >= window - 1) values[i] = sum / window;
  }
  return values;
}

function exponentialAverages(candles: MarketCandle[], window: number) {
  const values: (number | null)[] = Array(candles.length).fill(null);
  if (candles.length < window) return values;
  let average = candles.slice(0, window).reduce((sum, candle) => sum + candle.close, 0) / window;
  values[window - 1] = average;
  const alpha = 2 / (window + 1);
  for (let i = window; i < candles.length; i += 1) {
    average = alpha * candles[i].close + (1 - alpha) * average;
    values[i] = average;
  }
  return values;
}

function relativeStrengthIndex(candles: MarketCandle[], index: number, window = 14) {
  if (index < window) return null;
  let gains = 0;
  let losses = 0;
  for (let i = index - window + 1; i <= index; i += 1) {
    const change = candles[i].close - candles[i - 1].close;
    if (change > 0) gains += change;
    else losses -= change;
  }
  const averageGain = gains / window;
  const averageLoss = losses / window;
  return averageLoss === 0 ? 100 : 100 - 100 / (1 + averageGain / averageLoss);
}

function averageVolume(candles: MarketCandle[], end: number, window: number) {
  const values = candles.slice(Math.max(0, end - window), end).map((candle) => candle.volume).filter((value): value is number => value !== null && Number.isFinite(value));
  return values.length === window ? values.reduce((sum, value) => sum + value, 0) / window : null;
}

export function buildSignals(candles: MarketCandle[], key: StrategyKey): boolean[] {
  const out = Array(candles.length).fill(false) as boolean[];
  if (key === "sma_trend_v1") {
    const fast = movingAverages(candles, 20);
    const slow = movingAverages(candles, 50);
    return candles.map((_, index) => fast[index] !== null && slow[index] !== null && (fast[index] as number) > (slow[index] as number));
  }

  const ema20 = key === "trend_pullback_v1" || key === "semi_breakout_v1" ? exponentialAverages(candles, 20) : [];
  const ema50 = key === "trend_pullback_v1" || key === "semi_breakout_v1" ? exponentialAverages(candles, 50) : [];
  let held = false;
  for (let i = 1; i < candles.length; i += 1) {
    const candle = candles[i];
    if (key === "rsi_reversion_v1" && i >= 14) {
      const rsi = relativeStrengthIndex(candles, i);
      if (rsi !== null && rsi <= 30) held = true;
      else if (rsi !== null && rsi >= 55) held = false;
    } else if (key === "channel_breakout_v1" && i >= 20) {
      const priorHigh = Math.max(...candles.slice(i - 20, i).map((item) => item.high));
      const priorLow = Math.min(...candles.slice(i - 10, i).map((item) => item.low));
      if (candle.close > priorHigh) held = true;
      else if (candle.close < priorLow) held = false;
    } else if (key === "weekend_drift_v1") {
      const day = new Date(candle.timestamp).getUTCDay();
      const weekend = day === 0 || day === 6;
      const start = Math.max(0, i - 6);
      const return6 = candle.close / candles[start].close - 1;
      if (weekend && return6 >= 0.015) held = true;
      else if (!weekend || return6 < 0) held = false;
    } else if (key === "trend_pullback_v1" && i >= 51) {
      const currentRsi = relativeStrengthIndex(candles, i);
      const priorRsi = relativeStrengthIndex(candles, i - 1);
      const volumeMean = averageVolume(candles, i, 20);
      const trendUp = ema20[i] !== null && ema50[i] !== null && ema20[i]! > ema50[i]! && ema50[i]! > ema50[i - 1]!;
      const pullbackHeld = ema20[i] !== null && candle.low <= ema20[i]! * 1.01 && candle.close >= ema50[i]!;
      const cooledAndTurned = currentRsi !== null && priorRsi !== null && priorRsi <= 58 && currentRsi > priorRsi && currentRsi >= 45 && currentRsi <= 65;
      const participation = volumeMean !== null && candle.volume !== null && candle.volume >= volumeMean * 0.7;
      const bullishClose = candle.close > candle.open;
      if (!held && trendUp && pullbackHeld && cooledAndTurned && participation && bullishClose) held = true;
      else if (held && (ema20[i] === null || candle.close < ema20[i]! || (currentRsi !== null && currentRsi < 40))) held = false;
    } else if (key === "semi_breakout_v1" && i >= 51) {
      const currentRsi = relativeStrengthIndex(candles, i);
      const volumeMean = averageVolume(candles, i, 20);
      const priorHigh = Math.max(...candles.slice(i - 20, i).map((item) => item.high));
      const range = candle.high - candle.low;
      const bodyQuality = range > 0 ? (candle.close - candle.open) / range : 0;
      const trendUp = ema20[i] !== null && ema50[i] !== null && ema20[i]! > ema50[i]! && candle.close > ema50[i]!;
      const volumeConfirm = volumeMean !== null && candle.volume !== null && candle.volume >= volumeMean * 1.15;
      const momentumInRange = currentRsi !== null && currentRsi >= 50 && currentRsi <= 72;
      if (!held && trendUp && candle.close > priorHigh && volumeConfirm && bodyQuality >= 0.6 && momentumInRange) held = true;
      else if (held && (ema20[i] === null || candle.close < ema20[i]!)) held = false;
    }
    out[i] = held;
  }
  return out;
}
function intervalBarsPerYear(interval: CandleInterval) {
  return interval === "1H" ? 8760 : interval === "4H" ? 2190 : 365;
}

export function resolveBacktestSplitIndex(candles: MarketCandle[]) {
  let splitIndex = Math.floor(candles.length * BACKTEST_PARAMETERS.trainFraction);
  const minimumHoldoutMs = 30 * 24 * 60 * 60 * 1000;
  while (splitIndex > 0 && candles.at(-1)!.timestamp - candles[splitIndex].timestamp < minimumHoldoutMs) splitIndex -= 1;
  return splitIndex;
}

function exchangeTierAtNotional(tiers: BitgetStockPerpPositionTier[], notional: number) {
  return tiers.find((tier, index) => notional >= Number(tier.startUnit) && (notional < Number(tier.endUnit) || index === tiers.length - 1 && notional <= Number(tier.endUnit))) ?? null;
}

function exchangeFillPrice(price: number, side: "buy" | "sell", slippageBps: number, execution: BacktestExchangeExecution) {
  const spec = execution.contractSpecification;
  const tick = Number(spec.priceEndStep) * 10 ** -Number(spec.pricePlace);
  const slipped = price * (1 + (side === "buy" ? 1 : -1) * slippageBps / 10_000);
  const units = slipped / tick;
  return Number(((side === "buy" ? Math.ceil(units - 1e-10) : Math.floor(units + 1e-10)) * tick).toPrecision(14));
}

function exchangeFeeBps(execution: BacktestExchangeExecution) {
  return Number((Number(execution.contractSpecification.takerFeeRate) * 10_000).toPrecision(12));
}

function measureExchangeAware(
  candles: MarketCandle[], start: number, end: number, interval: CandleInterval, feeBps: number, slippageBps: number,
  signals: boolean[] | undefined, fundingSettlements: BacktestFundingSettlement[] | undefined,
  execution: BacktestExchangeExecution, includeBuyAndHold: boolean, singleEntry = false,
): BacktestMetrics {
  const { contractSpecification: spec, positionTiers, markCandles } = execution;
  const step = Number(spec.sizeMultiplier);
  const tick = Number(spec.priceEndStep) * 10 ** -Number(spec.pricePlace);
  const rate = feeBps / 10_000;
  if (execution.leverage !== 1 || Number(spec.minLever) > 1 || Number(spec.maxLever) < 1 || step <= 0 || tick <= 0 || Number(spec.minTradeNum) <= 0 || Number(spec.minTradeUSDT) <= 0 || rate < 0 || !positionTiers.length || markCandles.length !== candles.length - 50) {
    throw new BacktestFundingUnavailableError("The captured Bitget execution inputs cannot support this 1× perpetual replay.");
  }
  const tiers = [...positionTiers].sort((a, b) => Number(a.level) - Number(b.level));
  if (tiers.some((tier, index) => tier.symbol !== spec.symbol || Number(tier.level) !== index + 1 || Number(tier.startUnit) !== (index ? Number(tiers[index - 1].endUnit) : 0) || Number(tier.endUnit) <= Number(tier.startUnit) || Number(tier.keepMarginRate) <= 0 || Number(tier.keepMarginRate) >= 1 || Number(tier.leverage) < 1)) {
    throw new BacktestFundingUnavailableError("The captured Bitget maintenance-margin tiers are incomplete or inconsistent.");
  }
  const markByTime = new Map(markCandles.map(mark => [mark.timestamp, mark]));
  if (markCandles.some((mark, index) => {
    const candle = candles[50 + index];
    return !candle || mark.timestamp !== candle.timestamp || [mark.open, mark.high, mark.low, mark.close].some(price => !Number.isFinite(price) || price <= 0) || mark.high < Math.max(mark.open, mark.close, mark.low) || mark.low > Math.min(mark.open, mark.close, mark.high);
  }) || candles.slice(start, end).some(candle => !markByTime.has(candle.timestamp))) throw new BacktestFundingUnavailableError("The archived 4-hour Bitget mark OHLC history does not cover the perpetual replay.");

  const fundingByTime = new Map((fundingSettlements ?? []).map(item => [item.timestamp, item]));
  let freeCash: number = BACKTEST_PARAMETERS.initialEquity;
  let quantity = 0, entryPrice = 0, entryTime = 0, entryEquity = freeCash, margin = 0, accruedFunding = 0;
  let entryAttempted = false;
  let fundingCost = 0, exchangeFees = 0, modelledSlippageCost = 0, liquidationCount = 0, rejectedEntryCount = 0;
  let peak: number = freeCash, maxDrawdown = 0, trades = 0, wins = 0, exposureBars = 0, grossTradedNotional = 0, priorEquity: number = freeCash;
  const periods: number[] = [];
  const tradeLog: BacktestMetrics["tradeLog"] = [];
  const equityCurve: BacktestMetrics["equityCurve"] = [];
  const exitPosition = (rawPrice: number, time: number, reason: NonNullable<BacktestMetrics["tradeLog"][number]["exitReason"]>) => {
    const exitPrice = exchangeFillPrice(rawPrice, "sell", slippageBps, execution);
    const exitFee = quantity * exitPrice * rate;
    const pnl = quantity * (exitPrice - entryPrice);
    const totalEquity = freeCash + margin + pnl - accruedFunding - exitFee;
    const tradeReturn = entryEquity > 0 ? totalEquity / entryEquity - 1 : 0;
    tradeLog.push({ entryTime, exitTime: time, entryPrice, exitPrice, returnPct: tradeReturn * 100, quantity, entryFee: quantity * entryPrice * rate, exitFee, exitReason: reason });
    trades += 1;
    if (tradeReturn > 0) wins += 1;
    exchangeFees += exitFee;
    modelledSlippageCost += quantity * Math.abs(exitPrice - rawPrice);
    grossTradedNotional += quantity * exitPrice;
    freeCash = totalEquity;
    quantity = 0; entryPrice = 0; margin = 0; accruedFunding = 0;
  };

  for (let index = start; index < end; index += 1) {
    const candle = candles[index];
    const mark = markByTime.get(candle.timestamp)!;
    const signal = index > 0 && signals?.[index - 1] === true;
    if (quantity > 0 && !signal) exitPosition(candle.open, candle.timestamp, "signal");
    if (quantity === 0 && signal && (!singleEntry || !entryAttempted)) {
      if (singleEntry) entryAttempted = true;
      const fillPrice = exchangeFillPrice(candle.open, "buy", slippageBps, execution);
      const budgetFraction = (execution.allocationPct ?? 100) / 100;
      const quantityBudget = Math.max(0, freeCash * budgetFraction) / (fillPrice * (1 / execution.leverage + rate));
      const caps = [spec.maxOrderQty, spec.maxMarketOrderQty].filter((value): value is string => value !== null).map(Number).filter(Number.isFinite);
      const desired = Math.min(quantityBudget, ...(caps.length ? caps : [quantityBudget]));
      const orderQuantity = Number((Math.floor(desired / step + 1e-10) * step).toFixed(Number(spec.volumePlace)));
      const notional = orderQuantity * fillPrice;
      const tier = exchangeTierAtNotional(tiers, notional);
      if (orderQuantity < Number(spec.minTradeNum) || notional < Number(spec.minTradeUSDT) || !tier || Number(tier.leverage) < execution.leverage || orderQuantity * fillPrice * (1 / execution.leverage + rate) > freeCash + 1e-8) {
        rejectedEntryCount += 1;
      } else {
        entryEquity = freeCash;
        entryPrice = fillPrice;
        entryTime = candle.timestamp;
        quantity = orderQuantity;
        const grossMargin = quantity * entryPrice / execution.leverage;
        const entryFee = quantity * entryPrice * rate;
        freeCash -= grossMargin;
        margin = grossMargin - entryFee;
        exchangeFees += entryFee;
        modelledSlippageCost += quantity * Math.abs(entryPrice - candle.open);
        grossTradedNotional += quantity * entryPrice;
      }
    }

    const closeTimestamp = candle.timestamp + candleDuration(interval);
    if (quantity > 0) {
      const boundaries = tiers.flatMap(tier => {
        const denominator = 1 - Number(tier.keepMarginRate) - rate;
        if (denominator <= 0) return [];
        const price = (quantity * entryPrice - (margin - accruedFunding)) / (quantity * denominator);
        const notional = quantity * price;
        return price > 0 && price <= entryPrice && notional >= Number(tier.startUnit) && notional < Number(tier.endUnit) ? [price] : [];
      }).sort((a, b) => b - a);
      const lowTier = exchangeTierAtNotional(tiers, quantity * mark.low);
      if (!lowTier) throw new BacktestFundingUnavailableError("A captured mark is outside Bitget's archived maintenance-margin tier schedule.");
      const markedLowEquity = margin + quantity * (mark.low - entryPrice) - accruedFunding;
      const requiredMaintenance = quantity * mark.low * (Number(lowTier.keepMarginRate) + rate);
      if (boundaries[0] !== undefined && mark.low <= boundaries[0] && markedLowEquity <= requiredMaintenance + 1e-8) {
        exitPosition(mark.low, closeTimestamp, "liquidation");
        liquidationCount += 1;
      } else {
        if (closeTimestamp > entryTime) {
          const settlement = fundingByTime.get(closeTimestamp);
          const payment = quantity * (settlement?.markPrice ?? mark.close) * (settlement?.rate ?? 0);
          accruedFunding += payment;
          fundingCost += payment;
          const settlementTier = exchangeTierAtNotional(tiers, quantity * mark.close);
          if (!settlementTier) throw new BacktestFundingUnavailableError("A funding mark is outside Bitget's archived maintenance-margin tier schedule.");
          const settlementEquity = margin + quantity * (mark.close - entryPrice) - accruedFunding;
          if (settlementEquity <= quantity * mark.close * (Number(settlementTier.keepMarginRate) + rate) + 1e-8) {
            exitPosition(mark.close, closeTimestamp, "liquidation");
            liquidationCount += 1;
          }
        }
        if (quantity > 0) exposureBars += 1;
      }
    }

    const equity = quantity > 0 ? freeCash + margin + quantity * (mark.close - entryPrice) - accruedFunding : freeCash;
    periods.push(priorEquity > 0 ? equity / priorEquity - 1 : 0);
    priorEquity = equity;
    equityCurve.push({ timestamp: candle.timestamp, equity });
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, peak > 0 ? (peak - equity) / peak : 0);
  }

  if (quantity > 0 && end > start) exitPosition(candles[end - 1].close, candles[end - 1].timestamp + candleDuration(interval), "end_of_window");
  const endingEquity = freeCash;
  if (equityCurve.length) equityCurve[equityCurve.length - 1].equity = endingEquity;
  if (periods.length) {
    const previousEquity = equityCurve.length > 1 ? equityCurve[equityCurve.length - 2].equity : BACKTEST_PARAMETERS.initialEquity;
    periods[periods.length - 1] = previousEquity > 0 ? endingEquity / previousEquity - 1 : 0;
  }
  peak = Math.max(peak, endingEquity);
  maxDrawdown = Math.max(maxDrawdown, peak > 0 ? (peak - endingEquity) / peak : 0);
  const mean = periods.length ? periods.reduce((sum, value) => sum + value, 0) / periods.length : 0;
  const variance = periods.length ? periods.reduce((sum, value) => sum + (value - mean) ** 2, 0) / periods.length : 0;
  const deviation = Math.sqrt(variance);
  const sharpe = deviation > 0 ? mean / deviation * Math.sqrt(intervalBarsPerYear(interval)) : null;
  const downside = periods.filter(value => value < 0);
  const downsideDeviation = Math.sqrt(downside.length ? downside.reduce((sum, value) => sum + value ** 2, 0) / periods.length : 0);
  let buyAndHoldReturnPct = 0;
  if (includeBuyAndHold && end > start) {
    const holdSignals = Array<boolean>(candles.length).fill(false);
    holdSignals[Math.max(0, start - 1)] = true;
    for (let index = start; index < end; index += 1) holdSignals[index] = true;
    buyAndHoldReturnPct = measureExchangeAware(candles, start, end, interval, feeBps, slippageBps, holdSignals, fundingSettlements, { ...execution, allocationPct: 100 }, false, true).totalReturnPct;
  }
  return {
    totalReturnPct: (endingEquity / BACKTEST_PARAMETERS.initialEquity - 1) * 100,
    buyAndHoldReturnPct,
    maxDrawdownPct: maxDrawdown * 100,
    sharpeRatio: sharpe,
    sortinoRatio: downsideDeviation > 0 ? mean / downsideDeviation * Math.sqrt(intervalBarsPerYear(interval)) : null,
    trades,
    winRatePct: trades ? wins / trades * 100 : null,
    exposurePct: end > start ? exposureBars / (end - start) * 100 : 0,
    grossTurnoverPct: grossTradedNotional / BACKTEST_PARAMETERS.initialEquity * 100,
    fundingCost,
    exchangeFees,
    modelledSlippageCost,
    liquidationCount,
    rejectedEntryCount,
    endingEquity,
    candles: Math.max(0, end - start),
    tradeLog,
    equityCurve,
  };
}

function measure(candles: MarketCandle[], fast: (number | null)[], slow: (number | null)[], start: number, end: number, interval: CandleInterval, feeBps: number = BACKTEST_PARAMETERS.feeBpsPerSide, slippageBps: number = BACKTEST_PARAMETERS.slippageBpsPerSide, signals?: boolean[], fundingSettlements?: BacktestFundingSettlement[], exchangeExecution?: BacktestExchangeExecution): BacktestMetrics {
  if (exchangeExecution) return measureExchangeAware(candles, start, end, interval, feeBps, slippageBps, signals, fundingSettlements, exchangeExecution, true);
  const cost = (feeBps + slippageBps) / 10_000;
  let cash: number = BACKTEST_PARAMETERS.initialEquity;
  let quantity = 0;
  let entryPrice = 0;
  let entryTime = 0;
  let entryEquity = 0;
  let accruedFunding = 0;
  let fundingCost = 0;
  const fundingByClose = new Map((fundingSettlements ?? []).map(item => [item.timestamp, item]));
  let peak = cash;
  let maxDrawdown = 0;
  let trades = 0;
  let wins = 0;
  let firstClose: number | null = null;
  let priorEquity = cash;
  let exposureBars = 0;
  let grossTradedNotional = 0;
  const periodReturns: number[] = [];
  const tradeLog: BacktestMetrics["tradeLog"] = [];
  const equityCurve: BacktestMetrics["equityCurve"] = [];

  for (let i = start; i < end; i += 1) {
    if (firstClose === null) firstClose = candles[i].close;
    const hasSignal = i > 0 && (signals ? signals[i - 1] === true : fast[i - 1] !== null && slow[i - 1] !== null && (fast[i - 1] as number) > (slow[i - 1] as number));
    if (quantity === 0 && hasSignal) {
      entryPrice = candles[i].open;
      entryTime = candles[i].timestamp;
      entryEquity = cash;
      quantity = cash / (entryPrice * (1 + cost));
      grossTradedNotional += quantity * entryPrice;
      cash = 0;
    } else if (quantity > 0 && !hasSignal) {
      const exitPrice = candles[i].open;
      grossTradedNotional += quantity * exitPrice;
      cash = quantity * exitPrice * (1 - cost) - accruedFunding;
      const tradeReturn = entryEquity > 0 ? cash / entryEquity - 1 : 0;
      if (fundingSettlements && cash <= 0) throw new BacktestFundingUnavailableError("Historical funding pushes the replay below zero; results are unavailable without a liquidation model.");
      tradeLog.push({ entryTime, exitTime: candles[i].timestamp, entryPrice, exitPrice, returnPct: tradeReturn * 100 });
      trades += 1;
      if (tradeReturn > 0) wins += 1;
      quantity = 0;
      accruedFunding = 0;
    }
    if (quantity > 0) {
      const closeTimestamp = candles[i].timestamp + candleDuration(interval);
      const settlement = fundingByClose.get(closeTimestamp);
      const fee = quantity * (settlement?.markPrice ?? candles[i].close) * (settlement?.rate ?? 0);
      accruedFunding += fee;
      fundingCost += fee;
    }
    const equity = cash + quantity * candles[i].close - accruedFunding;
    if (fundingSettlements && equity <= 0) throw new BacktestFundingUnavailableError("Historical funding pushes the replay below zero; results are unavailable without a liquidation model.");
    if (quantity > 0) exposureBars += 1;
    periodReturns.push(priorEquity > 0 ? equity / priorEquity - 1 : 0);
    priorEquity = equity;
    equityCurve.push({ timestamp: candles[i].timestamp, equity });
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, peak > 0 ? (peak - equity) / peak : 0);
  }

  if (quantity > 0 && end > start) {
    const exitPrice = candles[end - 1].close;
    grossTradedNotional += quantity * exitPrice;
    cash = quantity * exitPrice * (1 - cost) - accruedFunding;
    const tradeReturn = entryEquity > 0 ? cash / entryEquity - 1 : 0;
    if (fundingSettlements && cash <= 0) throw new BacktestFundingUnavailableError("Historical funding pushes the replay below zero; results are unavailable without a liquidation model.");
    tradeLog.push({ entryTime, exitTime: candles[end - 1].timestamp, entryPrice, exitPrice, returnPct: tradeReturn * 100 });
    trades += 1;
    if (tradeReturn > 0) wins += 1;
    quantity = 0;
    accruedFunding = 0;
    if (periodReturns.length) periodReturns[periodReturns.length - 1] = priorEquity > 0 ? cash / priorEquity - 1 : 0;
    if (equityCurve.length) equityCurve[equityCurve.length - 1].equity = cash;
    peak = Math.max(peak, cash);
    maxDrawdown = Math.max(maxDrawdown, peak > 0 ? (peak - cash) / peak : 0);
  }

  const endingEquity = cash;
  const totalReturn = endingEquity / BACKTEST_PARAMETERS.initialEquity - 1;
  let buyAndHoldFunding = 0;
  if (firstClose && fundingSettlements?.length) {
    const buyAndHoldQuantity = BACKTEST_PARAMETERS.initialEquity / (firstClose * (1 + cost));
    const entryCloseTimestamp = candles[start].timestamp + candleDuration(interval);
    const fundingByClose = new Map(fundingSettlements.map(item => [item.timestamp, item]));
    for (let index = start; index < end; index += 1) {
      const closeTimestamp = candles[index].timestamp + candleDuration(interval);
      if (closeTimestamp > entryCloseTimestamp) {
        const settlement = fundingByClose.get(closeTimestamp);
        buyAndHoldFunding += buyAndHoldQuantity * (settlement?.markPrice ?? candles[index].close) * (settlement?.rate ?? 0);
      }
      const markedEquity = BACKTEST_PARAMETERS.initialEquity * (candles[index].close / (firstClose * (1 + cost))) - buyAndHoldFunding;
      if (fundingSettlements && markedEquity <= 0) throw new BacktestFundingUnavailableError("Historical funding pushes the buy-and-hold comparison below zero before the final close; replay is unavailable without a liquidation model.");
    }
  }
  const buyAndHoldEquity = firstClose && end > start
    ? BACKTEST_PARAMETERS.initialEquity * ((candles[end - 1].close * (1 - cost)) / (firstClose * (1 + cost))) - buyAndHoldFunding
    : BACKTEST_PARAMETERS.initialEquity;
  if (fundingSettlements && buyAndHoldEquity <= 0) throw new BacktestFundingUnavailableError("Historical funding pushes the buy-and-hold comparison below zero; replay is unavailable without a liquidation model.");
  const buyAndHold = buyAndHoldEquity / BACKTEST_PARAMETERS.initialEquity - 1;
  const mean = periodReturns.length ? periodReturns.reduce((sum, value) => sum + value, 0) / periodReturns.length : 0;
  const variance = periodReturns.length ? periodReturns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / periodReturns.length : 0;
  const deviation = Math.sqrt(variance);
  const sharpe = deviation > 0 ? (mean / deviation) * Math.sqrt(intervalBarsPerYear(interval)) : null;
  const downside = periodReturns.filter((value) => value < 0);
  const downsideDeviation = Math.sqrt(downside.length ? downside.reduce((sum, value) => sum + value ** 2, 0) / periodReturns.length : 0);
  const sortino = downsideDeviation > 0 ? (mean / downsideDeviation) * Math.sqrt(intervalBarsPerYear(interval)) : null;

  return {
    totalReturnPct: totalReturn * 100,
    buyAndHoldReturnPct: buyAndHold * 100,
    maxDrawdownPct: maxDrawdown * 100,
    sharpeRatio: sharpe !== null && Number.isFinite(sharpe) ? sharpe : null,
    sortinoRatio: sortino !== null && Number.isFinite(sortino) ? sortino : null,
    trades,
    winRatePct: trades ? (wins / trades) * 100 : null,
    exposurePct: end > start ? (exposureBars / (end - start)) * 100 : 0,
    grossTurnoverPct: (grossTradedNotional / BACKTEST_PARAMETERS.initialEquity) * 100,
    fundingCost,
    endingEquity,
    candles: Math.max(0, end - start),
    tradeLog,
    equityCurve,
  };
}

export function runBacktest(symbol: string, interval: CandleInterval, input: MarketCandle[], asOf = Date.now(), strategyKey: StrategyKey = BACKTEST_STRATEGY, fundingSettlements?: BacktestFundingSettlement[], fundingIntervalHours?: BacktestFundingIntervalHours, exchangeExecution?: BacktestExchangeExecution): BacktestResult {
  const candles = prepareBacktestCandles(input, interval, asOf);
  assertBacktestFundingArchive(candles, interval, asOf, fundingSettlements, fundingIntervalHours);
  if (candles.length < 80) throw new InsufficientBacktestHistoryError("At least 80 completed candles are required to evaluate this strategy with a holdout window.");
  const splitIndex = resolveBacktestSplitIndex(candles);
  if (splitIndex < BACKTEST_PARAMETERS.slowWindow + 5 || candles.length - splitIndex < 20) throw new InsufficientBacktestHistoryError("This candle history is too short for a meaningful chronological holdout.");
  const fast = movingAverages(candles, BACKTEST_PARAMETERS.fastWindow);
  const slow = movingAverages(candles, BACKTEST_PARAMETERS.slowWindow);
  const signals = buildSignals(candles, strategyKey);
  const day = 24 * 60 * 60 * 1000;
  if (candles.at(-1)!.timestamp - candles[0].timestamp < 60 * day) throw new InsufficientBacktestHistoryError("At least 60 calendar days of completed candle history are required for the Alpha Factory evaluation window.");
  if (candles.at(-1)!.timestamp - candles[splitIndex].timestamp < 30 * day) throw new InsufficientBacktestHistoryError("This market’s completed candle history is too short to provide the required 30-day holdout. Choose a market or interval with more history.");
  const warmup = BACKTEST_PARAMETERS.slowWindow;
  if (candles[splitIndex - 1].timestamp - candles[warmup].timestamp < 30 * day) throw new InsufficientBacktestHistoryError("This market’s completed candle history is too short to provide the required 30-day training window after indicator warm-up. Choose a market or interval with more history.");
  const feeBpsPerSide = exchangeExecution ? exchangeFeeBps(exchangeExecution) : BACKTEST_PARAMETERS.feeBpsPerSide;
  const train = measure(candles, fast, slow, warmup, splitIndex, interval, feeBpsPerSide, BACKTEST_PARAMETERS.slippageBpsPerSide, signals, fundingSettlements, exchangeExecution);
  const test = measure(candles, fast, slow, splitIndex, candles.length, interval, feeBpsPerSide, BACKTEST_PARAMETERS.slippageBpsPerSide, signals, fundingSettlements, exchangeExecution);
  const trainingDays = (candles[splitIndex - 1].timestamp - candles[warmup].timestamp) / day;
  const holdoutDays = (candles.at(-1)!.timestamp - candles[splitIndex].timestamp) / day;
  const holdoutExcessReturnPct = test.totalReturnPct - test.buyAndHoldReturnPct;
  const verdict = test.trades < 2
    ? "insufficient_trades"
    : holdoutExcessReturnPct > 0.25
      ? "outperformed_benchmark"
      : holdoutExcessReturnPct < -0.25
        ? "underperformed_benchmark"
        : "matched_benchmark";
  return {
    symbol,
    interval,
    strategyKey,
    parameters: { ...BACKTEST_PARAMETERS, feeBpsPerSide, strategyLabel: ALPHA_STRATEGIES[strategyKey].label },
    train,
    test,
    dataStart: candles[0].timestamp,
    dataEnd: candles.at(-1)!.timestamp,
    candleCount: candles.length,
    splitIndex,
    trainStart: candles[warmup].timestamp,
    validation: { trainingDays, holdoutDays, holdoutExcessReturnPct, verdict },
  };
}

export function runWalkForward(symbol: string, interval: CandleInterval, input: MarketCandle[], asOf = Date.now(), strategyKey: StrategyKey = BACKTEST_STRATEGY, fundingSettlements?: BacktestFundingSettlement[], fundingIntervalHours?: BacktestFundingIntervalHours, exchangeExecution?: BacktestExchangeExecution): WalkForwardResult {
  const candles = prepareBacktestCandles(input, interval, asOf);
  assertBacktestFundingArchive(candles, interval, asOf, fundingSettlements, fundingIntervalHours);
  const fast = movingAverages(candles, BACKTEST_PARAMETERS.fastWindow);
  const slow = movingAverages(candles, BACKTEST_PARAMETERS.slowWindow);
  const signals = buildSignals(candles, strategyKey);
  const feeBpsPerSide = exchangeExecution ? exchangeFeeBps(exchangeExecution) : BACKTEST_PARAMETERS.feeBpsPerSide;
  const warmup = BACKTEST_PARAMETERS.slowWindow;
  const foldSize = Math.floor((candles.length - warmup) / 4);
  if (foldSize < 60) throw new Error("Walk-forward validation needs at least 60 completed candles in each evaluation window.");
  const firstTest = candles.length - foldSize * 3;
  const folds: WalkForwardFold[] = [];
  for (let index = 0; index < 3; index += 1) {
    const testStart = firstTest + index * foldSize;
    const testEnd = index === 2 ? candles.length : testStart + foldSize;
    if (testStart - warmup < 60) throw new Error("Walk-forward validation needs at least 60 earlier candles before every evaluation window.");
    folds.push({ index: index + 1, trainStart: candles[warmup].timestamp, testStart: candles[testStart].timestamp, testEnd: candles[testEnd - 1].timestamp, metrics: measure(candles, fast, slow, testStart, testEnd, interval, feeBpsPerSide, BACKTEST_PARAMETERS.slippageBpsPerSide, signals, fundingSettlements, exchangeExecution) });
  }
  const meanReturnPct = folds.reduce((sum, fold) => sum + fold.metrics.totalReturnPct, 0) / folds.length;
  return { folds, meanReturnPct, positiveFolds: folds.filter((fold) => fold.metrics.totalReturnPct > 0).length, totalFolds: folds.length, evaluationStart: folds[0].testStart, evaluationEnd: folds.at(-1)!.testEnd };
}

export function runCostSensitivity(symbol: string, interval: CandleInterval, input: MarketCandle[], asOf = Date.now(), strategyKey: StrategyKey = BACKTEST_STRATEGY, fundingSettlements?: BacktestFundingSettlement[], fundingIntervalHours?: BacktestFundingIntervalHours, exchangeExecution?: BacktestExchangeExecution) {
  const candles = prepareBacktestCandles(input, interval, asOf);
  assertBacktestFundingArchive(candles, interval, asOf, fundingSettlements, fundingIntervalHours);
  if (candles.length < 80) throw new Error("Cost sensitivity needs at least 80 completed candles.");
  const splitIndex = resolveBacktestSplitIndex(candles);
  const fast = movingAverages(candles, BACKTEST_PARAMETERS.fastWindow);
  const slow = movingAverages(candles, BACKTEST_PARAMETERS.slowWindow);
  const signals = buildSignals(candles, strategyKey);
  const baseFee = exchangeExecution ? exchangeFeeBps(exchangeExecution) : 10;
  const scenarios = exchangeExecution ? [
    { label: "Base · captured taker fee", feeBpsPerSide: baseFee, slippageBpsPerSide: 5 },
    { label: "Elevated · 1.5× fee", feeBpsPerSide: baseFee * 1.5, slippageBpsPerSide: 10 },
    { label: "Stress · 2.5× fee", feeBpsPerSide: baseFee * 2.5, slippageBpsPerSide: 25 },
  ] : [
    { label: "Base", feeBpsPerSide: 10, slippageBpsPerSide: 5 },
    { label: "Elevated", feeBpsPerSide: 15, slippageBpsPerSide: 10 },
    { label: "Stress", feeBpsPerSide: 25, slippageBpsPerSide: 25 },
  ];
  return scenarios.map(scenario => ({ ...scenario, returnPct: measure(candles, fast, slow, splitIndex, candles.length, interval, scenario.feeBpsPerSide, scenario.slippageBpsPerSide, signals, fundingSettlements, exchangeExecution).totalReturnPct }));
}

export function runRandomEntryPlacebo(input: MarketCandle[], interval: CandleInterval, asOf: number, strategyKey: StrategyKey, strategyHoldoutReturnPct: number, simulations = 100, fundingSettlements?: BacktestFundingSettlement[], fundingIntervalHours?: BacktestFundingIntervalHours, exchangeExecution?: BacktestExchangeExecution): RandomEntryPlacebo {
  const candles = prepareBacktestCandles(input, interval, asOf);
  assertBacktestFundingArchive(candles, interval, asOf, fundingSettlements, fundingIntervalHours);
  if (candles.length < 80) throw new Error("Placebo comparison needs at least 80 completed candles.");
  const count = Math.max(20, Math.min(500, Number.isFinite(simulations) ? Math.floor(simulations) : 100));
  const splitIndex = resolveBacktestSplitIndex(candles);
  const warmup = BACKTEST_PARAMETERS.slowWindow;
  const strategySignals = buildSignals(candles, strategyKey);
  let prior = strategySignals[Math.max(0, warmup - 2)] === true;
  let cashStateBars = 0, longStateBars = 0, entries = 0, exits = 0;
  for (let i = Math.max(1, warmup - 1); i < splitIndex; i += 1) {
    if (prior) longStateBars += 1;
    else cashStateBars += 1;
    const current = strategySignals[i] === true;
    if (current && !prior) entries += 1;
    if (!current && prior) exits += 1;
    prior = current;
  }
  const trainingEntryRatePerBar = cashStateBars ? entries / cashStateBars : 0;
  const trainingExitRatePerBar = longStateBars ? exits / longStateBars : 0;
  let seed = 2166136261;
  const seedMaterial = `${strategyKey}|${interval}|${candles.slice(warmup, splitIndex).map(candle => `${candle.timestamp}:${candle.open}:${candle.high}:${candle.low}:${candle.close}`).join("|")}`;
  for (let i = 0; i < seedMaterial.length; i += 1) seed = Math.imul(seed ^ seedMaterial.charCodeAt(i), 16777619);
  seed >>>= 0;
  if (seed === 0) seed = 1;
  const fast = movingAverages(candles, BACKTEST_PARAMETERS.fastWindow);
  const slow = movingAverages(candles, BACKTEST_PARAMETERS.slowWindow);
  const returns: number[] = [];
  for (let simulation = 0; simulation < count; simulation += 1) {
    let state = (seed ^ Math.imul(simulation + 1, 0x9e3779b1)) >>> 0;
    if (state === 0) state = simulation + 1;
    const random = () => {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      return (state >>> 0) / 0x1_0000_0000;
    };
    const placeboSignals = Array<boolean>(candles.length).fill(false);
    const initialState = cashStateBars === 0 ? "training_long_occupancy" : longStateBars === 0 ? "training_cash_occupancy" : "randomized_from_stationary_occupancy";
    let held = initialState === "training_long_occupancy" ? true : initialState === "training_cash_occupancy" ? false : random() < (trainingEntryRatePerBar + trainingExitRatePerBar > 0 ? trainingEntryRatePerBar / (trainingEntryRatePerBar + trainingExitRatePerBar) : longStateBars / (cashStateBars + longStateBars));
    placeboSignals[splitIndex - 1] = held;
    for (let i = splitIndex; i < candles.length; i += 1) {
      if (held ? random() < trainingExitRatePerBar : random() < trainingEntryRatePerBar) held = !held;
      placeboSignals[i] = held;
    }
    const feeBpsPerSide = exchangeExecution ? exchangeFeeBps(exchangeExecution) : BACKTEST_PARAMETERS.feeBpsPerSide;
    returns.push(measure(candles, fast, slow, splitIndex, candles.length, interval, feeBpsPerSide, BACKTEST_PARAMETERS.slippageBpsPerSide, placeboSignals, fundingSettlements, exchangeExecution).totalReturnPct);
  }
  returns.sort((a, b) => a - b);
  const quantile = (p: number) => returns[Math.floor((returns.length - 1) * p)];
  const initialState = cashStateBars === 0 ? "training_long_occupancy" : longStateBars === 0 ? "training_cash_occupancy" : "randomized_from_stationary_occupancy";
  return { version: 4, initialState, simulations: count, seed, trainingEntryRatePerBar, trainingExitRatePerBar, medianReturnPct: quantile(0.5), p05ReturnPct: quantile(0.05), p95ReturnPct: quantile(0.95), beatsStrategyPct: returns.filter(value => value >= strategyHoldoutReturnPct).length / returns.length * 100 };
}
