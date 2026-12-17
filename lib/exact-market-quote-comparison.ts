import {
  isMarketInstrumentDescriptorV1,
  type MarketInstrumentDescriptorV1,
} from "./market-instrument-schema.ts";
import type { MarketPriceBasis } from "./source-aware-market-data.ts";

export type QuoteSession = "regular" | "extended" | "overnight" | "closed" | "unknown";
export type QuoteDistributionPermission = "approved" | "pending" | "denied";
export type QuoteRedistributionScope = "public_quote_display" | "public_quote_comparison" | "internal_research";

export type ExactMarketQuoteObservation = {
  instrument: MarketInstrumentDescriptorV1;
  exactInstrumentMapping: {
    canonicalInstrumentId: string;
    verified: boolean;
    evidenceUrls: string[];
  };
  quote: {
    value: number;
    basis: MarketPriceBasis;
    currency: string;
    baseUnit: string;
  };
  source: {
    id: string;
    name: string;
    url: string;
  };
  sessionEvidence: {
    venueId: string;
    phase: QuoteSession;
    sourceUrl: string;
    observedAtMs: number;
    effectiveFromMs: number;
    effectiveUntilMs: number;
  };
  observedAtMs: number;
  providerTimestampMs: number | null;
  session: QuoteSession;
  distributionPermission: QuoteDistributionPermission;
  distributionEvidence: {
    sourceId: string;
    canonicalInstrumentId: string;
    termsUrl: string;
    scope: QuoteRedistributionScope;
    observedAtMs: number;
    effectiveAtMs: number;
    expiresAtMs: number | null;
  };
};

export type QuoteQualityLabel = {
  quoteFreshness: "fresh" | "stale" | "unverified";
  retrievalFreshness: "fresh" | "stale" | "unknown";
  sessionLabel: string;
  isOffHours: boolean | null;
};

export type ExactQuoteComparison =
  | {
      status: "unavailable";
      reason:
        | "empty_feed"
        | "invalid_config"
        | "invalid_quote"
        | "missing_provenance"
        | "instrument_identity_unverified"
        | "different_instrument"
        | "different_instrument_type"
        | "same_venue"
        | "quote_basis_mismatch"
        | "unsupported_quote_basis"
        | "quote_currency_mismatch"
        | "base_unit_mismatch"
        | "market_session_unknown"
        | "market_session_mismatch"
        | "market_session_evidence_mismatch"
        | "provider_timestamp_missing"
        | "source_permission_not_cleared"
        | "stale_quote"
        | "timestamp_mismatch";
    }
  | {
      status: "available";
      left: {
        canonicalInstrumentId: string;
        instrumentType: MarketInstrumentDescriptorV1["instrumentType"];
        providerId: string;
        venueId: string;
        venueProductId: string;
        nativeInstrumentId: string;
        sourceName: string;
        sourceUrl: string;
        instrumentEvidence: MarketInstrumentDescriptorV1["evidence"];
        exactMappingEvidenceUrls: string[];
        sessionEvidence: ExactMarketQuoteObservation["sessionEvidence"];
        distributionEvidence: ExactMarketQuoteObservation["distributionEvidence"];
        value: number;
        basis: MarketPriceBasis;
        currency: string;
        baseUnit: string;
        providerTimestampMs: number;
        observedAtMs: number;
        quality: QuoteQualityLabel;
      };
      right: {
        canonicalInstrumentId: string;
        instrumentType: MarketInstrumentDescriptorV1["instrumentType"];
        providerId: string;
        venueId: string;
        venueProductId: string;
        nativeInstrumentId: string;
        sourceName: string;
        sourceUrl: string;
        instrumentEvidence: MarketInstrumentDescriptorV1["evidence"];
        exactMappingEvidenceUrls: string[];
        sessionEvidence: ExactMarketQuoteObservation["sessionEvidence"];
        distributionEvidence: ExactMarketQuoteObservation["distributionEvidence"];
        value: number;
        basis: MarketPriceBasis;
        currency: string;
        baseUnit: string;
        providerTimestampMs: number;
        observedAtMs: number;
        quality: QuoteQualityLabel;
      };
      timestampSkewMs: number;
      differenceBps: number;
    };

const DEFAULT_QUOTE_MAX_AGE_MS = 120_000;
const DEFAULT_OBSERVATION_MAX_AGE_MS = 120_000;
const DEFAULT_COMPARISON_WINDOW_MS = 60_000;
const FUTURE_SKEW_ALLOWANCE_MS = 5_000;
const SUPPORTED_QUOTE_BASES = new Set<MarketPriceBasis>([
  "last_trade", "bid", "ask", "midpoint", "official_close", "nav",
]);

const SESSION_LABELS: Record<QuoteSession, string> = {
  regular: "Regular hours",
  extended: "Extended hours",
  overnight: "Overnight",
  closed: "Closed",
  unknown: "Session unknown",
};

export function describeExactQuoteQuality(input: {
  quote: Pick<ExactMarketQuoteObservation, "providerTimestampMs" | "observedAtMs" | "session">;
  evaluatedAtMs: number;
  quoteMaxAgeMs?: number;
  observationMaxAgeMs?: number;
}): QuoteQualityLabel {
  const quoteMaxAgeMs = input.quoteMaxAgeMs ?? DEFAULT_QUOTE_MAX_AGE_MS;
  const observationMaxAgeMs = input.observationMaxAgeMs ?? DEFAULT_OBSERVATION_MAX_AGE_MS;
  const validClock = Number.isFinite(input.evaluatedAtMs) && input.evaluatedAtMs > 0;
  const providerTimestamp = input.quote.providerTimestampMs;
  const hasProviderTimestamp = validClock && isTimestamp(providerTimestamp)
    && providerTimestamp <= input.evaluatedAtMs + FUTURE_SKEW_ALLOWANCE_MS;
  const observedAt = input.quote.observedAtMs;
  const hasObservedAt = validClock && isTimestamp(observedAt)
    && observedAt <= input.evaluatedAtMs + FUTURE_SKEW_ALLOWANCE_MS;
  const session = isQuoteSession(input.quote.session) ? input.quote.session : "unknown";

  return {
    quoteFreshness: !hasProviderTimestamp
      ? "unverified"
      : input.evaluatedAtMs - providerTimestamp! <= quoteMaxAgeMs ? "fresh" : "stale",
    retrievalFreshness: !hasObservedAt
      ? "unknown"
      : input.evaluatedAtMs - observedAt! <= observationMaxAgeMs ? "fresh" : "stale",
    sessionLabel: SESSION_LABELS[session],
    isOffHours: session === "unknown" ? null : session !== "regular",
  };
}

export function compareExactMarketQuotes(input: {
  left: ExactMarketQuoteObservation | null;
  right: ExactMarketQuoteObservation | null;
  evaluatedAtMs: number;
  quoteMaxAgeMs?: number;
  observationMaxAgeMs?: number;
  comparisonWindowMs?: number;
}): ExactQuoteComparison {
  if (!input.left || !input.right) return { status: "unavailable", reason: "empty_feed" };
  const { left, right } = input;
  const quoteMaxAgeMs = input.quoteMaxAgeMs ?? DEFAULT_QUOTE_MAX_AGE_MS;
  const observationMaxAgeMs = input.observationMaxAgeMs ?? DEFAULT_OBSERVATION_MAX_AGE_MS;
  const comparisonWindowMs = input.comparisonWindowMs ?? DEFAULT_COMPARISON_WINDOW_MS;
  if (!Number.isFinite(input.evaluatedAtMs) || input.evaluatedAtMs <= 0
    || !isNonNegativeNumber(quoteMaxAgeMs) || !isNonNegativeNumber(observationMaxAgeMs)
    || !isNonNegativeNumber(comparisonWindowMs)) {
    return { status: "unavailable", reason: "invalid_config" };
  }
  if (!hasQuoteShape(left) || !hasQuoteShape(right)) {
    return { status: "unavailable", reason: "invalid_quote" };
  }
  if (!isPositiveNumber(left.quote.value) || !isPositiveNumber(right.quote.value)) {
    return { status: "unavailable", reason: "invalid_quote" };
  }
  if (!hasCompleteProvenance(left) || !hasCompleteProvenance(right)) {
    return { status: "unavailable", reason: "missing_provenance" };
  }
  if (!hasVerifiedIdentity(left) || !hasVerifiedIdentity(right)) {
    return { status: "unavailable", reason: "instrument_identity_unverified" };
  }
  if (left.exactInstrumentMapping.canonicalInstrumentId !== right.exactInstrumentMapping.canonicalInstrumentId) {
    return { status: "unavailable", reason: "different_instrument" };
  }
  if (left.instrument.instrumentType !== right.instrument.instrumentType) {
    return { status: "unavailable", reason: "different_instrument_type" };
  }
  const leftVenueId = left.instrument.venueId!;
  const rightVenueId = right.instrument.venueId!;
  if (leftVenueId.trim().toLowerCase() === rightVenueId.trim().toLowerCase()) return { status: "unavailable", reason: "same_venue" };
  if (!isSupportedQuoteBasis(left.quote.basis) || !isSupportedQuoteBasis(right.quote.basis)) {
    return { status: "unavailable", reason: "unsupported_quote_basis" };
  }
  if (left.quote.basis !== right.quote.basis) return { status: "unavailable", reason: "quote_basis_mismatch" };
  if (left.quote.currency.toUpperCase() !== right.quote.currency.toUpperCase()) {
    return { status: "unavailable", reason: "quote_currency_mismatch" };
  }
  if (left.instrument.quoteCurrency?.toUpperCase() !== left.quote.currency.toUpperCase()
    || right.instrument.quoteCurrency?.toUpperCase() !== right.quote.currency.toUpperCase()) {
    return { status: "unavailable", reason: "quote_currency_mismatch" };
  }
  if (left.quote.baseUnit.toLowerCase() !== right.quote.baseUnit.toLowerCase()) {
    return { status: "unavailable", reason: "base_unit_mismatch" };
  }
  if (!isQuoteSession(left.session) || !isQuoteSession(right.session)
    || left.session === "unknown" || right.session === "unknown") {
    return { status: "unavailable", reason: "market_session_unknown" };
  }
  if (!left.sessionEvidence || !right.sessionEvidence) {
    return { status: "unavailable", reason: "market_session_unknown" };
  }
  if (left.sessionEvidence?.phase !== left.session || right.sessionEvidence?.phase !== right.session) {
    return { status: "unavailable", reason: "market_session_evidence_mismatch" };
  }
  if (left.session !== right.session) return { status: "unavailable", reason: "market_session_mismatch" };
  if (left.distributionPermission !== "approved" || right.distributionPermission !== "approved") {
    return { status: "unavailable", reason: "source_permission_not_cleared" };
  }
  if (!isTimestamp(left.providerTimestampMs) || !isTimestamp(right.providerTimestampMs)) {
    return { status: "unavailable", reason: "provider_timestamp_missing" };
  }
  if (!hasEffectiveSessionEvidence(left, input.evaluatedAtMs, left.providerTimestampMs)
    || !hasEffectiveSessionEvidence(right, input.evaluatedAtMs, right.providerTimestampMs)) {
    return { status: "unavailable", reason: "market_session_unknown" };
  }
  if (!hasCurrentDistributionRights(left, input.evaluatedAtMs, left.providerTimestampMs)
    || !hasCurrentDistributionRights(right, input.evaluatedAtMs, right.providerTimestampMs)) {
    return { status: "unavailable", reason: "source_permission_not_cleared" };
  }

  const leftQuality = describeExactQuoteQuality({
    quote: left, evaluatedAtMs: input.evaluatedAtMs, quoteMaxAgeMs, observationMaxAgeMs,
  });
  const rightQuality = describeExactQuoteQuality({
    quote: right, evaluatedAtMs: input.evaluatedAtMs, quoteMaxAgeMs, observationMaxAgeMs,
  });
  if (leftQuality.quoteFreshness !== "fresh" || rightQuality.quoteFreshness !== "fresh"
    || leftQuality.retrievalFreshness !== "fresh" || rightQuality.retrievalFreshness !== "fresh") {
    return { status: "unavailable", reason: "stale_quote" };
  }

  const timestampSkewMs = Math.abs(left.providerTimestampMs - right.providerTimestampMs);
  if (timestampSkewMs > comparisonWindowMs) return { status: "unavailable", reason: "timestamp_mismatch" };
  const differenceBps = Math.abs(left.quote.value - right.quote.value)
    / ((left.quote.value + right.quote.value) / 2) * 10_000;
  if (!Number.isFinite(differenceBps)) return { status: "unavailable", reason: "invalid_quote" };
  return {
    status: "available",
    left: {
      canonicalInstrumentId: left.exactInstrumentMapping.canonicalInstrumentId,
      instrumentType: left.instrument.instrumentType,
      providerId: left.instrument.providerId,
      venueId: left.instrument.venueId!,
      venueProductId: left.instrument.venueProductId!,
      nativeInstrumentId: left.instrument.nativeInstrumentId,
      sourceName: left.source.name,
      sourceUrl: left.source.url,
      instrumentEvidence: left.instrument.evidence,
      exactMappingEvidenceUrls: left.exactInstrumentMapping.evidenceUrls,
      sessionEvidence: left.sessionEvidence,
      distributionEvidence: left.distributionEvidence,
      value: left.quote.value,
      basis: left.quote.basis,
      currency: left.quote.currency,
      baseUnit: left.quote.baseUnit,
      providerTimestampMs: left.providerTimestampMs,
      observedAtMs: left.observedAtMs,
      quality: leftQuality,
    },
    right: {
      canonicalInstrumentId: right.exactInstrumentMapping.canonicalInstrumentId,
      instrumentType: right.instrument.instrumentType,
      providerId: right.instrument.providerId,
      venueId: right.instrument.venueId!,
      venueProductId: right.instrument.venueProductId!,
      nativeInstrumentId: right.instrument.nativeInstrumentId,
      sourceName: right.source.name,
      sourceUrl: right.source.url,
      instrumentEvidence: right.instrument.evidence,
      exactMappingEvidenceUrls: right.exactInstrumentMapping.evidenceUrls,
      sessionEvidence: right.sessionEvidence,
      distributionEvidence: right.distributionEvidence,
      value: right.quote.value,
      basis: right.quote.basis,
      currency: right.quote.currency,
      baseUnit: right.quote.baseUnit,
      providerTimestampMs: right.providerTimestampMs,
      observedAtMs: right.observedAtMs,
      quality: rightQuality,
    },
    timestampSkewMs,
    differenceBps,
  };
}

function hasCompleteProvenance(quote: ExactMarketQuoteObservation) {
  return isMarketInstrumentDescriptorV1(quote.instrument)
    && isNonEmptyString(quote.instrument.venueId)
    && isNonEmptyString(quote.instrument.venueProductId)
    && isNonEmptyString(quote.instrument.nativeInstrumentId)
    && isNonEmptyString(quote.exactInstrumentMapping?.canonicalInstrumentId)
    && isNonEmptyString(quote.quote?.currency)
    && isNonEmptyString(quote.quote?.baseUnit)
    && isNonEmptyString(quote.source?.id)
    && isNonEmptyString(quote.source?.name)
    && isHttpUrl(quote.source?.url)
    && isTimestamp(quote.observedAtMs);
}

function hasQuoteShape(quote: ExactMarketQuoteObservation) {
  return quote.quote !== null && typeof quote.quote === "object"
    && typeof quote.quote.basis === "string"
    && typeof quote.quote.currency === "string"
    && typeof quote.quote.baseUnit === "string";
}

function hasVerifiedIdentity(quote: ExactMarketQuoteObservation) {
  return quote.exactInstrumentMapping?.verified === true
    && Array.isArray(quote.exactInstrumentMapping.evidenceUrls)
    && quote.exactInstrumentMapping.evidenceUrls.length > 0
    && quote.exactInstrumentMapping.evidenceUrls.every(isHttpUrl);
}

function hasEffectiveSessionEvidence(
  quote: ExactMarketQuoteObservation,
  evaluatedAtMs: number,
  providerTimestampMs: number,
) {
  const evidence = quote.sessionEvidence;
  return !!evidence
    && evidence.venueId === quote.instrument.venueId
    && isHttpUrl(evidence.sourceUrl)
    && isTimestamp(evidence.observedAtMs)
    && evidence.observedAtMs <= evaluatedAtMs
    && isTimestamp(evidence.effectiveFromMs)
    && isTimestamp(evidence.effectiveUntilMs)
    && evidence.effectiveFromMs <= evaluatedAtMs
    && evaluatedAtMs <= evidence.effectiveUntilMs
    && evidence.effectiveFromMs <= providerTimestampMs
    && providerTimestampMs <= evidence.effectiveUntilMs;
}

function hasCurrentDistributionRights(
  quote: ExactMarketQuoteObservation,
  evaluatedAtMs: number,
  providerTimestampMs: number,
) {
  const evidence = quote.distributionEvidence;
  return !!evidence
    && evidence.sourceId === quote.source.id
    && evidence.canonicalInstrumentId === quote.exactInstrumentMapping.canonicalInstrumentId
    && evidence.scope === "public_quote_comparison"
    && isHttpUrl(evidence.termsUrl)
    && isTimestamp(evidence.observedAtMs)
    && evidence.observedAtMs <= evaluatedAtMs
    && isTimestamp(evidence.effectiveAtMs)
    && evidence.effectiveAtMs <= evaluatedAtMs
    && evidence.effectiveAtMs <= providerTimestampMs
    && (evidence.expiresAtMs === null
      || (isTimestamp(evidence.expiresAtMs)
        && evidence.expiresAtMs > evidence.effectiveAtMs
        && providerTimestampMs < evidence.expiresAtMs
        && evaluatedAtMs < evidence.expiresAtMs));
}

function isHttpUrl(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function isQuoteSession(value: unknown): value is QuoteSession {
  return value === "regular" || value === "extended" || value === "overnight" || value === "closed" || value === "unknown";
}

function isSupportedQuoteBasis(value: unknown): value is MarketPriceBasis {
  return typeof value === "string" && SUPPORTED_QUOTE_BASES.has(value as MarketPriceBasis);
}

function isTimestamp(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function hasCurrentPublicQuoteEvidence(
  quote: ExactMarketQuoteObservation | null,
  evaluatedAtMs: number,
): quote is ExactMarketQuoteObservation & { providerTimestampMs: number } {
  if (!quote || !isTimestamp(evaluatedAtMs) || !hasQuoteShape(quote)
    || !isPositiveNumber(quote.quote.value) || !hasCompleteProvenance(quote)
    || !hasVerifiedIdentity(quote) || !isSupportedQuoteBasis(quote.quote.basis)
    || quote.instrument.quoteCurrency !== quote.quote.currency
    || quote.instrument.baseUnit !== quote.quote.baseUnit
    || quote.instrument.priceUnit !== quote.quote.currency
    || !["online", "active", "trading"].includes(quote.instrument.venueStatus?.toLowerCase() ?? "")
    || quote.instrument.evidence.some(item => Date.parse(item.observedAt) > evaluatedAtMs)
    || !isQuoteSession(quote.session) || quote.session === "unknown" || quote.session === "closed"
    || quote.sessionEvidence?.phase !== quote.session
    || quote.distributionPermission !== "approved" || !isTimestamp(quote.providerTimestampMs)
    || quote.providerTimestampMs > quote.observedAtMs || quote.observedAtMs > evaluatedAtMs
    || !hasEffectiveSessionEvidence(quote, evaluatedAtMs, quote.providerTimestampMs)
    || !hasCurrentDistributionRights(quote, evaluatedAtMs, quote.providerTimestampMs)) return false;
  const quality = describeExactQuoteQuality({ quote, evaluatedAtMs });
  return quality.quoteFreshness === "fresh" && quality.retrievalFreshness === "fresh";
}
