import { createHash } from "node:crypto";
import type { MarketCandle } from "@/lib/bitget-market";

export const FUTURES_PAPER_MARKET_EVIDENCE_SOURCE = "https://api.bitget.com/api/v3/market/candles" as const;
const CANDLE_INTERVAL_MS = 4 * 60 * 60 * 1000;
const CANDLE_LIMIT = 90;

export type FuturesPaperMarketEvidence = {
  schemaVersion: 1;
  provider: "Bitget";
  source: typeof FUTURES_PAPER_MARKET_EVIDENCE_SOURCE;
  marketCategory: "USDT-FUTURES";
  symbol: string;
  interval: "4H";
  capturedAt: number;
  providerTimestamp: number | null;
  candles: Array<{
    timestamp: number;
    providerTimestamp: number | null;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number | null;
    turnover: number | null;
  }>;
};

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function digest(value: unknown) {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

export function createFuturesPaperMarketEvidence(input: {
  symbol: string;
  capturedAt: number;
  providerTimestamp: number | null;
  candles: MarketCandle[];
}) {
  const candles = input.candles.slice(-CANDLE_LIMIT).map(candle => ({
    timestamp: candle.timestamp,
    providerTimestamp: candle.providerTimestamp ?? null,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
    turnover: candle.turnover ?? null,
  }));
  const evidence: FuturesPaperMarketEvidence = {
    schemaVersion: 1,
    provider: "Bitget",
    source: FUTURES_PAPER_MARKET_EVIDENCE_SOURCE,
    marketCategory: "USDT-FUTURES",
    symbol: input.symbol,
    interval: "4H",
    capturedAt: input.capturedAt,
    providerTimestamp: input.providerTimestamp,
    candles,
  };
  if (!isValidEvidence(evidence)) throw new Error("The Bitget paper market capture is incomplete or invalid.");
  return { evidence, digest: digest(evidence) };
}

function exactKeys(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key));
}

function isPositiveTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isNullableTimestamp(value: unknown) {
  return value === null || isPositiveTimestamp(value);
}

function isNullableFiniteNonnegative(value: unknown) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
}

function isValidEvidence(value: unknown): value is FuturesPaperMarketEvidence {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const evidence = value as Record<string, unknown>;
  if (!exactKeys(evidence, ["schemaVersion", "provider", "source", "marketCategory", "symbol", "interval", "capturedAt", "providerTimestamp", "candles"])) return false;
  if (evidence.schemaVersion !== 1 || evidence.provider !== "Bitget" || evidence.source !== FUTURES_PAPER_MARKET_EVIDENCE_SOURCE
    || evidence.marketCategory !== "USDT-FUTURES" || evidence.interval !== "4H"
    || typeof evidence.symbol !== "string" || !/^[A-Z0-9]{3,24}$/.test(evidence.symbol)
    || !isPositiveTimestamp(evidence.capturedAt) || !isNullableTimestamp(evidence.providerTimestamp)
    || !Array.isArray(evidence.candles) || evidence.candles.length < 60 || evidence.candles.length > CANDLE_LIMIT) return false;

  let previousTimestamp = 0;
  for (const raw of evidence.candles) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    const candle = raw as Record<string, unknown>;
    if (!exactKeys(candle, ["timestamp", "providerTimestamp", "open", "high", "low", "close", "volume", "turnover"])
      || !isPositiveTimestamp(candle.timestamp) || candle.timestamp <= previousTimestamp
      || candle.timestamp + CANDLE_INTERVAL_MS > (evidence.capturedAt as number)
      || !isNullableTimestamp(candle.providerTimestamp)
      || candle.providerTimestamp !== evidence.providerTimestamp
      || ![candle.open, candle.high, candle.low, candle.close].every(price => typeof price === "number" && Number.isFinite(price) && price > 0)
      || !isNullableFiniteNonnegative(candle.volume) || !isNullableFiniteNonnegative(candle.turnover)) return false;
    if ((candle.high as number) < Math.max(candle.open as number, candle.close as number, candle.low as number)
      || (candle.low as number) > Math.min(candle.open as number, candle.close as number, candle.high as number)) return false;
    previousTimestamp = candle.timestamp as number;
  }
  return true;
}

export function verifyFuturesPaperMarketEvidence(value: unknown, expectedDigest: unknown): value is FuturesPaperMarketEvidence {
  if (typeof expectedDigest !== "string" || !/^[a-f0-9]{64}$/i.test(expectedDigest) || !isValidEvidence(value)) return false;
  try { return digest(value) === expectedDigest.toLowerCase(); }
  catch { return false; }
}
