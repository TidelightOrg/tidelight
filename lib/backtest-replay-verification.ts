import { ALPHA_STRATEGIES, BACKTEST_VARIANT_KEYS, parseBacktestVariantLedger, runBacktest, runBacktestReferenceBaselines, runCostSensitivity, runRandomEntryPlacebo, runWalkForward, type BacktestExchangeExecution, type StrategyKey } from "./backtest.ts";
import { BACKTEST_ENGINE_VERSION, BACKTEST_EXCHANGE_ENGINE_VERSION, BACKTEST_FUNDED_ENGINE_VERSION, BACKTEST_MARKED_ENGINE_VERSION, type BacktestExperimentManifest } from "./backtest-manifest.ts";
import { backtestCostSensitivityMatches, backtestMetricsMatch, backtestMomentumBaselineMatches, backtestRandomEntryPlaceboMatches, backtestReferenceBaselinesMatch, backtestVariantMetricsMatch, backtestWalkForwardMatches } from "./backtest-result-integrity.ts";
import type { CandleInterval, MarketCandle } from "./bitget-market.ts";
import { BACKTEST_FUNDING_INTERVAL_HOURS, type BacktestFundingIntervalHours, type BacktestFundingSettlement } from "./backtest-funding.ts";

function supportsEngine(version: string, fundingSettlements?: BacktestFundingSettlement[], fundingIntervalHours?: BacktestFundingIntervalHours, exchangeExecution?: BacktestExchangeExecution) {
  return version === BACKTEST_ENGINE_VERSION ? fundingSettlements === undefined && fundingIntervalHours === undefined && exchangeExecution === undefined
    : version === BACKTEST_FUNDED_ENGINE_VERSION ? Array.isArray(fundingSettlements) && !fundingSettlements.some(item => item.markPrice !== undefined || item.markCandleTimestamp !== undefined) && BACKTEST_FUNDING_INTERVAL_HOURS.includes(fundingIntervalHours as BacktestFundingIntervalHours) && exchangeExecution === undefined
      : version === BACKTEST_MARKED_ENGINE_VERSION ? Array.isArray(fundingSettlements) && fundingSettlements.length > 0 && fundingSettlements.every(item => Number.isFinite(item.markPrice) && Number.isSafeInteger(item.markCandleTimestamp)) && BACKTEST_FUNDING_INTERVAL_HOURS.includes(fundingIntervalHours as BacktestFundingIntervalHours) && exchangeExecution === undefined
        : version === BACKTEST_EXCHANGE_ENGINE_VERSION ? Array.isArray(fundingSettlements) && fundingSettlements.length > 0 && fundingSettlements.every(item => Number.isFinite(item.markPrice) && Number.isSafeInteger(item.markCandleTimestamp)) && BACKTEST_FUNDING_INTERVAL_HOURS.includes(fundingIntervalHours as BacktestFundingIntervalHours) && exchangeExecution !== undefined
          : false;
}

export function backtestExchangeExecutionFromManifest(manifest: BacktestExperimentManifest | null | undefined, markCandles: unknown): BacktestExchangeExecution | undefined {
  if (manifest?.schemaVersion !== 4 || !Array.isArray(markCandles) || !manifest.dataset.contractSpecification || !manifest.dataset.positionTiers) return undefined;
  return { contractSpecification: manifest.dataset.contractSpecification.specification, positionTiers: manifest.dataset.positionTiers.tiers, markCandles: markCandles as BacktestExchangeExecution["markCandles"], leverage: 1 };
}

export function reproduceBacktestMetrics(input: {
  engineVersion: string;
  symbol: string;
  interval: string;
  strategyKey: string;
  candles: MarketCandle[];
  capturedAt: number;
  trainMetrics: unknown;
  holdoutMetrics: unknown;
  fundingSettlements?: BacktestFundingSettlement[];
  fundingIntervalHours?: BacktestFundingIntervalHours;
  exchangeExecution?: BacktestExchangeExecution;
}): boolean | null {
  if (!supportsEngine(input.engineVersion, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution)
    || !Object.hasOwn(ALPHA_STRATEGIES, input.strategyKey)
    || !["1H", "4H", "1D"].includes(input.interval)) return null;

  try {
    const reproduced = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution);
    const requireFundingCost = input.engineVersion === BACKTEST_FUNDED_ENGINE_VERSION || input.engineVersion === BACKTEST_MARKED_ENGINE_VERSION;
    const requireExchangeModel = input.engineVersion === BACKTEST_EXCHANGE_ENGINE_VERSION;
    return backtestMetricsMatch(input.trainMetrics, reproduced.train, requireFundingCost || requireExchangeModel, requireExchangeModel)
      && backtestMetricsMatch(input.holdoutMetrics, reproduced.test, requireFundingCost || requireExchangeModel, requireExchangeModel);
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
  fundingSettlements?: BacktestFundingSettlement[];
  fundingIntervalHours?: BacktestFundingIntervalHours;
  exchangeExecution?: BacktestExchangeExecution;
}): boolean | null {
  if (input.ledger == null) return null;
  if (!supportsEngine(input.engineVersion, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution) || !["1H", "4H", "1D"].includes(input.interval)) return null;
  const ledger = parseBacktestVariantLedger(input.ledger);
  if (!ledger) return false;
  if (ledger.selectedStrategyKey !== input.selectedStrategyKey) return false;

  try {
    return ledger.variants.every((variant, index) => {
      const result = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, BACKTEST_VARIANT_KEYS[index], input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution);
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
  fundingSettlements?: BacktestFundingSettlement[];
  fundingIntervalHours?: BacktestFundingIntervalHours;
  exchangeExecution?: BacktestExchangeExecution;
}): boolean | null {
  if (input.baselines == null) return null;
  if (!supportsEngine(input.engineVersion, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution)
    || !Object.hasOwn(ALPHA_STRATEGIES, input.strategyKey)
    || !["1H", "4H", "1D"].includes(input.interval)) return null;

  try {
    const result = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution);
    const reproduced = runBacktestReferenceBaselines(input.candles, result.splitIndex, input.candles.length, input.fundingSettlements, input.fundingIntervalHours, input.capturedAt, input.exchangeExecution);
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
  fundingSettlements?: BacktestFundingSettlement[];
  fundingIntervalHours?: BacktestFundingIntervalHours;
  exchangeExecution?: BacktestExchangeExecution;
}): { walkForward: boolean | null; costSensitivity: boolean | null; momentum: boolean | null; randomEntry: boolean | null } {
  const states = { walkForward: null, costSensitivity: null, momentum: null, randomEntry: null } as { walkForward: boolean | null; costSensitivity: boolean | null; momentum: boolean | null; randomEntry: boolean | null };
  if (!supportsEngine(input.engineVersion, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution)
    || !Object.hasOwn(ALPHA_STRATEGIES, input.strategyKey)
    || !["1H", "4H", "1D"].includes(input.interval)) return states;
  if (input.walkForward == null && input.costSensitivity == null && input.momentum == null && input.randomEntry == null) return states;

  let primary;
  try {
    primary = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution);
  } catch {
    return {
      walkForward: input.walkForward == null ? null : false,
      costSensitivity: input.costSensitivity == null ? null : false,
      momentum: input.momentum == null ? null : false,
      randomEntry: input.randomEntry == null ? null : false,
    };
  }

  if (input.walkForward != null) {
    try { states.walkForward = backtestWalkForwardMatches(input.walkForward, runWalkForward(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution), input.engineVersion !== BACKTEST_ENGINE_VERSION, input.engineVersion === BACKTEST_EXCHANGE_ENGINE_VERSION); }
    catch { states.walkForward = false; }
  }
  if (input.costSensitivity != null) {
    try { states.costSensitivity = backtestCostSensitivityMatches(input.costSensitivity, runCostSensitivity(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, input.strategyKey as StrategyKey, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution)); }
    catch { states.costSensitivity = false; }
  }
  if (input.momentum != null) {
    try {
      const result = runBacktest(input.symbol, input.interval as CandleInterval, input.candles, input.capturedAt, "channel_breakout_v1", input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution);
      states.momentum = backtestMomentumBaselineMatches(input.momentum, { strategyKey: "channel_breakout_v1", returnPct: result.test.totalReturnPct, maxDrawdownPct: result.test.maxDrawdownPct, trades: result.test.trades });
    } catch { states.momentum = false; }
  }
  if (input.randomEntry != null) {
    try {
      const placebo = runRandomEntryPlacebo(input.candles, input.interval as CandleInterval, input.capturedAt, input.strategyKey as StrategyKey, primary.test.totalReturnPct, 100, input.fundingSettlements, input.fundingIntervalHours, input.exchangeExecution);
      states.randomEntry = backtestRandomEntryPlaceboMatches(input.randomEntry, placebo);
    } catch { states.randomEntry = false; }
  }
  return states;
}
