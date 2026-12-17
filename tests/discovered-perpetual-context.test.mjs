import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMarketInstrumentId } from "../lib/market-instrument-schema.ts";
import { resolveDiscoveredPerpetualContext } from "../lib/discovered-perpetual-context.ts";

const now = new Date("2026-12-07T02:00:00.000Z");

function catalogRow({ symbol = "METAUSDT", baseCoin = "META", isin = "US30303M1027", instrumentType = "stock", underlyingSymbol = baseCoin, underlyingClass = "equity", dailyTarget = null } = {}) {
  const category = "USDT-FUTURES";
  const descriptorType = instrumentType === "etf" ? "us_etf_perpetual" : "us_stock_perpetual";
  const identity = { providerId: "bitget", venueId: "bitget", venueProductId: category, nativeInstrumentId: symbol };
  const evidence = [{ kind: "catalog", sourceUrl: `https://api.bitget.com/api/v3/market/instruments?category=${category}&symbol=${symbol}`, observedAt: "2026-12-07T01:59:00.000Z", providerTimestamp: "2026-12-07T01:58:00.000Z", effectiveAt: "2026-12-06T00:00:00.000Z", publisher: "Bitget", recordId: `${category}:${symbol}` }];
  if (dailyTarget) evidence.push({ kind: "reference", sourceUrl: "https://graniteshares.com/etfs/nvd/", observedAt: "2026-12-07T01:59:00.000Z", providerTimestamp: null, effectiveAt: null, publisher: "GraniteShares", recordId: `issuer-etf-risk:${isin}` });
  return {
    status: "available",
    observedAt: "2026-12-07T01:59:00.000Z",
    providerTimestamp: "2026-12-07T01:58:00.000Z",
    sourceUrls: { instruments: "https://api.bitget.com/api/v3/market/instruments?category=USDT-FUTURES" },
    instruments: [{
      instrument: {
        schemaVersion: "tidelight.market-instrument/v1",
        id: buildMarketInstrumentId(identity),
        ...identity,
        instrumentType: descriptorType,
        underlying: isin ? { assetId: `isin:${isin}`, symbol: underlyingSymbol, assetClass: underlyingClass } : null,
        sector: null,
        quoteCurrency: "USDT",
        settlementCurrency: "USDT",
        venueStatus: "online",
        contract: { multiplier: null, settlementType: "cash", expiryDate: null, strikePrice: null, optionType: null, maxLeverage: "100", isInverse: null },
        riskFlags: ["leveraged", ...(dailyTarget?.direction === "inverse" ? ["inverse"] : []), ...(!isin ? ["underlying_unverified"] : []), "eligibility_unverified"],
        evidence,
      },
      sourceRecord: {
        category,
        symbol,
        baseCoin,
        quoteCoin: "USDT",
        fullName: "Meta Platforms, Inc.",
        instrumentType,
        isin,
        status: "online",
        underlyingExposure: dailyTarget,
      },
    }],
  };
}

function issuer(overrides = {}) {
  return {
    ticker: "META",
    cik: "0001326801",
    companyName: "Meta Platforms, Inc.",
    exchange: "Nasdaq",
    exchanges: ["Nasdaq", "Nasdaq"],
    exchangeRecordCount: 2,
    issuerRecordMatchCount: 1,
    issuerIdentityVerified: true,
    sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=1326801",
    retrievedAt: "2026-12-07T01:59:30.000Z",
    ...overrides,
  };
}

test("exact Bitget underlier and SEC identity resolve while exact duplicate exchange labels preserve raw record count", () => {
  const context = resolveDiscoveredPerpetualContext({ catalog: catalogRow(), symbol: "METAUSDT", issuer: issuer(), evaluatedAt: now });
  assert.equal(context.identity.status, "verified");
  assert.equal(context.issuer?.ticker, "META");
  assert.equal(context.issuer?.exchange, "Nasdaq");
  assert.deepEqual(context.issuer?.exchanges, ["Nasdaq", "Nasdaq"]);
  assert.equal(context.issuer?.exchangeRecordCount, 2);
  assert.equal(context.underlyingSession.venueId, "XNAS");
  assert.equal(context.underlyingSession.status, "open");
  assert.equal(context.instrument?.contractMaxLeverage, "100");
  assert.ok(context.instrument?.riskFlags.includes("eligibility_unverified"));
  assert.equal(Object.hasOwn(context, "ordersEnabled"), false);
  assert.equal(Object.hasOwn(context, "simulationEligible"), false);
});

test("conflicting SEC exchange labels remain ambiguous even when ticker and CIK match", () => {
  const context = resolveDiscoveredPerpetualContext({ catalog: catalogRow(), symbol: "METAUSDT", issuer: issuer({ exchange: null, exchanges: ["Nasdaq", "NYSE"] }), evaluatedAt: now });
  assert.equal(context.identity.status, "verified", "issuer identity may be exact while venue identity remains ambiguous");
  assert.equal(context.issuer?.exchange, null);
  assert.deepEqual(context.issuer?.exchanges, ["Nasdaq", "NYSE"]);
  assert.equal(context.issuer?.exchangeRecordCount, 2);
  assert.equal(context.underlyingSession.status, "unknown");
  assert.equal(context.underlyingSession.reason, "issuer-venue-ambiguous");
});

test("inconsistent exchange label or raw SEC record count rejects issuer and venue attribution", () => {
  for (const evidence of [
    issuer({ exchange: "NYSE" }),
    issuer({ exchangeRecordCount: 1 }),
  ]) {
    const context = resolveDiscoveredPerpetualContext({ catalog: catalogRow(), symbol: "METAUSDT", issuer: evidence, evaluatedAt: now });
    assert.equal(context.identity.status, "unknown");
    assert.equal(context.issuer, null);
    assert.equal(context.underlyingSession.status, "unknown");
  }
});

test("missing or mismatched Bitget ISIN keeps issuer identity unknown and does not request ticker inference", () => {
  const missing = resolveDiscoveredPerpetualContext({ catalog: catalogRow({ symbol: "ANDDUSDT", baseCoin: "ANDD", isin: null }), symbol: "ANDDUSDT", evaluatedAt: now });
  assert.equal(missing.identity.status, "unknown");
  assert.equal(missing.issuerLookupTicker, null);
  assert.equal(missing.instrument?.underlying, null);
  assert.match(missing.identity.reason, /ISIN and ticker/);

  const mismatchCatalog = catalogRow();
  mismatchCatalog.instruments[0].sourceRecord.isin = "US0000000000";
  const mismatch = resolveDiscoveredPerpetualContext({ catalog: mismatchCatalog, symbol: "METAUSDT", evaluatedAt: now });
  assert.equal(mismatch.identity.status, "unknown");
  assert.equal(mismatch.issuerLookupTicker, null);
});

test("stale catalog and mismatched SEC issuer records fail closed", () => {
  const staleCatalog = catalogRow();
  staleCatalog.status = "stale";
  const stale = resolveDiscoveredPerpetualContext({ catalog: staleCatalog, symbol: "METAUSDT", issuer: issuer(), evaluatedAt: now });
  assert.equal(stale.identity.status, "unknown");
  assert.equal(stale.issuer, null);
  assert.equal(stale.issuerLookupTicker, null);

  const wrongIssuer = resolveDiscoveredPerpetualContext({ catalog: catalogRow(), symbol: "METAUSDT", issuer: issuer({ ticker: "META.A" }), evaluatedAt: now });
  assert.equal(wrongIssuer.identity.status, "unknown");
  assert.equal(wrongIssuer.issuer, null);

  const wrongCik = resolveDiscoveredPerpetualContext({ catalog: catalogRow(), symbol: "METAUSDT", issuer: issuer({ cik: "0001326802" }), evaluatedAt: now });
  assert.equal(wrongCik.identity.status, "unknown");
  assert.equal(wrongCik.issuer, null);

  const futureEvidence = resolveDiscoveredPerpetualContext({ catalog: catalogRow(), symbol: "METAUSDT", issuer: issuer({ retrievedAt: "2026-12-07T02:00:01.000Z" }), evaluatedAt: now });
  assert.equal(futureEvidence.identity.status, "unknown");
  assert.equal(futureEvidence.issuer, null);
});

test("a current perpetual feed remains usable when an unrelated catalog feed is partial", () => {
  const partialCatalog = catalogRow();
  partialCatalog.status = "partial";
  partialCatalog.sourceStatus = { usdtFutures: "available", spot: "unavailable", reality: "available" };
  const context = resolveDiscoveredPerpetualContext({ catalog: partialCatalog, symbol: "METAUSDT", issuer: issuer(), evaluatedAt: now });
  assert.equal(context.identity.status, "verified");
  assert.equal(context.catalog.status, "partial");
  assert.equal(context.catalog.perpetualFeedStatus, "available");
});

test("verified ETF daily exposure stays separate from Bitget contract leverage", () => {
  const nvd = catalogRow({ symbol: "NVDUSDT", baseCoin: "NVD", isin: "US38747R6291", instrumentType: "etf", underlyingSymbol: "NVD", underlyingClass: "etf", dailyTarget: { dailyTarget: "−2x daily", direction: "inverse", sourceUrl: "https://graniteshares.com/etfs/nvd/", publisher: "GraniteShares" } });
  const context = resolveDiscoveredPerpetualContext({ catalog: nvd, symbol: "NVDUSDT", issuer: issuer({ ticker: "NVD", cik: "0000000001", companyName: "GraniteShares ETF Trust", exchange: null, exchanges: [], exchangeRecordCount: 0, sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=1" }), evaluatedAt: now });
  assert.equal(context.instrument?.contractMaxLeverage, "100");
  assert.equal(context.instrument?.underlyingExposure?.dailyTarget, "−2x daily");
  assert.equal(context.instrument?.underlyingExposure?.direction, "inverse");
  assert.equal(context.instrument?.underlying?.assetClass, "etf");
  assert.equal(context.underlyingSession.reason, "underlying-not-equity");
});

test("read-only API and UI context do not call account or order paths", () => {
  const route = readFileSync(new URL("../app/api/market/instrument-context/[symbol]/route.ts", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../app/ui/discovered-perpetual-context.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(route, /createAdminClient|supabase|futures_paper|live-order|placeOrder/i);
  assert.doesNotMatch(ui, /createClient|supabase|placeOrder|simulationEligible|ordersEnabled/i);
});

test("Futures context cannot present a cash-session label before the product's catalog evidence takes effect", () => {
  const catalog = catalogRow();
  catalog.instruments[0].instrument.evidence[0].effectiveAt = "2026-12-08T00:00:00.000Z";
  const result = resolveDiscoveredPerpetualContext({ catalog, symbol: "METAUSDT", issuer: issuer(), evaluatedAt: now });
  assert.equal(result.underlyingSession.status, "unknown");
  assert.equal(result.underlyingSession.venueId, null);
  assert.equal(result.underlyingSession.reason, "catalog-not-current");
  assert.equal(result.issuerLookupTicker, null);
  assert.equal(result.identity.status, "unknown");
  assert.equal(result.issuer, null);
});

test("Futures wrapper withholds unsupported catalog provenance and malformed SEC evidence before claiming identity", () => {
  for (const mutate of [
    evidence => { evidence.recordId = "USDT-FUTURES:AMDUSDT"; },
    evidence => { evidence.publisher = "Other"; },
  ]) {
    const catalog = catalogRow();
    mutate(catalog.instruments[0].instrument.evidence[0]);
    const result = resolveDiscoveredPerpetualContext({ catalog, symbol: "METAUSDT", issuer: issuer(), evaluatedAt: now });
    assert.equal(result.issuerLookupTicker, null);
    assert.equal(result.identity.status, "unknown");
    assert.equal(result.underlyingSession.status, "unknown");
  }
  for (const patch of [
    { retrievedAt: "2026-12-07T02:00:00.000000001Z" },
    { retrievedAt: "2026-02-29T00:00:00.000Z" },
    { sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=1326801&CIK=2" },
    { sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=1326801e0" },
    { sourceUrl: "https://www.sec.gov:444/edgar/browse/?CIK=1326801" },
    { exchanges: { exchange: "Nasdaq" } },
  ]) {
    const result = resolveDiscoveredPerpetualContext({ catalog: catalogRow(), symbol: "METAUSDT", issuer: issuer(patch), evaluatedAt: now });
    assert.equal(result.identity.status, "unknown", JSON.stringify(patch));
    assert.equal(result.issuer, null, JSON.stringify(patch));
    assert.equal(result.underlyingSession.status, "unknown", JSON.stringify(patch));
  }
  const unresolved = catalogRow();
  unresolved.instruments[0].instrument.riskFlags.push("session_unverified");
  const result = resolveDiscoveredPerpetualContext({ catalog: unresolved, symbol: "METAUSDT", issuer: issuer(), evaluatedAt: now });
  assert.equal(result.underlyingSession.status, "unknown");
  assert.equal(result.underlyingSession.reason, "hours-unverified");
});
