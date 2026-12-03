import type { CandleInterval, MarketCandle } from "@/lib/bitget-market";

const INTERVAL_MS: Record<CandleInterval, number> = {
  "15m": 15 * 60 * 1000,
  "1H": 60 * 60 * 1000,
  "4H": 4 * 60 * 60 * 1000,
  "1D": 24 * 60 * 60 * 1000,
};

export type BacktestCandleSpacing = {
  intervalMs: number;
  candleCount: number;
  adjacentPairs: number;
  onIntervalPairs: number;
  longerSpacings: number;
  shorterSpacings: number;
  largestLongerSpacing: { fromTimestamp: number; toTimestamp: number; elapsedMs: number } | null;
};

export function summarizeBacktestCandleSpacing(candles: MarketCandle[], interval: CandleInterval): BacktestCandleSpacing {
  const timestamps = candles.map(candle => candle.timestamp);
  if (timestamps.some(timestamp => !Number.isSafeInteger(timestamp) || timestamp <= 0)) {
    throw new Error("Candle spacing requires positive, integer UTC timestamps.");
  }
  timestamps.sort((left, right) => left - right);

  const intervalMs = INTERVAL_MS[interval];
  let onIntervalPairs = 0;
  let longerSpacings = 0;
  let shorterSpacings = 0;
  let largestLongerSpacing: BacktestCandleSpacing["largestLongerSpacing"] = null;

  for (let index = 1; index < timestamps.length; index += 1) {
    const fromTimestamp = timestamps[index - 1];
    const toTimestamp = timestamps[index];
    const elapsedMs = toTimestamp - fromTimestamp;
    if (elapsedMs === intervalMs) onIntervalPairs += 1;
    else if (elapsedMs < intervalMs) shorterSpacings += 1;
    else {
      longerSpacings += 1;
      if (!largestLongerSpacing || elapsedMs > largestLongerSpacing.elapsedMs) {
        largestLongerSpacing = { fromTimestamp, toTimestamp, elapsedMs };
      }
    }
  }

  return {
    intervalMs,
    candleCount: candles.length,
    adjacentPairs: Math.max(0, candles.length - 1),
    onIntervalPairs,
    longerSpacings,
    shorterSpacings,
    largestLongerSpacing,
  };
}
