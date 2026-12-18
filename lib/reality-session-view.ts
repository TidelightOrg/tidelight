import type { BitgetInstrumentCatalog } from "./bitget-instrument-catalog.ts";
import type { CompanyResearch } from "./sec-fundamentals.ts";
import { findDiscoveredInstrument, isResearchBitgetEvidenceKnownAt, resolveResearchSessionContext } from "./research-instrument-session.ts";
import { BITGET_CATALOG_MAX_AGE_MS, bitgetCatalogEvidenceWindow } from "./bitget-catalog-clock.ts";

type Issuer = Pick<CompanyResearch, "ticker" | "exchange" | "exchangeRecordCount" | "cik" | "issuerRecordMatchCount" | "issuerIdentityVerified" | "sourceUrl" | "retrievedAt">;

function timely(stamp: string | null | undefined, at: number, limit: number) {
  const when = typeof stamp === "string" ? Date.parse(stamp) : NaN;
  return Number.isFinite(when) && when <= at && at - when <= limit;
}

export function spotVenueSnapshot(input: {
  symbol: string;
  expectedUnderlyingTicker: string | null;
  catalog: BitgetInstrumentCatalog | null;
  issuer: Issuer | null;
  issuerFreshness: "current" | "cached" | "stale" | null;
  at: Date;
}) {
  const { symbol, expectedUnderlyingTicker, catalog, issuer, issuerFreshness, at } = input;
  const instrument = findDiscoveredInstrument(catalog, symbol, "SPOT");
  const now = at.getTime();
  const age = bitgetCatalogEvidenceWindow(catalog?.staleAfterMs);
  const fresh = (stamp: string | null | undefined) => timely(stamp, now, age);
  const freshFeed = catalog?.provider === "Bitget" && catalog.status === "available"
    && catalog.sourceStatus?.spot === "available" && catalog.sourceStatus?.reality === "available"
    && Number.isFinite(catalog.staleAfterMs) && age > 0 && fresh(catalog.observedAt) && fresh(catalog.providerTimestamp);
  const exactSources = instrument && ["catalog", "reference"].every(kind => {
    const evidence = instrument.evidence.filter(item => item.kind === kind);
    const entry = evidence[0];
    const url = kind === "catalog"
      ? `https://api.bitget.com/api/v3/market/instruments?category=SPOT&symbol=${encodeURIComponent(symbol)}`
      : `https://api.bitget.com/api/v3/reality/market/stock-info?symbol=${encodeURIComponent(symbol)}`;
    const recordId = kind === "catalog" ? `SPOT:${symbol}` : `reality-stock-info:${symbol}`;
    return evidence.length === 1 && entry.recordId === recordId && entry.publisher === "Bitget" && entry.sourceUrl === url
      && isResearchBitgetEvidenceKnownAt(entry, at, age);
  });
  const record = instrument && catalog?.instruments.find(row => row?.instrument === instrument)?.sourceRecord;
  const sameListing = record && instrument && record.category === "SPOT" && record.symbol === symbol
    && record.marketRegion === "US"
    && ((record.instrumentType === "stock" && record.symbolType === "stock" && instrument.underlying?.assetClass === "equity")
      || (record.instrumentType === "etf" && record.symbolType === "etf" && instrument.underlying?.assetClass === "etf"))
    && typeof record.isReality === "string" && record.isReality.toLowerCase() === "yes"
    && record.baseCoin === instrument.baseUnit && record.quoteCoin === instrument.quoteCurrency
    && typeof record.isin === "string" && /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(record.isin)
    && instrument.underlying?.assetId === `isin:${record.isin}` && record.underlyingCode === instrument.underlying.symbol
    && !instrument.riskFlags.some(flag => flag === "underlying_unverified" || flag === "session_unverified");
  const underlying = freshFeed && exactSources && sameListing
    && instrument?.providerId === "bitget" && instrument.venueId === "bitget"
    && instrument.venueProductId === "SPOT" && instrument.instrumentType === "reality_token"
    && instrument.underlying && instrument.underlying.symbol.toUpperCase() === expectedUnderlyingTicker?.trim().toUpperCase()
    ? instrument.underlying : null;
  const issuerCurrent = !!issuer && timely(issuer.retrievedAt, now, BITGET_CATALOG_MAX_AGE_MS);
  const context = resolveResearchSessionContext({
    instrument: typeof expectedUnderlyingTicker === "string" && expectedUnderlyingTicker.trim() && exactSources && sameListing ? instrument : null,
    catalogStatus: catalog?.status === "available" && !freshFeed ? "stale" : catalog?.status ?? null,
    expectedUnderlyingTicker,
    issuerTicker: issuer?.ticker ?? null,
    issuerExchange: issuer?.exchange ?? null,
    issuerExchangeRecordCount: issuer?.exchangeRecordCount ?? null,
    issuerCik: issuer?.cik ?? null,
    issuerRecordMatchCount: issuer?.issuerRecordMatchCount ?? null,
    issuerIdentityVerified: issuer?.issuerIdentityVerified === true,
    issuerFreshness: issuer && !issuerCurrent ? "stale" : issuerFreshness,
    issuerSourceUrl: issuer?.sourceUrl ?? null,
    issuerRetrievedAt: issuer?.retrievedAt ?? null,
    at,
  });
  return { instrument: exactSources ? instrument : null, underlying, context };
}
