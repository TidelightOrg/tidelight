import type { ExactMarketQuoteObservation } from "./exact-market-quote-comparison.ts";
import { isMarketInstrumentDescriptorV1, type MarketInstrumentDescriptorV1 } from "./market-instrument-schema.ts";
import { compareVenueLiquidity, type OrderBookLevel, type VenueOrderBookObservation } from "./market-liquidity-comparison.ts";

export type MappedTokenBook = VenueOrderBookObservation & {
  instrument: MarketInstrumentDescriptorV1;
  source: ExactMarketQuoteObservation["source"];
  sessionEvidence: ExactMarketQuoteObservation["sessionEvidence"];
  exactInstrumentMapping: ExactMarketQuoteObservation["exactInstrumentMapping"] & {
    instrumentId: string;
    observedAtMs: number;
    effectiveAtMs: number;
    expiresAtMs: number | null;
  };
  distributionEvidence: Omit<ExactMarketQuoteObservation["distributionEvidence"], "scope"> & {
    scope: "public_depth_comparison";
    instrumentId: string;
  };
};

type CoverageInput = {
  left: MappedTokenBook | null;
  right: MappedTokenBook | null;
  evaluatedAtMs: number;
  maxBookAgeMs: number;
  maxTimestampSkewMs: number;
  depthBandBps: number;
  targetBaseQuantity: number;
};

function sourceUrl(value: string) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function clock(value: number | null): value is number {
  return Number.isSafeInteger(value) && value !== null && value > 0;
}

function current(evidence: Pick<MappedTokenBook["exactInstrumentMapping"], "observedAtMs" | "effectiveAtMs" | "expiresAtMs">,
  providerTime: number, evaluatedAtMs: number) {
  return clock(evidence.observedAtMs) && evidence.observedAtMs <= evaluatedAtMs
    && clock(evidence.effectiveAtMs) && evidence.effectiveAtMs <= providerTime
    && (evidence.expiresAtMs === null || (clock(evidence.expiresAtMs) && evidence.expiresAtMs > evaluatedAtMs));
}

function blocker(book: MappedTokenBook, evaluatedAtMs: number) {
  const { instrument, underlying, providerTimestampMs: time, sessionEvidence: session,
    exactInstrumentMapping: mapping, distributionEvidence: rights, source } = book;
  if (!clock(time) || !clock(book.observedAtMs) || time > book.observedAtMs || book.observedAtMs > evaluatedAtMs) {
    return "inconsistent_clocks";
  }
  if (!isMarketInstrumentDescriptorV1(instrument) || !underlying || underlying.verified !== true
    || !Array.isArray(underlying.evidenceUrls) || !Array.from(underlying.evidenceUrls).every(sourceUrl)
    || !instrument.underlying || instrument.underlying.assetId !== underlying.assetId
    || !["equity", "etf"].includes(instrument.underlying.assetClass)
    || !["stock_token", "reality_token"].includes(instrument.instrumentType)
    || !["online", "trading", "active"].includes(instrument.venueStatus?.toLowerCase() ?? "")
    || instrument.contract !== null || instrument.venueId !== book.venueId || instrument.venueProductId !== book.venueProductId
    || instrument.priceUnit !== book.quoteCurrency || instrument.quoteCurrency !== book.quoteCurrency
    || instrument.baseUnit !== book.baseUnit || instrument.riskFlags.some(flag => flag === "underlying_unverified" || flag === "session_unverified")
    || instrument.evidence.some(item => !sourceUrl(item.sourceUrl) || Date.parse(item.observedAt) > evaluatedAtMs
      || (item.effectiveAt !== null && Date.parse(item.effectiveAt) > time)
      || (item.providerTimestamp !== null && Date.parse(item.providerTimestamp) > evaluatedAtMs))
    || !mapping || mapping.verified !== true || mapping.instrumentId !== instrument.id
    || typeof mapping.canonicalInstrumentId !== "string" || !mapping.canonicalInstrumentId.trim()
    || mapping.canonicalInstrumentId.trim() !== mapping.canonicalInstrumentId
    || mapping.canonicalInstrumentId === underlying.assetId || !current(mapping, time, evaluatedAtMs)
    || !Array.isArray(mapping.evidenceUrls) || !mapping.evidenceUrls.length || !Array.from(mapping.evidenceUrls).every(sourceUrl)) {
    return "unverified_token";
  }
  if (!session || session.venueId !== book.venueId || session.phase !== book.session
    || !["regular", "extended", "overnight"].includes(book.session) || !sourceUrl(session.sourceUrl)
    || !clock(session.observedAtMs) || session.observedAtMs > evaluatedAtMs
    || !clock(session.effectiveFromMs) || session.effectiveFromMs > time
    || !clock(session.effectiveUntilMs) || session.effectiveUntilMs <= evaluatedAtMs) {
    return "session_unverified";
  }
  if (!source || !sourceUrl(source.url) || typeof source.id !== "string" || !source.id.trim()
    || !rights || rights.scope !== "public_depth_comparison" || rights.instrumentId !== instrument.id
    || rights.canonicalInstrumentId !== mapping.canonicalInstrumentId || rights.sourceId !== source.id
    || !sourceUrl(rights.termsUrl) || !current(rights, time, evaluatedAtMs)) return "source_permission_not_cleared";
  return null;
}

function fixed(value: number) {
  if (!Number.isFinite(value) || value < 1e-18 || value >= 1e18) return null;
  const [digits, exponent = "0"] = value.toString().split("e");
  const [whole, fraction = ""] = digits.split(".");
  const zeros = 18 + Number(exponent) - fraction.length;
  return zeros < 0 ? null : BigInt(whole + fraction + "0".repeat(zeros));
}

function decimal(value: bigint) {
  const digits = value.toString().padStart(19, "0");
  const fraction = digits.slice(-18).replace(/0+$/, "");
  return digits.slice(0, -18) + (fraction ? "." + fraction : "");
}

function inBand(levels: OrderBookLevel[], boundary: bigint, bid: boolean) {
  let total = BigInt(0);
  for (const level of levels) {
    const price = fixed(level.price);
    const quantity = fixed(level.quantity);
    if (price === null || quantity === null) return null;
    const scaled = price * BigInt(20_000);
    if (bid ? scaled >= boundary : scaled <= boundary) total += quantity;
  }
  return total;
}

function coverage(book: MappedTokenBook, target: bigint, band: number) {
  const bid = fixed(book.bids[0].price);
  const ask = fixed(book.asks[0].price);
  if (bid === null || ask === null) return null;
  const bids = inBand(book.bids, (bid + ask) * BigInt(10_000 - band), true);
  const asks = inBand(book.asks, (bid + ask) * BigInt(10_000 + band), false);
  if (bids === null || asks === null) return null;
  const smaller = bids < asks ? bids : asks;
  return {
    instrumentId: book.instrument.id, venueId: book.venueId, venueProductId: book.venueProductId,
    sourceId: book.source.id, sourceUrl: book.source.url, termsUrl: book.distributionEvidence.termsUrl,
    mappingEvidenceUrls: [...book.exactInstrumentMapping.evidenceUrls], sessionSourceUrl: book.sessionEvidence.sourceUrl,
    providerTimestampMs: book.providerTimestampMs, observedAtMs: book.observedAtMs,
    bidBaseQuantity: decimal(bids), askBaseQuantity: decimal(asks),
    twoSidedCoveragePct: smaller >= target ? 100 : Number(smaller * BigInt(10_000) / target) / 100,
  };
}

export function compareDisplayedTokenCoverage(input: CoverageInput) {
  const { left, right, evaluatedAtMs, targetBaseQuantity, depthBandBps } = input;
  const target = fixed(targetBaseQuantity);
  if (!left || !right || !clock(evaluatedAtMs) || !target || !Number.isSafeInteger(depthBandBps)
    || depthBandBps < 1 || depthBandBps >= 10_000 || !Number.isSafeInteger(input.maxBookAgeMs)
    || !Number.isSafeInteger(input.maxTimestampSkewMs)) return { status: "unavailable", reason: "invalid_inputs" } as const;
  const reason = blocker(left, evaluatedAtMs) ?? blocker(right, evaluatedAtMs);
  if (reason) return { status: "unavailable", reason } as const;
  if (left.exactInstrumentMapping.canonicalInstrumentId !== right.exactInstrumentMapping.canonicalInstrumentId
    || left.instrument.instrumentType !== right.instrument.instrumentType || left.baseUnit !== right.baseUnit
    || left.quoteCurrency !== right.quoteCurrency || left.instrument.underlying?.assetClass !== right.instrument.underlying?.assetClass) {
    return { status: "unavailable", reason: "different_instrument" } as const;
  }
  const checked = compareVenueLiquidity({ ...input, left, right });
  if (checked.status !== "available") return checked;
  const a = coverage(left, target, depthBandBps);
  const b = coverage(right, target, depthBandBps);
  if (!a || !b) return { status: "unavailable", reason: "unsupported_precision" } as const;
  return {
    status: "available", canonicalInstrumentId: left.exactInstrumentMapping.canonicalInstrumentId,
    session: left.session, instrumentType: left.instrument.instrumentType, quoteCurrency: left.quoteCurrency, baseUnit: left.baseUnit,
    evaluatedAtMs, timestampSkewMs: checked.timestampSkewMs, targetBaseQuantity, depthBandBps,
    left: a, right: b,
  } as const;
}
