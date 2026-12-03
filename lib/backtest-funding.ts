import { createHash } from "node:crypto";
import type { CandleInterval, MarketCandle, MarketFundingSettlement } from "@/lib/bitget-market";

export const BACKTEST_FUNDING_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
export const BACKTEST_FUNDING_INTERVAL = "4H" as const;
export const BACKTEST_FUNDING_INTERVAL_HOURS = [4, 8] as const;
export type BacktestFundingIntervalHours = typeof BACKTEST_FUNDING_INTERVAL_HOURS[number];

export type BacktestFundingSettlement = MarketFundingSettlement & {
  markPrice?: number;
  markCandleTimestamp?: number;
};

export class BacktestFundingUnavailableError extends Error {
  readonly code = "funding_history_unavailable";

  constructor(message: string) {
    super(message);
    this.name = "BacktestFundingUnavailableError";
  }
}

export class BacktestInstrumentEvidenceUnavailableError extends Error {
  readonly code = "instrument_evidence_unavailable";

  constructor(message: string) {
    super(message);
    this.name = "BacktestInstrumentEvidenceUnavailableError";
  }
}

export function fingerprintBacktestFunding(settlements: BacktestFundingSettlement[]) {
  return createHash("sha256").update(JSON.stringify(settlements.map(item => [item.timestamp, item.rate]))).digest("hex");
}

export function fingerprintBacktestFundingMarks(settlements: BacktestFundingSettlement[]) {
  return createHash("sha256").update(JSON.stringify(settlements.map(item => [item.timestamp, item.markCandleTimestamp, item.markPrice]))).digest("hex");
}

export function fingerprintBacktestFundedSettlements(settlements: BacktestFundingSettlement[]) {
  return createHash("sha256").update(JSON.stringify(settlements.map(item => [item.timestamp, item.rate, item.markCandleTimestamp, item.markPrice]))).digest("hex");
}

export function validateBacktestFundingSettlements(
  value: unknown,
  candles: MarketCandle[],
  interval: CandleInterval,
  capturedAt: number,
  settlementIntervalHours: BacktestFundingIntervalHours | undefined,
  requireMarkPrices = false,
): value is BacktestFundingSettlement[] {
  if (settlementIntervalHours !== 4 && settlementIntervalHours !== 8) return false;
  if (interval !== BACKTEST_FUNDING_INTERVAL || !Array.isArray(value) || !value.length || value.length > 1000 || candles.length < 80) return false;
  const duration = 4 * 60 * 60 * 1000;
  const settlementDuration = settlementIntervalHours * 60 * 60 * 1000;
  const closeByTimestamp = new Map(candles.map(candle => [candle.timestamp + duration, candle.close]));
  const warmupStart = candles[50]?.timestamp + duration;
  const end = candles.at(-1)!.timestamp + duration;
  if (!Number.isSafeInteger(capturedAt) || capturedAt <= 0 || end > capturedAt || !Number.isSafeInteger(warmupStart) || end <= warmupStart || end - warmupStart > BACKTEST_FUNDING_MAX_AGE_MS) return false;
  const settlements = value as BacktestFundingSettlement[];
  const firstExpected = Math.ceil(warmupStart / settlementDuration) * settlementDuration;
  if (firstExpected > end) return false;
  const expectedCount = Math.floor((end - firstExpected) / settlementDuration) + 1;
  if (settlements.length !== expectedCount) return false;
  for (const [index, item] of settlements.entries()) {
    const expectedTimestamp = firstExpected + index * settlementDuration;
    if (!item || typeof item !== "object" || !Number.isSafeInteger(item.timestamp) || item.timestamp !== expectedTimestamp || !Number.isFinite(item.rate) || Math.abs(item.rate) > 1 || !closeByTimestamp.has(item.timestamp)) return false;
    const hasMarkPrice = Object.hasOwn(item, "markPrice") || Object.hasOwn(item, "markCandleTimestamp");
    if (requireMarkPrices && !hasMarkPrice) return false;
    if (hasMarkPrice && (!Number.isFinite(item.markPrice) || item.markPrice! <= 0 || !Number.isSafeInteger(item.markCandleTimestamp) || item.markCandleTimestamp !== item.timestamp - duration)) return false;
  }
  return true;
}
