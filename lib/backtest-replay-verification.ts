import { ALPHA_STRATEGIES, runBacktest, type StrategyKey } from "./backtest.ts";
import { BACKTEST_ENGINE_VERSION } from "./backtest-manifest.ts";
import { backtestMetricsMatch } from "./backtest-result-integrity.ts";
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
