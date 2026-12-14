import {
  isMarketInstrumentDescriptorV1,
  type MarketInstrumentDescriptorV1,
} from "./market-instrument-schema.ts";

export type FundingComparisonRateType =
  | "indicative_current"
  | "indicative_next_period"
  | "indicative_historical"
  | "historical_realized";

export type FundingComparisonObservation = {
  instrument: MarketInstrumentDescriptorV1;
  exactInstrumentMapping: {
    canonicalInstrumentId: string;
    verified: boolean;
    evidenceUrls: string[];
  };
  sourceUrl: string;
  rate: string;
  rateType: FundingComparisonRateType;
  rateUnit: "decimal_per_settlement" | "basis_points_per_settlement" | "unknown";
  schedule: {
    settlementTimeMs: number | null;
    intervalMs: number | null;
    intervalStatus: "explicit" | "unknown";
  };
  providerTimestampMs: number | null;
  retrievedAtMs: number | null;
  freshness: "fresh" | "stale" | "unknown" | "historical";
  permission: {
    status: "approved" | "review_required" | "pending" | "denied";
    scope: "cross_venue_funding_comparison";
    sourceId: string;
    termsUrl: string;
    observedAtMs: number;
    effectiveAtMs: number;
    expiresAtMs: number | null;
  };
};

type FundingComparisonSource = Pick<FundingComparisonObservation,
  "sourceUrl" | "providerTimestampMs" | "retrievedAtMs"> & {
    providerId: string;
    venueId: string;
    venueProductId: string;
    nativeInstrumentId: string;
    instrumentType: MarketInstrumentDescriptorV1["instrumentType"];
    quoteCurrency: string;
    settlementCurrency: string;
    exactMappingEvidenceUrls: string[];
    permissionEvidence: FundingComparisonObservation["permission"];
  };

export type FundingComparisonCompatibility =
  | {
      status: "unavailable";
      reason:
        | "invalid_config"
        | "invalid_observation"
        | "same_venue"
        | "instrument_identity_unverified"
        | "different_instrument"
        | "instrument_type_unknown"
        | "instrument_type_mismatch"
        | "unsupported_instrument_type"
        | "quote_currency_unknown"
        | "quote_currency_mismatch"
        | "settlement_currency_unknown"
        | "settlement_currency_mismatch"
        | "rate_type_mismatch"
        | "rate_unit_unknown"
        | "unsupported_rate_unit"
        | "rate_unit_mismatch"
        | "settlement_cadence_unknown"
        | "settlement_cadence_mismatch"
        | "settlement_time_unknown"
        | "settlement_time_mismatch"
        | "settlement_period_ended"
        | "source_permission_not_cleared"
        | "provider_timestamp_missing"
        | "stale_observation"
        | "timestamp_mismatch";
    }
  | {
      status: "compatible";
      canonicalInstrumentId: string;
      instrumentType: MarketInstrumentDescriptorV1["instrumentType"];
      quoteCurrency: string;
      settlementCurrency: string;
      rateType: "indicative_current" | "indicative_next_period";
      rateUnit: "decimal_per_settlement";
      settlementIntervalMs: number;
      settlementTimeMs: number;
      timestampSkewMs: number;
      left: FundingComparisonSource;
      right: FundingComparisonSource;
    };

const DEFAULT_MAX_OBSERVATION_AGE_MS = 60_000;
const DEFAULT_MAX_TIMESTAMP_SKEW_MS = 30_000;
const FUTURE_SKEW_ALLOWANCE_MS = 5_000;

export function assessFundingRateComparison(input: {
  left: FundingComparisonObservation | null;
  right: FundingComparisonObservation | null;
  evaluatedAtMs: number;
  maxObservationAgeMs?: number;
  maxTimestampSkewMs?: number;
}): FundingComparisonCompatibility {
  if (!input.left || !input.right) return { status: "unavailable", reason: "invalid_observation" };
  const { left, right } = input;
  const maxObservationAgeMs = input.maxObservationAgeMs ?? DEFAULT_MAX_OBSERVATION_AGE_MS;
  const maxTimestampSkewMs = input.maxTimestampSkewMs ?? DEFAULT_MAX_TIMESTAMP_SKEW_MS;
  if (!isPositiveTimestamp(input.evaluatedAtMs)
    || !isNonNegativeNumber(maxObservationAgeMs)
    || !isNonNegativeNumber(maxTimestampSkewMs)) {
    return { status: "unavailable", reason: "invalid_config" };
  }
  if (!hasValidObservation(left) || !hasValidObservation(right)) {
    return { status: "unavailable", reason: "invalid_observation" };
  }
  if (left.instrument.venueId!.trim().toLowerCase() === right.instrument.venueId!.trim().toLowerCase()) {
    return { status: "unavailable", reason: "same_venue" };
  }
  if (!hasVerifiedMapping(left) || !hasVerifiedMapping(right)) {
    return { status: "unavailable", reason: "instrument_identity_unverified" };
  }
  if (left.exactInstrumentMapping.canonicalInstrumentId !== right.exactInstrumentMapping.canonicalInstrumentId) {
    return { status: "unavailable", reason: "different_instrument" };
  }
  if (left.instrument.instrumentType === "unknown" || right.instrument.instrumentType === "unknown") {
    return { status: "unavailable", reason: "instrument_type_unknown" };
  }
  if (left.instrument.instrumentType !== right.instrument.instrumentType) {
    return { status: "unavailable", reason: "instrument_type_mismatch" };
  }
  if (!isPerpetualInstrumentType(left.instrument.instrumentType)) {
    return { status: "unavailable", reason: "unsupported_instrument_type" };
  }
  if (!isNonEmptyString(left.instrument.quoteCurrency) || !isNonEmptyString(right.instrument.quoteCurrency)) {
    return { status: "unavailable", reason: "quote_currency_unknown" };
  }
  if (left.instrument.quoteCurrency.toUpperCase() !== right.instrument.quoteCurrency.toUpperCase()) {
    return { status: "unavailable", reason: "quote_currency_mismatch" };
  }
  if (!isNonEmptyString(left.instrument.settlementCurrency) || !isNonEmptyString(right.instrument.settlementCurrency)) {
    return { status: "unavailable", reason: "settlement_currency_unknown" };
  }
  if (left.instrument.settlementCurrency.toUpperCase() !== right.instrument.settlementCurrency.toUpperCase()) {
    return { status: "unavailable", reason: "settlement_currency_mismatch" };
  }
  if (left.rateType !== right.rateType
    || (left.rateType !== "indicative_current" && left.rateType !== "indicative_next_period")) {
    return { status: "unavailable", reason: "rate_type_mismatch" };
  }
  if (left.rateUnit === "unknown" || right.rateUnit === "unknown") {
    return { status: "unavailable", reason: "rate_unit_unknown" };
  }
  if (left.rateUnit !== right.rateUnit) return { status: "unavailable", reason: "rate_unit_mismatch" };
  if (left.rateUnit !== "decimal_per_settlement") return { status: "unavailable", reason: "unsupported_rate_unit" };
  if (left.schedule.intervalStatus !== "explicit" || right.schedule.intervalStatus !== "explicit"
    || !isPositiveTimestamp(left.schedule.intervalMs) || !isPositiveTimestamp(right.schedule.intervalMs)) {
    return { status: "unavailable", reason: "settlement_cadence_unknown" };
  }
  if (left.schedule.intervalMs !== right.schedule.intervalMs) {
    return { status: "unavailable", reason: "settlement_cadence_mismatch" };
  }
  if (!isPositiveTimestamp(left.schedule.settlementTimeMs) || !isPositiveTimestamp(right.schedule.settlementTimeMs)) {
    return { status: "unavailable", reason: "settlement_time_unknown" };
  }
  if (left.schedule.settlementTimeMs !== right.schedule.settlementTimeMs) {
    return { status: "unavailable", reason: "settlement_time_mismatch" };
  }
  if (left.schedule.settlementTimeMs <= input.evaluatedAtMs) {
    return { status: "unavailable", reason: "settlement_period_ended" };
  }
  if (!hasCurrentComparisonPermission(left, input.evaluatedAtMs)
    || !hasCurrentComparisonPermission(right, input.evaluatedAtMs)) {
    return { status: "unavailable", reason: "source_permission_not_cleared" };
  }
  if (!isPositiveTimestamp(left.providerTimestampMs) || !isPositiveTimestamp(right.providerTimestampMs)
    || !isPositiveTimestamp(left.retrievedAtMs) || !isPositiveTimestamp(right.retrievedAtMs)) {
    return { status: "unavailable", reason: "provider_timestamp_missing" };
  }
  if (left.freshness !== "fresh" || right.freshness !== "fresh"
    || !isFreshAt(left.providerTimestampMs, input.evaluatedAtMs, maxObservationAgeMs)
    || !isFreshAt(right.providerTimestampMs, input.evaluatedAtMs, maxObservationAgeMs)
    || !isFreshAt(left.retrievedAtMs, input.evaluatedAtMs, maxObservationAgeMs)
    || !isFreshAt(right.retrievedAtMs, input.evaluatedAtMs, maxObservationAgeMs)) {
    return { status: "unavailable", reason: "stale_observation" };
  }
  const timestampSkewMs = Math.abs(left.providerTimestampMs - right.providerTimestampMs);
  if (timestampSkewMs > maxTimestampSkewMs) return { status: "unavailable", reason: "timestamp_mismatch" };

  return {
    status: "compatible",
    canonicalInstrumentId: left.exactInstrumentMapping.canonicalInstrumentId,
    instrumentType: left.instrument.instrumentType,
    quoteCurrency: left.instrument.quoteCurrency,
    settlementCurrency: left.instrument.settlementCurrency,
    rateType: left.rateType,
    rateUnit: "decimal_per_settlement",
    settlementIntervalMs: left.schedule.intervalMs,
    settlementTimeMs: left.schedule.settlementTimeMs,
    timestampSkewMs,
    left: sourceSummary(left),
    right: sourceSummary(right),
  };
}

function hasValidObservation(value: FundingComparisonObservation) {
  return isMarketInstrumentDescriptorV1(value.instrument)
    && isNonEmptyString(value.instrument.venueId)
    && isNonEmptyString(value.instrument.venueProductId)
    && isHttpsUrl(value.sourceUrl)
    && isValidRate(value.rate)
    && ["indicative_current", "indicative_next_period", "indicative_historical", "historical_realized"].includes(value.rateType)
    && ["decimal_per_settlement", "basis_points_per_settlement", "unknown"].includes(value.rateUnit)
    && value.schedule !== null && typeof value.schedule === "object"
    && ["explicit", "unknown"].includes(value.schedule.intervalStatus)
    && value.permission !== null && typeof value.permission === "object";
}

function hasVerifiedMapping(value: FundingComparisonObservation) {
  const mapping = value.exactInstrumentMapping;
  return mapping !== null && typeof mapping === "object"
    && isNonEmptyString(mapping.canonicalInstrumentId)
    && value.instrument.underlying !== null
    && value.instrument.underlying.assetId === mapping.canonicalInstrumentId
    && !value.instrument.riskFlags.includes("underlying_unverified")
    && mapping.verified === true
    && Array.isArray(mapping.evidenceUrls) && mapping.evidenceUrls.length > 0
    && mapping.evidenceUrls.every(isHttpsUrl);
}

function hasCurrentComparisonPermission(value: FundingComparisonObservation, evaluatedAtMs: number) {
  const permission = value.permission;
  return permission.status === "approved"
    && permission.scope === "cross_venue_funding_comparison"
    && isNonEmptyString(permission.sourceId)
    && isHttpsUrl(permission.termsUrl)
    && isPositiveTimestamp(permission.observedAtMs)
    && isPositiveTimestamp(permission.effectiveAtMs)
    && permission.observedAtMs <= evaluatedAtMs + FUTURE_SKEW_ALLOWANCE_MS
    && permission.effectiveAtMs <= evaluatedAtMs
    && (permission.expiresAtMs === null || (isPositiveTimestamp(permission.expiresAtMs) && permission.expiresAtMs > evaluatedAtMs));
}

function isFreshAt(timestampMs: number, evaluatedAtMs: number, maxAgeMs: number) {
  return timestampMs <= evaluatedAtMs + FUTURE_SKEW_ALLOWANCE_MS
    && evaluatedAtMs - timestampMs <= maxAgeMs;
}

function sourceSummary(value: FundingComparisonObservation): FundingComparisonSource {
  return {
    providerId: value.instrument.providerId,
    venueId: value.instrument.venueId!,
    venueProductId: value.instrument.venueProductId!,
    nativeInstrumentId: value.instrument.nativeInstrumentId,
    instrumentType: value.instrument.instrumentType,
    quoteCurrency: value.instrument.quoteCurrency!,
    settlementCurrency: value.instrument.settlementCurrency!,
    sourceUrl: value.sourceUrl,
    providerTimestampMs: value.providerTimestampMs,
    retrievedAtMs: value.retrievedAtMs,
    exactMappingEvidenceUrls: value.exactInstrumentMapping.evidenceUrls,
    permissionEvidence: { ...value.permission },
  };
}

function isPerpetualInstrumentType(value: MarketInstrumentDescriptorV1["instrumentType"]) {
  return value === "us_stock_perpetual" || value === "us_etf_perpetual" || value === "crypto_perpetual";
}

function isValidRate(value: unknown): value is string {
  if (typeof value !== "string" || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return false;
  return Number.isFinite(Number(value));
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPositiveTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
