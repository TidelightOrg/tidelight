import type { ExactMarketQuoteObservation } from "./exact-market-quote-comparison.ts";
import { isMarketInstrumentDescriptorV1, type MarketInstrumentDescriptorV1 } from "./market-instrument-schema.ts";
import { compareVenueLiquidity, type OrderBookLevel, type VenueOrderBookObservation } from "./market-liquidity-comparison.ts";
import { hasEffectiveInstrumentEvidence } from "./verified-token-price-gap.ts";

export type MappedTokenBook = VenueOrderBookObservation & {
  instrument: MarketInstrumentDescriptorV1;
  source: ExactMarketQuoteObservation["source"];
  snapshotEvidence: {
    format: "aggregated_price_level_snapshot";
    sourceId: string;
    instrumentId: string;
    sourceUrl: string;
    observedAtMs: number;
  };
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

function sourceHost(value: string) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.hostname.replace(/^www\./, "").replace(/\.$/, "") : null;
  } catch {
    return null;
  }
}

function sameIdentity(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function clock(value: number | null): value is number {
  return Number.isSafeInteger(value) && value !== null && value > 0;
}

function current(evidence: Pick<MappedTokenBook["exactInstrumentMapping"], "observedAtMs" | "effectiveAtMs" | "expiresAtMs">,
  capturedAtMs: number, firstPriceMs: number, evaluatedAtMs: number) {
  return clock(evidence.observedAtMs) && evidence.observedAtMs <= capturedAtMs
    && clock(evidence.effectiveAtMs) && evidence.effectiveAtMs <= firstPriceMs
    && (evidence.expiresAtMs === null || (clock(evidence.expiresAtMs) && evidence.expiresAtMs > evaluatedAtMs));
}

function blocker(book: MappedTokenBook, firstPriceMs: number, evaluatedAtMs: number) {
  const { instrument, underlying, providerTimestampMs: time, observedAtMs, sessionEvidence: session,
    exactInstrumentMapping: mapping, distributionEvidence: rights, source, snapshotEvidence } = book;
  if (!clock(time) || !clock(observedAtMs) || time > observedAtMs || observedAtMs > evaluatedAtMs) {
    return "inconsistent_clocks";
  }
  if (!isMarketInstrumentDescriptorV1(instrument) || !underlying || underlying.verified !== true
    || !Array.isArray(underlying.evidenceUrls) || !underlying.evidenceUrls.length || !Array.from(underlying.evidenceUrls).every(sourceHost)
    || !instrument.underlying || instrument.underlying.assetId !== underlying.assetId
    || !["equity", "etf"].includes(instrument.underlying.assetClass)
    || !["stock_token", "reality_token"].includes(instrument.instrumentType)
    || !["online", "trading", "active"].includes(instrument.venueStatus?.toLowerCase() ?? "")
    || instrument.contract !== null || instrument.venueId !== book.venueId || instrument.venueProductId !== book.venueProductId
    || instrument.priceUnit !== book.quoteCurrency || instrument.quoteCurrency !== book.quoteCurrency
    || instrument.baseUnit !== book.baseUnit || instrument.riskFlags.some(flag => flag === "underlying_unverified" || flag === "session_unverified")
    || !instrument.evidence.every(item => sourceHost(item.sourceUrl))
    || !hasEffectiveInstrumentEvidence(book, firstPriceMs)
    || !mapping || mapping.verified !== true || mapping.instrumentId !== instrument.id
    || typeof mapping.canonicalInstrumentId !== "string" || !mapping.canonicalInstrumentId.trim()
    || mapping.canonicalInstrumentId.trim() !== mapping.canonicalInstrumentId
    || mapping.canonicalInstrumentId === underlying.assetId || !current(mapping, observedAtMs, firstPriceMs, evaluatedAtMs)
    || !Array.isArray(mapping.evidenceUrls) || !mapping.evidenceUrls.length || !Array.from(mapping.evidenceUrls).every(sourceHost)) {
    return "unverified_token";
  }
  if (!session || session.venueId !== book.venueId || session.phase !== book.session
    || !["regular", "extended", "overnight"].includes(book.session) || !sourceHost(session.sourceUrl)
    || !clock(session.observedAtMs) || session.observedAtMs > observedAtMs
    || !clock(session.effectiveFromMs) || session.effectiveFromMs > firstPriceMs
    || !clock(session.effectiveUntilMs) || session.effectiveUntilMs <= evaluatedAtMs) {
    return "session_unverified";
  }
  if (!source || !sourceHost(source.url) || typeof source.id !== "string" || !source.id.trim()
    || !rights || rights.scope !== "public_depth_comparison" || rights.instrumentId !== instrument.id
    || rights.canonicalInstrumentId !== mapping.canonicalInstrumentId || rights.sourceId !== source.id
    || !sourceHost(rights.termsUrl) || !current(rights, observedAtMs, firstPriceMs, evaluatedAtMs)) return "source_permission_not_cleared";
  if (snapshotEvidence?.format !== "aggregated_price_level_snapshot" || snapshotEvidence.sourceId !== source.id
    || snapshotEvidence.instrumentId !== instrument.id || !sourceHost(snapshotEvidence.sourceUrl)
    || !clock(snapshotEvidence.observedAtMs) || snapshotEvidence.observedAtMs > observedAtMs) return "depth_schema_unverified";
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
    snapshotFormat: book.snapshotEvidence.format, snapshotFormatSourceUrl: book.snapshotEvidence.sourceUrl,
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
  const firstPriceMs = Math.min(left.providerTimestampMs ?? NaN, right.providerTimestampMs ?? NaN);
  if (!clock(firstPriceMs)) return { status: "unavailable", reason: "inconsistent_clocks" } as const;
  const reason = blocker(left, firstPriceMs, evaluatedAtMs) ?? blocker(right, firstPriceMs, evaluatedAtMs);
  if (reason) return { status: "unavailable", reason } as const;
  if (left.exactInstrumentMapping.canonicalInstrumentId !== right.exactInstrumentMapping.canonicalInstrumentId
    || left.instrument.instrumentType !== right.instrument.instrumentType || left.baseUnit !== right.baseUnit
    || left.quoteCurrency !== right.quoteCurrency || left.instrument.underlying?.assetClass !== right.instrument.underlying?.assetClass
    || left.instrument.underlying?.symbol !== right.instrument.underlying?.symbol) {
    return { status: "unavailable", reason: "different_instrument" } as const;
  }
  if (sameIdentity(left.source.id, right.source.id) || sourceHost(left.source.url) === sourceHost(right.source.url)
    || sameIdentity(left.instrument.providerId, right.instrument.providerId)) {
    return { status: "unavailable", reason: "source_conflict" } as const;
  }
  const checked = compareVenueLiquidity({ ...input, left, right });
  if (checked.status !== "available") return checked;
  if ([left.bids, left.asks, right.bids, right.asks].some(side =>
    side.some((level, index) => index > 0 && level.price === side[index - 1].price))) {
    return { status: "unavailable", reason: "duplicate_price_levels" } as const;
  }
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
