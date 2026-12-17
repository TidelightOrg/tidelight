import { describeInstrumentFreshness, MARKET_QUOTE_STALE_AFTER_MS } from "./instrument-identity.ts";

const MAX_PROVIDER_CLOCK_SKEW_MS = 5_000;
const FIRST_MODERN_MILLISECOND_EPOCH = 1_000_000_000_000;
const LAST_MODERN_MILLISECOND_EPOCH = 9_999_999_999_999;

const statisticFields = ["open24h", "change24h", "high24h", "low24h", "volume24h", "turnover24h"] as const;
type SpotTicker = Record<typeof statisticFields[number], number | null> & { lastPrice: number; providerTimestamp: number | null };
type SpotCandidate = Omit<SpotTicker, "lastPrice"> & { lastPrice: number | null; priceKey: string | null };

function decimal(value: unknown, min: number, max = Number.MAX_VALUE): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || value.length > 96 || value.trim() !== value || !/^-?\d+(?:\.\d+)?$/.test(value))) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? (number === 0 ? 0 : number) : null;
}

function price(value: unknown): number | null {
  const number = decimal(value, 0);
  return number !== null && number > 0 ? number : null;
}

function decimalIdentity(value: string | number): string {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  const digits = (whole + fraction).replace(/^0+/, "");
  const significant = digits.replace(/0+$/, "");
  return `${significant}e${Number(exponent) - fraction.length + digits.length - significant.length}`;
}

function epochMs(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || value.length !== 13 || !/^\d{13}$/.test(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= FIRST_MODERN_MILLISECOND_EPOCH && number <= LAST_MODERN_MILLISECOND_EPOCH ? number : null;
}

function isCanonicalPair(value: unknown): value is string {
  return typeof value === "string" && value.trim() === value && /^[A-Z0-9][A-Z0-9._-]{1,63}$/.test(value);
}

export function selectBitgetSpotTickers(
  rows: unknown,
  responseTime: unknown,
  receivedAt: number,
): ReadonlyMap<string, SpotTicker> {
  if (!Array.isArray(rows) || rows.length > 16_000) throw new Error("Bitget SPOT ticker response is not a bounded data array.");
  const envelopeTime = epochMs(responseTime);
  const latestPlausibleTime = envelopeTime === null || envelopeTime > receivedAt + MAX_PROVIDER_CLOCK_SKEW_MS
    ? null : Math.min(envelopeTime, receivedAt) + MAX_PROVIDER_CLOCK_SKEW_MS;
  const selected = new Map<string, SpotCandidate>();
  for (const value of rows) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const row = value as Record<string, unknown>;
    if (row.category !== "SPOT" || !isCanonicalPair(row.symbol)) continue;
    const timestamp = epochMs(row.ts);
    const lastPrice = price(row.lastPrice);
    const candidate: SpotCandidate = {
      providerTimestamp: timestamp !== null && latestPlausibleTime !== null && timestamp <= latestPlausibleTime ? timestamp : null,
      lastPrice,
      priceKey: lastPrice === null ? null : decimalIdentity(row.lastPrice as string | number),
      open24h: price(row.openPrice24h),
      change24h: decimal(row.price24hPcnt, -1, Number.MAX_VALUE / 100),
      high24h: price(row.highPrice24h),
      low24h: price(row.lowPrice24h),
      volume24h: decimal(row.volume24h, 0),
      turnover24h: decimal(row.turnover24h, 0),
    };
    const existing = selected.get(row.symbol);
    const time = candidate.providerTimestamp ?? 0;
    if (!existing || time > (existing.providerTimestamp ?? 0)) {
      selected.set(row.symbol, candidate);
      continue;
    }
    if (time !== (existing.providerTimestamp ?? 0)) continue;
    if (existing.priceKey !== candidate.priceKey) {
      existing.lastPrice = null;
      existing.priceKey = null;
    }
    for (const field of statisticFields) if (existing[field] !== candidate[field]) existing[field] = null;
  }
  const quotes = new Map<string, SpotTicker>();
  for (const [symbol, { priceKey, lastPrice, ...quote }] of selected) {
    if (priceKey !== null && lastPrice !== null) quotes.set(symbol, { ...quote, lastPrice });
  }
  return quotes;
}

export function countFreshBitgetRealityQuotes(
  assets: readonly { symbol: string; isReality: boolean; lastPrice: number; providerTimestamp: number | null }[],
  evaluatedAtMs: number,
  staleAfterMs = MARKET_QUOTE_STALE_AFTER_MS,
): number {
  const symbols = new Set<string>();
  for (const asset of assets) {
    if (asset.isReality && Number.isFinite(asset.lastPrice) && asset.lastPrice > 0
      && describeInstrumentFreshness({ providerTimestampMs: asset.providerTimestamp, evaluatedAtMs, staleAfterMs }).status === "fresh") {
      symbols.add(asset.symbol);
    }
  }
  return symbols.size;
}
