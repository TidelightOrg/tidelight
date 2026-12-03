import { createHash } from "node:crypto";
import type { CandleInterval, MarketCandle, MarketFundingSettlement } from "@/lib/bitget-market";

export const BACKTEST_FUNDING_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
export const BACKTEST_FUNDING_MAX_GAP_MS = 8 * 60 * 60 * 1000;
export const BACKTEST_FUNDING_INTERVAL = "4H" as const;

export type BacktestFundingSettlement = MarketFundingSettlement;

export class BacktestFundingUnavailableError extends Error {
  readonly code = "funding_history_unavailable";

  constructor(message: string) {
    super(message);
    this.name = "BacktestFundingUnavailableError";
  }
}

export function fingerprintBacktestFunding(settlements: BacktestFundingSettlement[]) {
  return createHash("sha256").update(JSON.stringify(settlements.map(item => [item.timestamp, item.rate]))).digest("hex");
}

export function validateBacktestFundingSettlements(
  value: unknown,
  candles: MarketCandle[],
  interval: CandleInterval,
  capturedAt: number,
): value is BacktestFundingSettlement[] {
  if (interval !== BACKTEST_FUNDING_INTERVAL || !Array.isArray(value) || !value.length || value.length > 1000 || candles.length < 80) return false;
  const duration = 4 * 60 * 60 * 1000;
  const closeByTimestamp = new Map(candles.map(candle => [candle.timestamp + duration, candle.close]));
  const warmupStart = candles[50]?.timestamp + duration;
  const end = candles.at(-1)!.timestamp + duration;
  if (!Number.isSafeInteger(capturedAt) || capturedAt <= 0 || end > capturedAt || !Number.isSafeInteger(warmupStart) || end <= warmupStart || end - warmupStart > BACKTEST_FUNDING_MAX_AGE_MS) return false;
  const settlements = value as BacktestFundingSettlement[];
  let previous = 0;
  for (const item of settlements) {
    if (!item || typeof item !== "object" || !Number.isSafeInteger(item.timestamp) || item.timestamp <= previous || !Number.isFinite(item.rate) || Math.abs(item.rate) > 1 || !closeByTimestamp.has(item.timestamp)) return false;
    previous = item.timestamp;
  }
  const first = settlements[0].timestamp;
  const last = settlements.at(-1)!.timestamp;
  if (first < warmupStart || first - warmupStart > BACKTEST_FUNDING_MAX_GAP_MS || last > end || end - last > BACKTEST_FUNDING_MAX_GAP_MS) return false;
  for (let index = 1; index < settlements.length; index += 1) {
    const gap = settlements[index].timestamp - settlements[index - 1].timestamp;
    if (gap < duration || gap > BACKTEST_FUNDING_MAX_GAP_MS) return false;
  }
  return true;
}
