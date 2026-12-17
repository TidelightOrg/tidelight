import {
  applySplitAdjustmentsToHistory,
  canonicalCorporateActionJson,
  validateCorporateActionEvent,
  type CorporateActionEvent,
  type CorporateActionSource,
  type SplitAdjustedHistory,
} from "./corporate-action-history.ts";
import type { MarketCandle } from "./bitget-market.ts";

const cashVenues = new Set(["XNAS", "XNYS", "ARCX", "XASE", "BATS", "BATY", "EDGA", "EDGX", "IEXG", "MEMX"]);
const maximumCandles = 8_000;
const cashVenueTimeZone = "America/New_York";
const cashVenueClock = new Intl.DateTimeFormat("en-GB", { timeZone: cashVenueTimeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
export const CORPORATE_ACTION_REPLAY_INPUT_MAX_BYTES = 2_000_000;
export const CORPORATE_ACTION_REPLAY_SCHEMA = "tidelight.corporate-action-replay/v1";

type ReplayHistoryEvidence = {
  priceBasis: "unadjusted" | "provider_adjusted" | "unknown";
  sourceUrl: string;
  retrievedAt: string;
  intervalMs: number;
  currency: string;
};
type ReplayInstrument = { assetId: string; ticker: string; venue: string; unitBasis: "share_equivalent" };
type ReplayBundle = {
  schema: typeof CORPORATE_ACTION_REPLAY_SCHEMA;
  instrument: ReplayInstrument;
  history: ReplayHistoryEvidence;
  asOf: string;
  candles: MarketCandle[];
  events: CorporateActionEvent[];
};

type ReplayEvent = {
  actionId: string;
  kind: CorporateActionEvent["kind"];
  effectiveAtMs: number | null;
  date: string | null;
  ratio: { newShares: number; oldShares: number } | null;
  source: CorporateActionSource;
  outcome: "applied" | "skipped";
  reason: string;
};
export type CorporateActionReplayResult = {
  inputProvenance: "supplied_not_independently_verified";
  status: SplitAdjustedHistory["status"];
  asOf: string;
  instrument: ReplayInstrument;
  history: ReplayHistoryEvidence;
  originalCandles: MarketCandle[];
  candles: MarketCandle[];
  affectedCandles: number;
  events: ReplayEvent[];
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function verifiedClockShape(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}T\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString() === value;
}

function safeSourceURL(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 500 || value.trim() !== value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /^https:\/\//i.test(value) && !/[?#]/.test(value)
      && !url.username && !url.password && !url.port
      && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(url.hostname)
      && !/\.(?:local|internal|localhost)$/i.test(url.hostname);
  } catch { return false; }
}

function usableSource(value: CorporateActionEvent["source"], cutoff: number) {
  return value.organization.length <= 160 && (value.recordId === null || /^[A-Za-z0-9._:/-]{1,120}$/.test(value.recordId))
    && safeSourceURL(value.url) && verifiedClockShape(value.retrievedAt) && Date.parse(value.retrievedAt) <= cutoff
    && (value.publishedAt === null || (verifiedClockShape(value.publishedAt) && Date.parse(value.publishedAt) <= Date.parse(value.retrievedAt)));
}

function projectSource(source: CorporateActionSource): CorporateActionSource {
  return { organization: source.organization, url: new URL(source.url).href, recordId: source.recordId,
    publishedAt: source.publishedAt, retrievedAt: source.retrievedAt, contentSha256: source.contentSha256.toLowerCase() };
}

function loadBundle(input: unknown, nowMs: number): ReplayBundle {
  const source = record(input);
  const instrument = record(source?.instrument), history = record(source?.history);
  if (source?.schema !== CORPORATE_ACTION_REPLAY_SCHEMA || !instrument || !history) throw new Error("Use the Replay Lab JSON template for this file.");
  if (typeof instrument.assetId !== "string" || !/^isin:[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(instrument.assetId)
      || typeof instrument.ticker !== "string" || !/^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(instrument.ticker)
      || typeof instrument.venue !== "string" || !cashVenues.has(instrument.venue) || instrument.unitBasis !== "share_equivalent") {
    throw new Error("The replay needs a named cash exchange, an ISIN and share-equivalent units.");
  }
  if (!verifiedClockShape(source.asOf) || !Number.isFinite(nowMs) || Date.parse(source.asOf) > nowMs) {
    throw new Error("Use an explicit historical UTC cutoff.");
  }
  const cutoff = Date.parse(source.asOf);
  const intervalMs = history.intervalMs;
  if (typeof intervalMs !== "number" || !Number.isSafeInteger(intervalMs) || intervalMs < 60_000 || intervalMs > 86_400_000
      || typeof history.currency !== "string" || !/^[A-Z]{3}$/.test(history.currency)
      || (history.priceBasis !== "unadjusted" && history.priceBasis !== "provider_adjusted" && history.priceBasis !== "unknown")) {
    throw new Error("Choose one candle interval, currency and sourced price basis for this replay.");
  }
  if (!safeSourceURL(history.sourceUrl) || !verifiedClockShape(history.retrievedAt) || Date.parse(history.retrievedAt) > cutoff) {
    throw new Error("Use a public HTTPS history URL without a query or fragment and a UTC retrieval clock at or before the cutoff.");
  }

  if (!Array.isArray(source.candles) || source.candles.length < 2 || source.candles.length > maximumCandles) {
    throw new Error("Import between 2 and 8,000 complete candles.");
  }
  let previousEnd = 0;
  const candles: MarketCandle[] = source.candles.map(value => {
    const candle = record(value);
    if (!candle) throw new Error("Every candle must have complete OHLC, volume and turnover fields.");
    const { timestamp, open, high, low, close, volume, turnover } = candle;
    if (typeof timestamp !== "number" || !Number.isSafeInteger(timestamp) || timestamp <= 0 || timestamp + intervalMs > cutoff
        || timestamp + intervalMs > Date.parse(history.retrievedAt as string) || timestamp < previousEnd) {
      throw new Error("Candle intervals overlap, are out of order, or end after the data or replay cutoff.");
    }
    if (typeof open !== "number" || typeof high !== "number" || typeof low !== "number" || typeof close !== "number"
        || (volume !== null && typeof volume !== "number") || (turnover !== null && typeof turnover !== "number")) {
      throw new Error("Every candle must have numeric OHLC, plus numeric or null volume and turnover.");
    }
    previousEnd = timestamp + intervalMs;
    return { timestamp, open, high, low, close, volume, turnover };
  });

  if (!Array.isArray(source.events) || !source.events.length || source.events.length > 16) throw new Error("Import 1 to 16 corporate action records.");
  const seenIds = new Set<string>(), seenSplitDates = new Set<string>(), seenSplitRecords = new Set<string>();
  const events = source.events.map((value: unknown) => {
    const event = validateCorporateActionEvent(value);
    if (event.underlyingAssetId !== instrument.assetId || event.venue !== instrument.venue || event.underlyingTicker !== instrument.ticker
        || event.nativeInstrumentId !== instrument.ticker || event.product !== "cash_equity") {
      throw new Error("Every event must match the same cash instrument, native ticker, ISIN and venue.");
    }
    if (!usableSource(event.source, cutoff) || (event.effectiveTimeEvidence && !usableSource(event.effectiveTimeEvidence, cutoff))
        || (event.effectiveAtMs !== null && event.effectiveAtMs > cutoff)) {
      throw new Error("Event source clocks or effective times fall outside the replay cutoff, or the source URL is unsafe.");
    }
    const actionId = event.actionId;
    if (!/^[A-Za-z0-9._:-]{1,120}$/.test(actionId) || seenIds.has(actionId)) throw new Error("Corporate action record IDs must be unique and use plain identifying characters.");
    seenIds.add(event.actionId);
    if (event.effectiveTimeZone !== null && event.effectiveTimeZone !== cashVenueTimeZone) {
      throw new Error("The supported US cash venues use America/New_York for the effective date and time.");
    }
    if (event.effectiveTimeBasis === "venue_session_rule") {
      throw new Error("The replay needs an exact sourced effective time; it does not derive times from session rules.");
    }
    if (event.effectiveAtMs !== null && event.effectiveSession === "regular_open"
      && (event.effectiveAtMs % 1000 !== 0 || cashVenueClock.format(event.effectiveAtMs) !== "09:30:00")) {
      throw new Error("A regular-open split time must be 09:30:00 in America/New_York.");
    }
    const projected = { actionId, underlyingAssetId: event.underlyingAssetId, underlyingTicker: event.underlyingTicker,
      venue: event.venue, product: event.product, nativeInstrumentId: event.nativeInstrumentId, effectiveDate: event.effectiveDate,
      effectiveAtMs: event.effectiveAtMs, effectiveTimeZone: event.effectiveTimeZone, effectiveSession: event.effectiveSession,
      effectiveTimeBasis: event.effectiveTimeBasis, effectiveTimeEvidence: null, source: projectSource(event.source) };
    if (event.kind !== "cash_dividend") {
      if (event.ratio.newShares > 10_000 || event.ratio.oldShares > 10_000) throw new Error("The supplied split ratio is outside the supported range.");
      const date = event.effectiveDate ?? "unknown";
      const sourceId = projected.source.recordId;
      const documentedRecord = sourceId === null ? null : `${new URL(projected.source.url).origin}/${sourceId}`;
      if (seenSplitDates.has(date) || (documentedRecord !== null && seenSplitRecords.has(documentedRecord))) {
        throw new Error("The file contains duplicate or contradictory split terms for a venue date or source record.");
      }
      seenSplitDates.add(date);
      if (documentedRecord !== null) seenSplitRecords.add(documentedRecord);
      return { ...projected, kind: event.kind, ratio: { newShares: event.ratio.newShares, oldShares: event.ratio.oldShares } };
    }
    const { amountPerShare, currency, exDate } = event.dividend;
    if (amountPerShare.length > 40 || !Number.isFinite(Number(amountPerShare))) throw new Error("The supplied dividend is outside the supported numeric range.");
    return { ...projected, kind: event.kind, dividend: { amountPerShare, currency, exDate } };
  });
  return {
    schema: CORPORATE_ACTION_REPLAY_SCHEMA, asOf: source.asOf,
    instrument: { assetId: instrument.assetId, ticker: instrument.ticker, venue: instrument.venue, unitBasis: instrument.unitBasis },
    history: { intervalMs, currency: history.currency, priceBasis: history.priceBasis, sourceUrl: new URL(history.sourceUrl).href, retrievedAt: history.retrievedAt },
    candles, events,
  };
}

function replayBundle(bundle: ReplayBundle): CorporateActionReplayResult {
  const replay = applySplitAdjustmentsToHistory(bundle.candles, bundle.events, {
    underlyingAssetId: bundle.instrument.assetId,
    underlyingVenue: bundle.instrument.venue,
    intervalMs: bundle.history.intervalMs,
    candlePriceBasis: bundle.history.priceBasis,
    instrumentUnitBasis: bundle.instrument.unitBasis,
  });
  if (replay.candles.some(candle => ![candle.open, candle.high, candle.low, candle.close].every(n => Number.isFinite(n) && n > 0)
      || (candle.volume !== null && !Number.isFinite(candle.volume)))) throw new Error("The supplied prices or cumulative ratios exceed the replay's numeric range.");
  const byId = new Map(replay.audit.map(row => [row.actionId, row]));
  const events: ReplayEvent[] = bundle.events.map(event => {
    const audit = byId.get(event.actionId);
    return {
      actionId: event.actionId, kind: event.kind, date: event.effectiveDate, effectiveAtMs: event.effectiveAtMs,
      ratio: event.kind === "cash_dividend" ? null : { newShares: event.ratio.newShares, oldShares: event.ratio.oldShares },
      source: event.source,
      outcome: audit?.outcome ?? "skipped",
      reason: audit?.outcome === "applied" ? "split_adjusted_supplied_history_before_exact_effective_instant"
        : audit?.reason ?? "cash_dividend_is_not_a_split_adjustment_and_does_not_create_funding",
    };
  });
  return {
    inputProvenance: "supplied_not_independently_verified", asOf: bundle.asOf,
    status: replay.status, instrument: bundle.instrument, history: bundle.history,
    originalCandles: bundle.candles, candles: replay.candles,
    affectedCandles: replay.candles.filter((candle, i) => candle !== bundle.candles[i]).length,
    events,
  };
}

export function runCorporateActionReplay(input: unknown, nowMs = Date.now()): CorporateActionReplayResult {
  return replayBundle(loadBundle(input, nowMs));
}

async function localSha256(value: unknown) {
  const bytes = new TextEncoder().encode(canonicalCorporateActionJson(value));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), part => part.toString(16).padStart(2, "0")).join("");
}

export async function buildCorporateActionReplayProof(input: unknown, result: CorporateActionReplayResult) {
  const bundle = loadBundle(input, Date.now());
  const localRun = replayBundle(bundle);
  if (canonicalCorporateActionJson(localRun) !== canonicalCorporateActionJson(result)) throw new Error("The replay output does not match the supplied input.");
  const [inputSha256, outputSha256] = await Promise.all([localSha256(bundle), localSha256(localRun)]);
  return {
    schema: "tidelight.corporate-action-replay-proof/v1",
    inputSha256, outputSha256,
    inputProvenance: localRun.inputProvenance,
    inputFingerprintBasis: "canonical_validated_fields" as const,
    executionEligible: false as const, writesPerformed: 0 as const,
    note: "Local calculation only. Hashes identify the validated input fields and output, not an authenticated exchange result.",
    result: localRun,
  };
}

const exampleStart = Date.parse("2025-01-06T14:30:00.000Z");
const exampleInterval = 15 * 60 * 1000;
export const EXAMPLE_CORPORATE_ACTION_REPLAY: ReplayBundle = {
  schema: CORPORATE_ACTION_REPLAY_SCHEMA, asOf: "2025-01-06T18:00:00.000Z",
  instrument: { assetId: "isin:US0000000002", ticker: "EXAMPLE", venue: "XNAS", unitBasis: "share_equivalent" },
  history: { priceBasis: "unadjusted", intervalMs: exampleInterval, currency: "USD", sourceUrl: "https://example.com/split-replay/history", retrievedAt: "2025-01-06T17:00:00.000Z" },
  candles: [198, 202, 201, 204, 102, 104, 105, 106].map((close, index) => ({
    timestamp: exampleStart + index * exampleInterval, open: close - 1, high: close + 2, low: close - 2, close, volume: index < 4 ? 1_000 : 2_000, turnover: close * (index < 4 ? 1_000 : 2_000),
  })),
  events: [{
    actionId: "synthetic-2-for-1-example", kind: "split", underlyingAssetId: "isin:US0000000002", underlyingTicker: "EXAMPLE",
    venue: "XNAS", product: "cash_equity", nativeInstrumentId: "EXAMPLE", effectiveDate: "2025-01-06",
    effectiveAtMs: exampleStart + 4 * exampleInterval, effectiveSession: "intraday", effectiveTimeZone: "America/New_York",
    effectiveTimeBasis: "source_exact", effectiveTimeEvidence: null, ratio: { newShares: 2, oldShares: 1 },
    source: { organization: "Synthetic walkthrough", url: "https://example.com/split-replay/action", recordId: "synthetic-2-for-1",
      publishedAt: "2025-01-06T12:00:00.000Z", retrievedAt: "2025-01-06T17:00:00.000Z", contentSha256: "2".repeat(64) },
  }],
};
