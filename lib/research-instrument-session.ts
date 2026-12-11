import {
  isMarketInstrumentDescriptorV1,
  type MarketInstrumentDescriptorV1,
} from "./market-instrument-schema.ts";
import {
  evaluateVenueMarketSession,
  SUPPORTED_MARKET_SESSION_CALENDARS,
  type VenueSessionEvaluation,
  type VenueSessionStatus,
} from "./venue-market-sessions.ts";

const SEC_EXCHANGE_MIC: Readonly<Record<string, { venueId: "ARCX" | "XNAS"; sourceUrl: string }>> = {
  "NYSE Arca": { venueId: "ARCX", sourceUrl: "https://www.iso20022.org/sites/default/files/ISO10383_MIC/ISO10383_MIC_Annexes_April2025.pdf" },
  Nasdaq: { venueId: "XNAS", sourceUrl: "https://www.iso20022.org/sites/default/files/ISO10383_MIC/ISO10383_MIC_Annexes_April2026.pdf" },
};

export type ResearchSessionContextReason =
  | "catalog-unavailable"
  | "catalog-not-current"
  | "instrument-unavailable"
  | "instrument-provider-unverified"
  | "instrument-type-unverified"
  | "underlying-identity-unverified"
  | "underlying-identity-mismatch"
  | "underlying-not-equity"
  | "issuer-unavailable"
  | "issuer-stale"
  | "issuer-record-missing"
  | "issuer-record-ambiguous"
  | "issuer-identity-mismatch"
  | "issuer-venue-ambiguous"
  | "issuer-venue-unverified"
  | NonNullable<VenueSessionEvaluation["reason"]>
  | null;

export type ResearchSessionContext = {
  calendarId: string | null;
  venueId: string | null;
  status: VenueSessionStatus;
  evaluatedAt: string;
  timeZone: string | null;
  session: VenueSessionEvaluation["session"];
  reason: ResearchSessionContextReason;
  provenance: {
    catalog: readonly string[];
    issuer: {
      sourceUrl: string | null;
      cik: string | null;
      ticker: string | null;
      exchange: string | null;
      exchangeRecordCount: number | null;
      recordMatchCount: number | null;
      retrievedAt: string | null;
      effectiveAt: null;
    };
    venueMapping: string | null;
    calendar: null | {
      id: string;
      effectiveFrom: string;
      effectiveThrough: string;
      evidenceObservedOn: string;
      sourceUrls: readonly string[];
    };
  };
};

function iso(at: Date): string {
  return Number.isFinite(at.getTime()) ? at.toISOString() : "invalid-date";
}

export function selectResearchSessionEvaluationTime(...timestamps: Array<string | null>): string | null {
  const validTimes = timestamps.flatMap((timestamp) => {
    if (!timestamp) return [];
    const milliseconds = Date.parse(timestamp);
    return Number.isFinite(milliseconds) ? [milliseconds] : [];
  });
  return validTimes.length ? new Date(Math.max(...validTimes)).toISOString() : null;
}

function catalogSourceUrls(instrument: MarketInstrumentDescriptorV1): string[] {
  return [...new Set(instrument.evidence.filter((item) => item.kind === "catalog").map((item) => item.sourceUrl))];
}

function isSecSourceUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const source = new URL(value);
    return source.protocol === "https:" && (source.hostname === "www.sec.gov" || source.hostname === "data.sec.gov");
  } catch {
    return false;
  }
}

function unknownContext(input: {
  at: Date;
  reason: ResearchSessionContextReason;
  catalog?: readonly string[];
  issuer?: ResearchSessionContext["provenance"]["issuer"];
  venueMapping?: string | null;
}): ResearchSessionContext {
  return {
    calendarId: null,
    venueId: null,
    status: "unknown",
    evaluatedAt: iso(input.at),
    timeZone: null,
    session: null,
    reason: input.reason,
    provenance: {
      catalog: input.catalog ?? [],
      issuer: input.issuer ?? { sourceUrl: null, cik: null, ticker: null, exchange: null, exchangeRecordCount: null, recordMatchCount: null, retrievedAt: null, effectiveAt: null },
      venueMapping: input.venueMapping ?? null,
      calendar: null,
    },
  };
}

export function findDiscoveredInstrument(catalog: unknown, symbol: string, venueProductId?: string): MarketInstrumentDescriptorV1 | null {
  if (!catalog || typeof catalog !== "object" || !Array.isArray((catalog as { instruments?: unknown }).instruments)) return null;
  const normalizedSymbol = symbol.trim().toUpperCase();
  if (!normalizedSymbol) return null;
  const rows = (catalog as { instruments: unknown[] }).instruments;
  const matches: MarketInstrumentDescriptorV1[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const candidate = (row as { instrument?: unknown }).instrument;
    if (!isMarketInstrumentDescriptorV1(candidate)) continue;
    if (venueProductId && (candidate.venueProductId ?? "").toUpperCase() !== venueProductId.trim().toUpperCase()) continue;
    if (candidate.nativeInstrumentId.toUpperCase() === normalizedSymbol) matches.push(candidate);
  }
  return matches.length === 1 ? matches[0] : null;
}

export function resolveResearchSessionContext(input: {
  instrument: unknown;
  allowedInstrumentTypes?: readonly MarketInstrumentDescriptorV1["instrumentType"][];
  catalogStatus: string | null;
  expectedUnderlyingTicker: string | null;
  issuerTicker: string | null;
  issuerExchange: string | null;
  issuerExchanges?: readonly string[];
  issuerExchangeRecordCount: number | null;
  issuerCik: string | null;
  issuerRecordMatchCount: number | null;
  issuerIdentityVerified: boolean;
  issuerFreshness: "current" | "cached" | "stale" | null;
  issuerSourceUrl: string | null;
  issuerRetrievedAt: string | null;
  at: Date;
}): ResearchSessionContext {
  const { instrument: value, allowedInstrumentTypes, catalogStatus, expectedUnderlyingTicker, issuerTicker, issuerExchange, issuerExchanges, issuerExchangeRecordCount, issuerCik, issuerRecordMatchCount, issuerIdentityVerified, issuerFreshness, issuerSourceUrl, issuerRetrievedAt, at } = input;
  const distinctExchanges = issuerExchanges === undefined ? null : [...new Set(issuerExchanges)];
  const resolvedExchange = distinctExchanges?.length === 1 ? distinctExchanges[0] : issuerExchanges === undefined ? issuerExchange : null;
  const issuer = { sourceUrl: issuerSourceUrl, cik: issuerCik, ticker: issuerTicker, exchange: resolvedExchange, exchangeRecordCount: issuerExchangeRecordCount, recordMatchCount: issuerRecordMatchCount, retrievedAt: issuerRetrievedAt, effectiveAt: null } as const;
  if (catalogStatus !== "available") {
    return unknownContext({ at, reason: catalogStatus === "empty" || catalogStatus === "unavailable" || catalogStatus === null ? "catalog-unavailable" : "catalog-not-current", issuer });
  }
  if (!isMarketInstrumentDescriptorV1(value)) return unknownContext({ at, reason: "instrument-unavailable", issuer });

  const catalog = catalogSourceUrls(value);
  if (value.providerId.toLowerCase() !== "bitget" || value.venueId?.toLowerCase() !== "bitget") {
    return unknownContext({ at, reason: "instrument-provider-unverified", catalog, issuer });
  }
  const allowedTypes = allowedInstrumentTypes ?? ["reality_token"];
  if (!allowedTypes.includes(value.instrumentType)) return unknownContext({ at, reason: "instrument-type-unverified", catalog, issuer });
  if (!value.underlying) return unknownContext({ at, reason: "underlying-identity-unverified", catalog, issuer });
  if (value.underlying.assetClass !== "equity") return unknownContext({ at, reason: "underlying-not-equity", catalog, issuer });
  if (expectedUnderlyingTicker && value.underlying.symbol.toUpperCase() !== expectedUnderlyingTicker.trim().toUpperCase()) {
    return unknownContext({ at, reason: "underlying-identity-mismatch", catalog, issuer });
  }
  if (!issuerTicker || !issuerCik || !issuerRetrievedAt || !isSecSourceUrl(issuerSourceUrl)) return unknownContext({ at, reason: "issuer-unavailable", catalog, issuer });
  if (issuerFreshness === "stale") return unknownContext({ at, reason: "issuer-stale", catalog, issuer });
  if (issuerFreshness !== "current" && issuerFreshness !== "cached") return unknownContext({ at, reason: "issuer-unavailable", catalog, issuer });
  if (issuerRecordMatchCount !== 1) return unknownContext({ at, reason: issuerRecordMatchCount === null ? "issuer-unavailable" : issuerRecordMatchCount === 0 ? "issuer-record-missing" : "issuer-record-ambiguous", catalog, issuer });
  if (!issuerIdentityVerified) return unknownContext({ at, reason: "issuer-identity-mismatch", catalog, issuer });
  if (!/^\d{1,10}$/.test(issuerCik) || !Number.isSafeInteger(Number(issuerCik))) return unknownContext({ at, reason: "issuer-identity-mismatch", catalog, issuer });
  try {
    const sourceCik = new URL(issuerSourceUrl).searchParams.get("CIK");
    if (!sourceCik || Number(sourceCik) !== Number(issuerCik)) return unknownContext({ at, reason: "issuer-identity-mismatch", catalog, issuer });
    if (!Number.isFinite(Date.parse(issuerRetrievedAt)) || Date.parse(issuerRetrievedAt) > at.getTime()) return unknownContext({ at, reason: "issuer-unavailable", catalog, issuer });
  } catch {
    return unknownContext({ at, reason: "issuer-unavailable", catalog, issuer });
  }
  if (issuerTicker.trim().toUpperCase() !== value.underlying.symbol.toUpperCase()) {
    return unknownContext({ at, reason: "issuer-identity-mismatch", catalog, issuer });
  }
  if (issuerExchanges !== undefined) {
    const sourceRecordsAreValid = Array.isArray(issuerExchanges)
      && issuerExchanges.every((exchange) => typeof exchange === "string")
      && issuerExchangeRecordCount === issuerExchanges.length
      && resolvedExchange === (distinctExchanges?.length === 1 ? distinctExchanges[0] : null);
    if (!sourceRecordsAreValid) return unknownContext({ at, reason: "issuer-venue-unverified", catalog, issuer });
  }
  if (distinctExchanges !== null) {
    if (distinctExchanges.length > 1) return unknownContext({ at, reason: "issuer-venue-ambiguous", catalog, issuer });
    if (distinctExchanges.length !== 1) return unknownContext({ at, reason: issuerExchangeRecordCount === null ? "issuer-unavailable" : "issuer-venue-unverified", catalog, issuer });
  } else {
    if (issuerExchangeRecordCount !== 1) return unknownContext({ at, reason: issuerExchangeRecordCount !== null && issuerExchangeRecordCount > 1 ? "issuer-venue-ambiguous" : issuerExchangeRecordCount === null ? "issuer-unavailable" : "issuer-venue-unverified", catalog, issuer });
    if (!issuerExchange) return unknownContext({ at, reason: "issuer-venue-unverified", catalog, issuer });
  }

  const mappedVenue = resolvedExchange ? SEC_EXCHANGE_MIC[resolvedExchange] : undefined;
  if (!mappedVenue) return unknownContext({ at, reason: "issuer-venue-unverified", catalog, issuer });

  const evaluation = evaluateVenueMarketSession(mappedVenue.venueId, at);
  const calendar = SUPPORTED_MARKET_SESSION_CALENDARS.find((item) => item.calendarId === evaluation.calendarId);
  return {
    calendarId: evaluation.calendarId,
    venueId: evaluation.venueId,
    status: evaluation.status,
    evaluatedAt: evaluation.evaluatedAt,
    timeZone: evaluation.timeZone,
    session: evaluation.session,
    reason: evaluation.reason ?? null,
    provenance: {
      catalog,
      issuer,
      venueMapping: mappedVenue.sourceUrl,
      calendar: calendar ? {
        id: calendar.calendarId,
        effectiveFrom: calendar.effectiveFrom,
        effectiveThrough: calendar.effectiveThrough,
        evidenceObservedOn: calendar.evidenceObservedOn,
        sourceUrls: evaluation.sourceUrls,
      } : null,
    },
  };
}
