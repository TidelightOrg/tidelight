import test from "node:test";
import assert from "node:assert/strict";
import {
  getBitgetInstrumentCatalog,
  resetBitgetInstrumentCatalogCache,
} from "../lib/bitget-instrument-catalog.ts";
import {
  buildMarketInstrumentId,
  isMarketInstrumentDescriptorV1,
} from "../lib/market-instrument-schema.ts";

const ISIN_NVDA = "US67066G1040";
const baseTime = Date.parse("2026-12-11T11:00:00.000Z");

function responseFor(url, now, overrides = {}) {
  const parsed = new URL(url);
  const category = parsed.searchParams.get("category");
  let data = [];
  if (parsed.pathname.endsWith("/market/instruments") && category === "SPOT") {
    data = [
      { category: "SPOT", symbol: "RNVDAUSDT", baseCoin: "rNVDA", quoteCoin: "USDT", fullName: "Nvidia", symbolType: "stock", instrumentType: "stock", marketRegion: "US", isin: ISIN_NVDA, isReality: "yes", status: "online", launchTime: "1776914552903" },
      { category: "SPOT", symbol: "RFAKEUSDT", baseCoin: "rFAKE", quoteCoin: "USDT", symbolType: "stock", instrumentType: "stock", marketRegion: "US", isin: "US0000000000", isReality: "no", status: "offline" },
    ];
  } else if (parsed.pathname.endsWith("/market/instruments") && category === "USDT-FUTURES") {
    data = [
      { category: "USDT-FUTURES", symbol: "NVDAUSDT", baseCoin: "NVDA", quoteCoin: "USDT", fullName: "Nvidia", symbolType: "stock", instrumentType: "stock", marketRegion: "US", isin: ISIN_NVDA, isRwa: "YES", type: "perpetual", minLeverage: "1", maxLeverage: "100", status: "online", launchTime: "1769994062273" },
      { category: "USDT-FUTURES", symbol: "NVDLUSDT", baseCoin: "NVDL", quoteCoin: "USDT", fullName: "GraniteShares 2x Long NVDA Daily ETF", symbolType: "stock", instrumentType: "etf", marketRegion: "US", isin: "US38747R8271", isRwa: "YES", type: "perpetual", maxLeverage: "20", status: "online" },
      { category: "USDT-FUTURES", symbol: "TZAUSDT", baseCoin: "TZA", quoteCoin: "USDT", fullName: "Direxion Small Cap Bear 3X ETF", symbolType: "stock", instrumentType: "etf", marketRegion: "US", isin: "US25461H3259", isRwa: "YES", type: "perpetual", maxLeverage: "20", status: "online" },
      { category: "USDT-FUTURES", symbol: "XYZUSDT", baseCoin: "XYZ", quoteCoin: "USDT", fullName: "Non-US Stock Perpetual", symbolType: "stock", instrumentType: "stock", marketRegion: "HK", isin: "HK0000000000", type: "perpetual", maxLeverage: "20", status: "online" },
    ];
  } else if (parsed.pathname.endsWith("/reality/market/stock-info")) {
    data = [{ symbol: "RNVDAUSDT", code: "NVDA", name: null, tradingPeriod: ["regular"], weekendTradable: "yes" }];
  }
  const envelope = { code: "00000", msg: "success", requestTime: now, data, ...overrides };
  return Response.json(envelope);
}

function mockFetch(now, mode = "normal") {
  return async (url) => {
    if (mode === "rate-limited") return new Response("{}", { status: 429 });
    if (mode === "empty") return responseFor(url, now, { data: [] });
    if (mode === "very-stale") return responseFor(url, now - 8 * 24 * 60 * 60 * 1000);
    return responseFor(url, now);
  };
}

test("Bitget Reality spot, stock perpetual, and ETF perpetual remain distinct with explicit ISIN underlyings", async () => {
  resetBitgetInstrumentCatalogCache();
  const catalog = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime), now: () => baseTime, forceRefresh: true });
  assert.equal(catalog.status, "available");
  assert.equal(catalog.coverage.realityTokens, 1);
  assert.equal(catalog.coverage.stockPerpetuals, 1);
  assert.equal(catalog.coverage.etfPerpetuals, 2);

  const spot = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "RNVDAUSDT");
  const stockPerp = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDAUSDT");
  const etfPerp = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDLUSDT");
  const inverseEtfPerp = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "TZAUSDT");
  assert.equal(spot.instrument.instrumentType, "reality_token");
  assert.deepEqual(spot.instrument.underlying, { assetId: `isin:${ISIN_NVDA}`, symbol: "NVDA", assetClass: "equity" });
  assert.equal(stockPerp.instrument.instrumentType, "us_stock_perpetual");
  assert.equal(stockPerp.instrument.underlying.assetId, `isin:${ISIN_NVDA}`);
  assert.equal(stockPerp.instrument.contract.maxLeverage, "100");
  assert.equal(stockPerp.instrument.contract.isInverse, null);
  assert.ok(stockPerp.instrument.riskFlags.includes("leveraged"));
  assert.equal(etfPerp.instrument.instrumentType, "us_etf_perpetual");
  assert.deepEqual(etfPerp.instrument.underlying, { assetId: "isin:US38747R8271", symbol: "NVDL", assetClass: "etf" });
  assert.equal(etfPerp.sourceRecord.underlyingExposure.dailyTarget, "2x daily");
  assert.ok(etfPerp.instrument.evidence.some(evidence => evidence.publisher === "GraniteShares"));
  assert.equal(inverseEtfPerp.sourceRecord.underlyingExposure.direction, "inverse");
  assert.ok(inverseEtfPerp.instrument.riskFlags.includes("inverse"));
  assert.ok(inverseEtfPerp.instrument.evidence.some(evidence => evidence.publisher === "Direxion"));
  assert.notEqual(spot.instrument.id, stockPerp.instrument.id);
  assert.notEqual(spot.instrument.id, etfPerp.instrument.id);
  assert.equal(spot.instrument.sector, null);
  assert.equal(spot.sourceRecord.underlyingCode, "NVDA");
  assert.equal(spot.instrument.evidence[1].providerTimestamp, catalog.providerTimestamp);
  for (const { instrument } of catalog.instruments) {
    assert.equal(instrument.schemaVersion, "tidelight.market-instrument/v1");
    assert.equal(isMarketInstrumentDescriptorV1(instrument), true);
    assert.equal(instrument.id, buildMarketInstrumentId(instrument));
  }
});

test("malformed provider instrument identities are skipped without failing the usable catalog", async () => {
  resetBitgetInstrumentCatalogCache();
  const fetcher = async (url) => {
    const response = await mockFetch(baseTime)(url);
    const body = await response.json();
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/market/instruments") && parsed.searchParams.get("category") === "SPOT") {
      body.data.push({ category: "SPOT", symbol: "RFAKE\ud800", baseCoin: "rFAKE", quoteCoin: "USDT", symbolType: "stock", instrumentType: "stock", marketRegion: "US", status: "online" });
    }
    return Response.json(body);
  };
  const catalog = await getBitgetInstrumentCatalog({ fetcher, now: () => baseTime, forceRefresh: true });
  assert.equal(catalog.status, "available");
  assert.equal(catalog.instruments.some(({ instrument }) => instrument.nativeInstrumentId.includes("\ud800")), false);
  assert.equal(catalog.coverage.stockTokens, 1);
});

test("non-Reality stock tokens do not infer an underlying ticker from their symbol or base coin", async () => {
  resetBitgetInstrumentCatalogCache();
  const catalog = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime), now: () => baseTime, forceRefresh: true });
  const item = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "RFAKEUSDT");
  assert.equal(item.instrument.instrumentType, "stock_token");
  assert.equal(item.instrument.underlying, null);
  assert.ok(item.instrument.riskFlags.includes("underlying_unverified"));
  assert.equal(item.sourceRecord.underlyingCode, null);
  assert.equal(item.instrument.venueStatus, "offline");
});

test("foreign-region stock perpetuals stay unclassified instead of being labeled US stocks", async () => {
  resetBitgetInstrumentCatalogCache();
  const catalog = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime), now: () => baseTime, forceRefresh: true });
  const item = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "XYZUSDT");
  assert.equal(item.instrument.instrumentType, "unknown");
  assert.deepEqual(item.instrument.underlying, { assetId: "isin:HK0000000000", symbol: "XYZ", assetClass: "equity" });
  assert.ok(item.instrument.riskFlags.includes("leveraged"));
  assert.equal(item.instrument.sector, null);
});

test("empty discovery responses preserve the prior non-empty catalog and mark it stale", async () => {
  resetBitgetInstrumentCatalogCache();
  const first = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime), now: () => baseTime, forceRefresh: true });
  const second = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime + 10_000, "empty"), now: () => baseTime + 10_000, forceRefresh: true });
  assert.equal(first.instruments.length, 6);
  assert.equal(second.status, "stale");
  assert.equal(second.instruments.length, first.instruments.length);
  assert.ok(second.warnings.some(warning => warning.includes("empty catalog")));
});

test("rate-limited feeds serve a labelled recent observation and never invent catalog entries", async () => {
  resetBitgetInstrumentCatalogCache();
  const first = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime), now: () => baseTime, forceRefresh: true });
  const second = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime + 10_000, "rate-limited"), now: () => baseTime + 10_000, forceRefresh: true });
  assert.equal(second.status, "stale");
  assert.equal(second.instruments.length, first.instruments.length);
  assert.equal(second.sourceStatus.spot, "stale");
  assert.ok(second.warnings.some(warning => warning.includes("rate limited")));

  resetBitgetInstrumentCatalogCache();
  const unavailable = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime, "rate-limited"), now: () => baseTime, forceRefresh: true });
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.instruments.length, 0);
});

test("provider observations older than seven days are not rendered without a newer cached catalog", async () => {
  resetBitgetInstrumentCatalogCache();
  const catalog = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime, "very-stale"), now: () => baseTime, forceRefresh: true });
  assert.equal(catalog.status, "unavailable");
  assert.equal(catalog.instruments.length, 0);
  assert.ok(catalog.warnings.some(warning => warning.includes("older than seven days")));
});

test("unknown feed details leave sector and inverse status unset", async () => {
  resetBitgetInstrumentCatalogCache();
  const catalog = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime), now: () => baseTime, forceRefresh: true });
  for (const { instrument } of catalog.instruments) {
    assert.equal(instrument.sector, null);
    if (instrument.contract) assert.equal(instrument.contract.isInverse, null);
  }
});
