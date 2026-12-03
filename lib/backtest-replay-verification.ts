import { ALPHA_STRATEGIES, BACKTEST_VARIANT_KEYS, parseBacktestVariantLedger, runBacktest, runBacktestReferenceBaselines, runCostSensitivity, runRandomEntryPlacebo, runWalkForward, type StrategyKey } from "./backtest.ts";
import { BACKTEST_ENGINE_VERSION } from "./backtest-manifest.ts";
import { backtestCostSensitivityMatches, backtestMetricsMatch, backtestMomentumBaselineMatches, backtestRandomEntryPlaceboMatches, backtestReferenceBaselinesMatch, backtestVariantMetricsMatch, backtestWalkForwardMatches } from "./backtest-result-integrity.ts";
import type { CandleInterval, MarketCandle } from "./bitget-market.ts";

export function reproduceBacktestMetrics(input: {
  engineVersion: string;
  symbol: string;
  interval: string;
  strategyKey: string;
  candles: MarketCandle[];
  capturedAt: number;
  trainMetrics: unknown;
  holdoutMetrics: unknown;
}): boolean | null {
  if (input.engineVersion !== BACKTEST_ENGINE_VERSION
    || !Object.hasOwn(ALPHA_STRATEGIES, input.strategyKey)
    || !["1H", "4H", "1D"].includes(input.interval)) return null;

  try {
    const reproduced = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey);
    return backtestMetricsMatch(input.trainMetrics, reproduced.train)
      && backtestMetricsMatch(input.holdoutMetrics, reproduced.test);
  } catch {
    return false;
  }
}

export function reproduceBacktestVariantLedger(input: {
  engineVersion: string;
  symbol: string;
  interval: string;
  selectedStrategyKey: string;
  candles: MarketCandle[];
  capturedAt: number;
  ledger: unknown;
}): boolean | null {
  if (input.ledger == null) return null;
  if (input.engineVersion !== BACKTEST_ENGINE_VERSION || !["1H", "4H", "1D"].includes(input.interval)) return null;
  const ledger = parseBacktestVariantLedger(input.ledger);
  if (!ledger) return false;
  if (ledger.selectedStrategyKey !== input.selectedStrategyKey) return false;

  try {
    return ledger.variants.every((variant, index) => {
      const result = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, BACKTEST_VARIANT_KEYS[index]);
      return backtestVariantMetricsMatch(variant.training, result.train)
        && backtestVariantMetricsMatch(variant.holdout, result.test);
    });
  } catch {
    return false;
  }
}

export function reproduceBacktestReferenceBaselines(input: {
  engineVersion: string;
  symbol: string;
  interval: string;
  strategyKey: string;
  candles: MarketCandle[];
  capturedAt: number;
  baselines: unknown;
}): boolean | null {
  if (input.baselines == null) return null;
  if (input.engineVersion !== BACKTEST_ENGINE_VERSION
    || !Object.hasOwn(ALPHA_STRATEGIES, input.strategyKey)
    || !["1H", "4H", "1D"].includes(input.interval)) return null;

  try {
    const result = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey);
    const reproduced = runBacktestReferenceBaselines(input.candles, result.splitIndex, input.candles.length);
    return backtestReferenceBaselinesMatch(input.baselines, reproduced);
  } catch {
    return false;
  }
}

export function reproduceBacktestSupplementaryEvidence(input: {
  engineVersion: string;
  symbol: string;
  interval: string;
  strategyKey: string;
  candles: MarketCandle[];
  capturedAt: number;
  walkForward: unknown;
  costSensitivity: unknown;
  momentum: unknown;
  randomEntry: unknown;
}): { walkForward: boolean | null; costSensitivity: boolean | null; momentum: boolean | null; randomEntry: boolean | null } {
  const states = { walkForward: null, costSensitivity: null, momentum: null, randomEntry: null } as { walkForward: boolean | null; costSensitivity: boolean | null; momentum: boolean | null; randomEntry: boolean | null };
  if (input.engineVersion !== BACKTEST_ENGINE_VERSION
    || !Object.hasOwn(ALPHA_STRATEGIES, input.strategyKey)
    || !["1H", "4H", "1D"].includes(input.interval)) return states;
  if (input.walkForward == null && input.costSensitivity == null && input.momentum == null && input.randomEntry == null) return states;

  let primary;
  try {
    primary = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey);
  } catch {
    return {
      walkForward: input.walkForward == null ? null : false,
      costSensitivity: input.costSensitivity == null ? null : false,
      momentum: input.momentum == null ? null : false,
      randomEntry: input.randomEntry == null ? null : false,
    };
  }

  if (input.walkForward != null) {
    try { states.walkForward = backtestWalkForwardMatches(input.walkForward, runWalkForward(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey)); }
    catch { states.walkForward = false; }
  }
  if (input.costSensitivity != null) {
    try { states.costSensitivity = backtestCostSensitivityMatches(input.costSensitivity, runCostSensitivity(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey)); }
    catch { states.costSensitivity = false; }
  }
  if (input.momentum != null) {
    try {
      const result = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, "channel_breakout_v1");
      states.momentum = backtestMomentumBaselineMatches(input.momentum, { strategyKey: "channel_breakout_v1", returnPct: result.test.totalReturnPct, maxDrawdownPct: result.test.maxDrawdownPct, trades: result.test.trades });
    } catch { states.momentum = false; }
  }
  if (input.randomEntry != null) {
    try {
      const placebo = runRandomEntryPlacebo(input.candles, input.interval as CandleInterval, input.capturedAt, input.strategyKey as StrategyKey, primary.test.totalReturnPct);
      states.randomEntry = backtestRandomEntryPlaceboMatches(input.randomEntry, placebo);
    } catch { states.randomEntry = false; }
  }
  return states;
}
