import {
  isMarketInstrumentDescriptorV1,
  type MarketInstrumentDescriptorV1,
  type MarketInstrumentEvidence,
} from "./market-instrument-schema.ts";
import {
  evaluateVenueMarketSession,
  SUPPORTED_MARKET_SESSION_CALENDARS,
  type VenueSessionEvaluation,
  type VenueSessionStatus,
} from "./venue-market-sessions.ts";

const BITGET_SESSION_PRODUCT: Partial<Record<MarketInstrumentDescriptorV1["instrumentType"], "SPOT" | "USDT-FUTURES">> = {
  reality_token: "SPOT",
  us_stock_perpetual: "USDT-FUTURES",
  us_etf_perpetual: "USDT-FUTURES",
};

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
    if (timestamp === null || evidenceTime(timestamp) === null) return [];
    return [Date.parse(timestamp)];
  });
  return validTimes.length ? new Date(Math.max(...validTimes)).toISOString() : null;
}

function evidenceTime(value: unknown) {
  if (typeof value !== "string") return null;
  const stamp = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!stamp) return null;
  const year = Number(stamp[1]), month = Number(stamp[2]), day = Number(stamp[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (year < 1 || !days || day < 1 || day > days || Number(stamp[4]) > 23
    || Number(stamp[5]) > 59 || Number(stamp[6]) > 59
    || Number(stamp[9] ?? 0) > 23 || Number(stamp[10] ?? 0) > 59) return null;
  const ms = Date.parse(value);
  if (!Number.isSafeInteger(ms)) return null;
  const subMilliseconds = (stamp[7] ?? "").slice(3).padEnd(6, "0");
  return BigInt(ms) * BigInt(1_000_000) + BigInt(subMilliseconds);
}

export function isResearchBitgetEvidenceKnownAt(item: MarketInstrumentEvidence, at: Date, maxAgeMs?: number): boolean {
  const ms = at.getTime();
  if (!Number.isSafeInteger(ms)) return false;
  const evaluated = BigInt(ms) * BigInt(1_000_000);
  const observed = evidenceTime(item.observedAt);
  const published = item.providerTimestamp === null ? null : evidenceTime(item.providerTimestamp);
  const effective = item.effectiveAt === null ? null : evidenceTime(item.effectiveAt);
  if (observed === null || observed > evaluated
    || (item.providerTimestamp !== null && (published === null || published > observed))
    || (item.effectiveAt !== null && (effective === null || effective > evaluated))) return false;

  if (maxAgeMs === undefined) return true;
  if (!Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0 || published === null) return false;
  const oldest = evaluated - BigInt(maxAgeMs) * BigInt(1_000_000);
  return observed >= oldest && published >= oldest;
}

export function currentResearchCatalogSources(instrument: MarketInstrumentDescriptorV1, at: Date, maxAgeMs?: number): string[] {
  const product = BITGET_SESSION_PRODUCT[instrument.instrumentType];
  if (!product || instrument.venueProductId !== product) return [];
  const urls = new Set<string>();
  for (const item of instrument.evidence) {
    if (!item) return [];
    if (item.kind !== "catalog") continue;
    const url = new URL(item.sourceUrl);
    const categories = url.searchParams.getAll("category");
    const symbols = url.searchParams.getAll("symbol");
    if (url.origin !== "https://api.bitget.com" || url.username || url.password
      || url.pathname !== "/api/v3/market/instruments"
      || categories.length !== 1 || categories[0] !== product
      || symbols.length !== 1 || symbols[0] !== instrument.nativeInstrumentId
      || item.publisher !== "Bitget" || item.recordId !== `${product}:${instrument.nativeInstrumentId}`) return [];
    if (!isResearchBitgetEvidenceKnownAt(item, at, maxAgeMs)) return [];
    urls.add(item.sourceUrl);
  }
  return [...urls];
}

function positiveCik(value: unknown) {
  return typeof value === "string" && /^\d{1,10}$/.test(value) ? value.replace(/^0+/, "") || null : null;
}

export function researchIssuerSourceStatus(value: {
  sourceUrl: unknown;
  cik: unknown;
  retrievedAt: unknown;
  evaluatedAt: Date;
}) {
  const ms = value.evaluatedAt.getTime();
  const retrieved = evidenceTime(value.retrievedAt);
  if (typeof value.sourceUrl !== "string" || retrieved === null || !Number.isSafeInteger(ms)
    || retrieved > BigInt(ms) * BigInt(1_000_000)) return "issuer-unavailable" as const;
  try {
    const source = new URL(value.sourceUrl);
    if (source.origin !== "https://www.sec.gov" || source.pathname !== "/edgar/browse/"
      || source.username || source.password) return "issuer-unavailable" as const;
    const cik = positiveCik(value.cik);
    const sourceCiks = [...source.searchParams].filter(([key]) => key.toUpperCase() === "CIK");
    if (!cik || sourceCiks.length !== 1 || sourceCiks[0][0] !== "CIK" || positiveCik(sourceCiks[0][1]) !== cik) {
      return "issuer-identity-mismatch" as const;
    }
    return "verified" as const;
  } catch {
    return "issuer-unavailable" as const;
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
  const exchangeRecords = Array.isArray(issuerExchanges) && Array.from(issuerExchanges).every(exchange =>
    typeof exchange === "string" && exchange.length > 0 && exchange.trim() === exchange) ? issuerExchanges : null;
  const distinctExchanges = exchangeRecords ? [...new Set(exchangeRecords)] : null;
  const resolvedExchange = distinctExchanges?.length === 1 ? distinctExchanges[0] : issuerExchanges === undefined ? issuerExchange : null;
  const issuer = { sourceUrl: issuerSourceUrl, cik: issuerCik, ticker: issuerTicker, exchange: resolvedExchange, exchangeRecordCount: issuerExchangeRecordCount, recordMatchCount: issuerRecordMatchCount, retrievedAt: issuerRetrievedAt, effectiveAt: null } as const;
  if (catalogStatus !== "available") {
    return unknownContext({ at, reason: catalogStatus === "empty" || catalogStatus === "unavailable" || catalogStatus === null ? "catalog-unavailable" : "catalog-not-current", issuer });
  }
  if (!isMarketInstrumentDescriptorV1(value)) return unknownContext({ at, reason: "instrument-unavailable", issuer });

  if (value.providerId.toLowerCase() !== "bitget" || value.venueId?.toLowerCase() !== "bitget") {
    return unknownContext({ at, reason: "instrument-provider-unverified", issuer });
  }
  const allowedTypes = allowedInstrumentTypes ?? ["reality_token"];
  if (!allowedTypes.includes(value.instrumentType) || BITGET_SESSION_PRODUCT[value.instrumentType] !== value.venueProductId) {
    return unknownContext({ at, reason: "instrument-type-unverified", issuer });
  }
  const catalog = currentResearchCatalogSources(value, at);
  if (!catalog.length) return unknownContext({ at, reason: "catalog-not-current", issuer });
  if (!value.underlying || value.riskFlags.includes("underlying_unverified")) {
    return unknownContext({ at, reason: "underlying-identity-unverified", catalog, issuer });
  }
  if (value.underlying.assetClass !== "equity" || value.instrumentType === "us_etf_perpetual") {
    return unknownContext({ at, reason: "underlying-not-equity", catalog, issuer });
  }
  if (value.riskFlags.includes("session_unverified")) return unknownContext({ at, reason: "hours-unverified", catalog, issuer });
  if (expectedUnderlyingTicker && value.underlying.symbol.toUpperCase() !== expectedUnderlyingTicker.trim().toUpperCase()) {
    return unknownContext({ at, reason: "underlying-identity-mismatch", catalog, issuer });
  }
  if (!issuerTicker || !issuerCik || !issuerRetrievedAt || !issuerSourceUrl) return unknownContext({ at, reason: "issuer-unavailable", catalog, issuer });
  if (issuerFreshness === "stale") return unknownContext({ at, reason: "issuer-stale", catalog, issuer });
  if (issuerFreshness !== "current" && issuerFreshness !== "cached") return unknownContext({ at, reason: "issuer-unavailable", catalog, issuer });
  if (issuerRecordMatchCount !== 1) return unknownContext({ at, reason: issuerRecordMatchCount === null ? "issuer-unavailable" : issuerRecordMatchCount === 0 ? "issuer-record-missing" : "issuer-record-ambiguous", catalog, issuer });
  if (!issuerIdentityVerified) return unknownContext({ at, reason: "issuer-identity-mismatch", catalog, issuer });
  const sourceStatus = researchIssuerSourceStatus({ sourceUrl: issuerSourceUrl, cik: issuerCik, retrievedAt: issuerRetrievedAt, evaluatedAt: at });
  if (sourceStatus !== "verified") return unknownContext({ at, reason: sourceStatus, catalog, issuer });
  if (issuerTicker.trim().toUpperCase() !== value.underlying.symbol.toUpperCase()) {
    return unknownContext({ at, reason: "issuer-identity-mismatch", catalog, issuer });
  }
  if (issuerExchanges !== undefined && (!exchangeRecords || issuerExchangeRecordCount !== exchangeRecords.length
    || issuerExchange !== resolvedExchange)) return unknownContext({ at, reason: "issuer-venue-unverified", catalog, issuer });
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
