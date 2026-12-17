import {
  isMarketInstrumentDescriptorV1,
  type MarketInstrumentDescriptorV1,
} from "./market-instrument-schema.ts";
import {
  currentResearchCatalogSources,
  researchIssuerSourceStatus,
  resolveResearchSessionContext,
  type ResearchSessionContext,
} from "./research-instrument-session.ts";
import { bitgetCatalogEvidenceWindow } from "./bitget-catalog-clock.ts";

const VALID_ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const VALID_TICKER = /^[A-Z][A-Z0-9.]{0,9}$/;

type CatalogIssuerEvidence = {
  ticker: string;
  cik: string;
  companyName: string;
  exchange: string | null;
  exchanges: string[];
  exchangeRecordCount: number;
  issuerRecordMatchCount: number;
  issuerIdentityVerified: boolean;
  sourceUrl: string;
  retrievedAt: string;
};

export type DiscoveredPerpetualContext = {
  evaluatedAt: string;
  catalog: {
    status: string;
    perpetualFeedStatus: string;
    observedAt: string | null;
    providerTimestamp: string | null;
    instrumentsSourceUrl: string | null;
  };
  instrument: null | {
    symbol: string;
    productType: "US stock perpetual" | "US ETF perpetual" | "Unclassified perpetual";
    productId: string | null;
    fullName: string | null;
    venueStatus: string | null;
    underlying: { assetId: string; symbol: string; assetClass: string } | null;
    contractMaxLeverage: string | null;
    riskFlags: string[];
    underlyingExposure: null | { dailyTarget: string; direction: "long" | "inverse"; sourceUrl: string; publisher: string };
    sources: Array<{ sourceUrl: string; observedAt: string; providerTimestamp: string | null; effectiveAt: string | null; publisher: string | null }>;
    bitgetProductSourceUrl: string | null;
  };
  identity: {
    status: "verified" | "unknown";
    reason: string | null;
  };
  issuer: null | {
    ticker: string;
    cik: string;
    companyName: string;
    exchange: string | null;
    exchanges: string[];
    exchangeRecordCount: number;
    sourceUrl: string;
    retrievedAt: string;
  };
  underlyingSession: ResearchSessionContext;
  issuerLookupTicker: string | null;
};

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isBitgetSourceUrl(value: string): boolean {
  try {
    const source = new URL(value);
    return source.protocol === "https:" && (source.hostname === "api.bitget.com" || source.hostname === "www.bitget.com");
  } catch {
    return false;
  }
}

function exactCatalogRow(catalog: unknown, symbol: string): { catalog: Record<string, unknown>; instrument: MarketInstrumentDescriptorV1; sourceRecord: Record<string, unknown> | null } | null {
  const catalogRecord = object(catalog);
  const rows = catalogRecord?.instruments;
  if (!Array.isArray(rows)) return null;
  const normalizedSymbol = symbol.trim().toUpperCase();
  const matches = rows.flatMap((raw) => {
    const row = object(raw);
    const instrument = row?.instrument;
    if (!isMarketInstrumentDescriptorV1(instrument)) return [];
    if (instrument.nativeInstrumentId.toUpperCase() !== normalizedSymbol || (instrument.venueProductId ?? "").toUpperCase() !== "USDT-FUTURES") return [];
    return [{ instrument, sourceRecord: object(row?.sourceRecord) }];
  });
  if (matches.length !== 1) return null;
  return { catalog: catalogRecord!, ...matches[0] };
}

function issuerRecordMatches(value: CatalogIssuerEvidence | null, ticker: string, evaluatedAt: Date): boolean {
  if (!value || !value.issuerIdentityVerified || value.issuerRecordMatchCount !== 1) return false;
  if (!Array.isArray(value.exchanges) || Array.from(value.exchanges).some(exchange =>
    typeof exchange !== "string" || !exchange || exchange.trim() !== exchange) || value.exchangeRecordCount !== value.exchanges.length) return false;
  const distinctExchanges = [...new Set(value.exchanges)];
  const exchangeFromRecords = distinctExchanges.length === 1 ? distinctExchanges[0] : null;
  if (value.exchange !== exchangeFromRecords) return false;
  if (typeof value.ticker !== "string" || value.ticker.trim().toUpperCase() !== ticker || !text(value.companyName)) return false;
  return researchIssuerSourceStatus({ sourceUrl: value.sourceUrl, cik: value.cik, retrievedAt: value.retrievedAt, evaluatedAt }) === "verified";
}

function catalogStatus(catalog: Record<string, unknown> | null): string {
  return text(catalog?.status) ?? "unavailable";
}

function usdtFuturesStatus(catalog: Record<string, unknown> | null, fallback: string): string {
  return text(object(catalog?.sourceStatus)?.usdtFutures) ?? fallback;
}

export function resolveDiscoveredPerpetualContext(input: {
  catalog: unknown;
  symbol: string;
  issuer?: CatalogIssuerEvidence | null;
  issuerAttempted?: boolean;
  evaluatedAt: Date;
}): DiscoveredPerpetualContext {
  const at = Number.isFinite(input.evaluatedAt.getTime()) ? input.evaluatedAt : new Date(0);
  const catalogRecord = object(input.catalog);
  const status = catalogStatus(catalogRecord);
  const perpetualStatus = usdtFuturesStatus(catalogRecord, status);
  const entry = exactCatalogRow(input.catalog, input.symbol);
  const sourceRecord = entry?.sourceRecord;
  const descriptor = entry?.instrument ?? null;
  const maxAgeMs = bitgetCatalogEvidenceWindow(catalogRecord?.staleAfterMs);
  const sourceUrl = descriptor ? currentResearchCatalogSources(descriptor, at, maxAgeMs)[0] ?? null : null;
  const productSourceRecordUrl = text(catalogRecord?.sourceUrls && object(catalogRecord.sourceUrls)?.instruments);
  const sources = descriptor?.evidence.filter((item) => isBitgetSourceUrl(item.sourceUrl)).map((item) => ({
    sourceUrl: item.sourceUrl,
    observedAt: item.observedAt,
    providerTimestamp: item.providerTimestamp,
    effectiveAt: item.effectiveAt,
    publisher: item.publisher ?? null,
  })) ?? [];
  const rawType = text(sourceRecord?.instrumentType)?.toLowerCase();
  const expectedType = rawType === "stock" ? "us_stock_perpetual" : rawType === "etf" ? "us_etf_perpetual" : null;
  const productType: "US stock perpetual" | "US ETF perpetual" | "Unclassified perpetual" = descriptor?.instrumentType === "us_stock_perpetual"
    ? "US stock perpetual"
    : descriptor?.instrumentType === "us_etf_perpetual" ? "US ETF perpetual" : "Unclassified perpetual";
  const underlying = descriptor?.underlying ? {
    assetId: descriptor.underlying.assetId,
    symbol: descriptor.underlying.symbol,
    assetClass: descriptor.underlying.assetClass,
  } : null;
  const exposureRecord = object(sourceRecord?.underlyingExposure);
  const exposureDirection = exposureRecord?.direction;
  const underlyingExposure: NonNullable<DiscoveredPerpetualContext["instrument"]>["underlyingExposure"] = exposureRecord
    && (exposureDirection === "long" || exposureDirection === "inverse")
    && typeof exposureRecord.dailyTarget === "string"
    && typeof exposureRecord.sourceUrl === "string"
    && isHttpsIssuerOrFundUrl(exposureRecord.sourceUrl)
    && typeof exposureRecord.publisher === "string"
    ? { dailyTarget: exposureRecord.dailyTarget, direction: exposureDirection, sourceUrl: exposureRecord.sourceUrl, publisher: exposureRecord.publisher }
    : null;
  const instrument = descriptor ? {
    symbol: descriptor.nativeInstrumentId,
    productType,
    productId: descriptor.venueProductId,
    fullName: text(sourceRecord?.fullName),
    venueStatus: descriptor.venueStatus,
    underlying,
    contractMaxLeverage: descriptor.contract?.maxLeverage ?? null,
    riskFlags: descriptor.riskFlags,
    underlyingExposure,
    sources,
    bitgetProductSourceUrl: sourceUrl ?? (productSourceRecordUrl && isBitgetSourceUrl(productSourceRecordUrl) ? productSourceRecordUrl : null),
  } : null;

  let reason: string | null = null;
  let lookupTicker: string | null = null;
  const catalogCurrent = perpetualStatus === "available";
  const baseTicker = underlying?.symbol.toUpperCase() ?? null;
  const isin = text(sourceRecord?.isin)?.toUpperCase() ?? null;
  const exactInstrumentIdentity = Boolean(
    descriptor
    && sourceRecord
    && descriptor.providerId.toLowerCase() === "bitget"
    && descriptor.venueId?.toLowerCase() === "bitget"
    && descriptor.venueProductId === "USDT-FUTURES"
    && descriptor.nativeInstrumentId.toUpperCase() === input.symbol.trim().toUpperCase()
    && sourceRecord.category === "USDT-FUTURES"
    && text(sourceRecord.symbol)?.toUpperCase() === descriptor.nativeInstrumentId.toUpperCase()
    && expectedType !== null
    && descriptor.instrumentType === expectedType
    && !descriptor.riskFlags.includes("underlying_unverified")
    && underlying !== null
    && underlying.assetId === `isin:${isin}`
    && isin !== null
    && VALID_ISIN.test(isin)
    && baseTicker !== null
    && VALID_TICKER.test(baseTicker)
    && text(sourceRecord.baseCoin)?.toUpperCase() === baseTicker
    && ((rawType === "stock" && underlying.assetClass === "equity") || (rawType === "etf" && underlying.assetClass === "etf"))
    && sourceUrl !== null,
  );

  if (!catalogCurrent) reason = perpetualStatus === "stale" || perpetualStatus === "partial" ? "The latest Bitget USDT-FUTURES feed is stale or partial." : "The current Bitget USDT-FUTURES feed is unavailable or empty.";
  else if (!descriptor) reason = "No unique exact Bitget USDT-FUTURES instrument record is available for this symbol.";
  else if (!sourceUrl) reason = "The contract’s Bitget catalog evidence was not current or could not be verified at evaluation.";
  else if (!exactInstrumentIdentity && !underlying) reason = "Bitget did not provide a verified underlying ISIN and ticker for this contract.";
  else if (!exactInstrumentIdentity) reason = "The discovered product type, contract, underlying, and Bitget source record do not match exactly.";
  else if (baseTicker) lookupTicker = baseTicker;

  const issuer = issuerRecordMatches(input.issuer ?? null, lookupTicker ?? "", at) && lookupTicker
    ? {
      ticker: input.issuer!.ticker,
      cik: input.issuer!.cik,
      companyName: input.issuer!.companyName,
      exchange: input.issuer!.exchange,
      exchanges: input.issuer!.exchanges,
      exchangeRecordCount: input.issuer!.exchangeRecordCount,
      sourceUrl: input.issuer!.sourceUrl,
      retrievedAt: input.issuer!.retrievedAt,
    }
    : null;
  if (exactInstrumentIdentity && catalogCurrent && !issuer) {
    reason = input.issuerAttempted ? "The SEC issuer ticker, CIK, or source record could not be verified." : "Loading exact SEC issuer identity evidence.";
  }
  if (issuer) reason = null;

  const session = resolveResearchSessionContext({
    instrument: descriptor,
    allowedInstrumentTypes: ["us_stock_perpetual", "us_etf_perpetual"],
    catalogStatus: catalogCurrent && descriptor && !sourceUrl ? "stale" : perpetualStatus,
    expectedUnderlyingTicker: exactInstrumentIdentity ? baseTicker : null,
    issuerTicker: issuer?.ticker ?? null,
    issuerExchange: issuer?.exchange ?? null,
    issuerExchanges: issuer?.exchanges,
    issuerExchangeRecordCount: issuer?.exchangeRecordCount ?? null,
    issuerCik: issuer?.cik ?? null,
    issuerRecordMatchCount: input.issuer?.issuerRecordMatchCount ?? null,
    issuerIdentityVerified: input.issuer?.issuerIdentityVerified ?? false,
    issuerFreshness: issuer ? "current" : input.issuerAttempted ? "stale" : null,
    issuerSourceUrl: issuer?.sourceUrl ?? null,
    issuerRetrievedAt: issuer?.retrievedAt ?? null,
    at,
  });
  const identityStatus = exactInstrumentIdentity && catalogCurrent && issuer ? "verified" : "unknown";
  return {
    evaluatedAt: at.toISOString(),
    catalog: {
      status,
      perpetualFeedStatus: perpetualStatus,
      observedAt: text(catalogRecord?.observedAt),
      providerTimestamp: text(catalogRecord?.providerTimestamp),
      instrumentsSourceUrl: productSourceRecordUrl && isBitgetSourceUrl(productSourceRecordUrl) ? productSourceRecordUrl : null,
    },
    instrument,
    identity: { status: identityStatus, reason },
    issuer,
    underlyingSession: session,
    issuerLookupTicker: exactInstrumentIdentity && catalogCurrent ? baseTicker : null,
  };
}

function isHttpsIssuerOrFundUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
