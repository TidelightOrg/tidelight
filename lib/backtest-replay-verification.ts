import { ALPHA_STRATEGIES, BACKTEST_VARIANT_KEYS, parseBacktestVariantLedger, runBacktest, runBacktestReferenceBaselines, type StrategyKey } from "./backtest.ts";
import { BACKTEST_ENGINE_VERSION } from "./backtest-manifest.ts";
import { backtestMetricsMatch, backtestReferenceBaselinesMatch, backtestVariantMetricsMatch } from "./backtest-result-integrity.ts";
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
