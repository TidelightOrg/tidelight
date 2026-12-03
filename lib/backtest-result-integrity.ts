import type { BacktestMetrics, BacktestReferenceBaselines, RandomEntryPlacebo, WalkForwardResult } from "@/lib/backtest";

const REQUIRED_NUMBERS = ["totalReturnPct", "buyAndHoldReturnPct", "maxDrawdownPct", "endingEquity"] as const;
const NULLABLE_NUMBERS = ["sharpeRatio", "sortinoRatio", "winRatePct"] as const;
const ADDITIVE_NUMBERS = ["exposurePct", "grossTurnoverPct", "fundingCost", "exchangeFees", "modelledSlippageCost"] as const;

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function sameNumber(left: unknown, right: unknown) {
  if (typeof left !== "number" || typeof right !== "number" || !Number.isFinite(left) || !Number.isFinite(right)) return false;
  return Math.abs(left - right) <= 1e-12 * Math.max(1, Math.abs(left), Math.abs(right));
}

function sameNullableNumber(left: unknown, right: unknown) {
  return left === null || right === null ? left === right : sameNumber(left, right);
}

function sameRows(left: unknown, right: unknown, keys: readonly string[]) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || left.length > 1000) return false;
  return left.every((leftItem, index) => {
    const a = object(leftItem);
    const b = object(right[index]);
    return Boolean(a && b && keys.every(key => key.endsWith("At") || key === "timestamp" ? a[key] === b[key] : sameNumber(a[key], b[key])));
  });
}

export function backtestMetricsMatch(saved: unknown, reproduced: BacktestMetrics, requireFundingCost = false, requireExchangeModel = false): boolean {
  const original = object(saved);
  if (!original) return false;
  if (!REQUIRED_NUMBERS.every(key => sameNumber(original[key], reproduced[key]))) return false;
  if (!NULLABLE_NUMBERS.every(key => sameNullableNumber(original[key], reproduced[key]))) return false;
  if (requireFundingCost && !sameNumber(original.fundingCost, reproduced.fundingCost)) return false;
  if (requireExchangeModel && (!sameNumber(original.exchangeFees, reproduced.exchangeFees) || !sameNumber(original.modelledSlippageCost, reproduced.modelledSlippageCost) || original.liquidationCount !== reproduced.liquidationCount || original.rejectedEntryCount !== reproduced.rejectedEntryCount)) return false;
  if (!ADDITIVE_NUMBERS.every(key => original[key] === undefined || sameNumber(original[key], reproduced[key]))) return false;
  if (!Number.isSafeInteger(original.trades) || original.trades !== reproduced.trades) return false;
  if (!Number.isSafeInteger(original.candles) || original.candles !== reproduced.candles) return false;
  const tradeKeys = requireExchangeModel ? ["entryTime", "exitTime", "entryPrice", "exitPrice", "returnPct", "quantity", "entryFee", "exitFee"] : ["entryTime", "exitTime", "entryPrice", "exitPrice", "returnPct"];
  if (requireExchangeModel && (!Array.isArray(original.tradeLog) || original.tradeLog.some((item, index) => !["signal", "end_of_window", "liquidation"].includes(String(object(item)?.exitReason)) || object(item)?.exitReason !== reproduced.tradeLog[index]?.exitReason))) return false;
  return sameRows(original.tradeLog, reproduced.tradeLog, tradeKeys)
    && sameRows(original.equityCurve, reproduced.equityCurve, ["timestamp", "equity"]);
}

export function backtestVariantMetricsMatch(saved: unknown, reproduced: BacktestMetrics): boolean {
  const original = object(saved);
  if (!original) return false;
  return sameNumber(original.totalReturnPct, reproduced.totalReturnPct)
    && sameNumber(original.maxDrawdownPct, reproduced.maxDrawdownPct)
    && sameNullableNumber(original.sharpeRatio, reproduced.sharpeRatio)
    && Number.isSafeInteger(original.trades)
    && original.trades === reproduced.trades
    && sameNullableNumber(original.winRatePct, reproduced.winRatePct);
}

function referenceBaselineMatches(saved: unknown, reproduced: BacktestReferenceBaselines["cash"] | BacktestReferenceBaselines["fixedExposure"]): boolean {
  const original = object(saved);
  return Boolean(original
    && original.version === reproduced.version
    && original.allocationPct === reproduced.allocationPct
    && sameNumber(original.returnPct, reproduced.returnPct)
    && sameNumber(original.maxDrawdownPct, reproduced.maxDrawdownPct)
    && sameNumber(original.endingEquity, reproduced.endingEquity)
    && sameNumber(original.grossTurnoverPct, reproduced.grossTurnoverPct));
}

export function backtestReferenceBaselinesMatch(saved: unknown, reproduced: BacktestReferenceBaselines): boolean {
  const original = object(saved);
  return Boolean(original
    && referenceBaselineMatches(original.cash, reproduced.cash)
    && referenceBaselineMatches(original.fixedExposure, reproduced.fixedExposure));
}

export function backtestWalkForwardMatches(saved: unknown, reproduced: WalkForwardResult, requireFundingCost = false, requireExchangeModel = false): boolean {
  const original = object(saved);
  if (!original || !Array.isArray(original.folds) || original.folds.length !== reproduced.folds.length
    || original.totalFolds !== reproduced.totalFolds || original.positiveFolds !== reproduced.positiveFolds
    || original.evaluationStart !== reproduced.evaluationStart || original.evaluationEnd !== reproduced.evaluationEnd
    || !sameNumber(original.meanReturnPct, reproduced.meanReturnPct)) return false;
  return original.folds.every((value, index) => {
    const fold = object(value);
    const expected = reproduced.folds[index];
    const metrics = fold ? object(fold.metrics) : null;
    return Boolean(fold && metrics
      && fold.index === expected.index
      && fold.trainStart === expected.trainStart
      && fold.testStart === expected.testStart
      && fold.testEnd === expected.testEnd
      && sameNumber(metrics.totalReturnPct, expected.metrics.totalReturnPct)
      && sameNumber(metrics.buyAndHoldReturnPct, expected.metrics.buyAndHoldReturnPct)
      && sameNumber(metrics.maxDrawdownPct, expected.metrics.maxDrawdownPct)
      && (!requireFundingCost || sameNumber(metrics.fundingCost, expected.metrics.fundingCost))
      && (!requireExchangeModel || sameNumber(metrics.exchangeFees, expected.metrics.exchangeFees) && sameNumber(metrics.modelledSlippageCost, expected.metrics.modelledSlippageCost) && metrics.liquidationCount === expected.metrics.liquidationCount && metrics.rejectedEntryCount === expected.metrics.rejectedEntryCount)
      && Number.isSafeInteger(metrics.trades)
      && metrics.trades === expected.metrics.trades);
  });
}

type CostSensitivity = Array<{ label: string; feeBpsPerSide: number; slippageBpsPerSide: number; returnPct: number }>;

export function backtestCostSensitivityMatches(saved: unknown, reproduced: CostSensitivity): boolean {
  if (!Array.isArray(saved) || saved.length !== reproduced.length) return false;
  return saved.every((value, index) => {
    const scenario = object(value);
    const expected = reproduced[index];
    return Boolean(scenario
      && scenario.label === expected.label
      && scenario.feeBpsPerSide === expected.feeBpsPerSide
      && scenario.slippageBpsPerSide === expected.slippageBpsPerSide
      && sameNumber(scenario.returnPct, expected.returnPct));
  });
}

export function backtestMomentumBaselineMatches(saved: unknown, reproduced: { strategyKey: "channel_breakout_v1"; returnPct: number; maxDrawdownPct: number; trades: number }): boolean {
  const original = object(saved);
  return Boolean(original
    && original.strategyKey === reproduced.strategyKey
    && sameNumber(original.returnPct, reproduced.returnPct)
    && sameNumber(original.maxDrawdownPct, reproduced.maxDrawdownPct)
    && Number.isSafeInteger(original.trades)
    && original.trades === reproduced.trades);
}

export function backtestRandomEntryPlaceboMatches(saved: unknown, reproduced: RandomEntryPlacebo): boolean {
  const original = object(saved);
  return Boolean(original
    && original.version === reproduced.version
    && original.initialState === reproduced.initialState
    && original.simulations === reproduced.simulations
    && original.seed === reproduced.seed
    && sameNumber(original.trainingEntryRatePerBar, reproduced.trainingEntryRatePerBar)
    && sameNumber(original.trainingExitRatePerBar, reproduced.trainingExitRatePerBar)
    && sameNumber(original.medianReturnPct, reproduced.medianReturnPct)
    && sameNumber(original.p05ReturnPct, reproduced.p05ReturnPct)
    && sameNumber(original.p95ReturnPct, reproduced.p95ReturnPct)
    && sameNumber(original.beatsStrategyPct, reproduced.beatsStrategyPct));
}
