import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const catalogUi = readFileSync(new URL("../app/ui/bitget-instrument-catalog.tsx", import.meta.url), "utf8");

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
      { category: "USDT-FUTURES", symbol: "NVDUSDT", baseCoin: "NVD", quoteCoin: "USDT", fullName: "GraniteShares 2x Short NVDA Daily ETF", symbolType: "stock", instrumentType: "etf", marketRegion: "US", isin: "US38747R6291", isRwa: "YES", type: "perpetual", minLeverage: "1", maxLeverage: "20", status: "online" },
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

function mockFetch(now, mode = "normal", mutateFutures = (rows) => rows) {
  return async (url) => {
    const parsed = new URL(url);
    if (mode === "rate-limited") return new Response("{}", { status: 429 });
    if (mode === "empty") return responseFor(url, now, { data: [] });
    if (mode === "very-stale") return responseFor(url, now - 8 * 24 * 60 * 60 * 1000);
    const response = await responseFor(url, now);
    if (parsed.pathname.endsWith("/market/instruments") && parsed.searchParams.get("category") === "USDT-FUTURES") {
      const body = await response.json();
      body.data = mutateFutures(body.data);
      return Response.json(body);
    }
    return response;
  };
}

test("Bitget Reality spot, stock perpetual, and ETF perpetual remain distinct with explicit ISIN underlyings", async () => {
  resetBitgetInstrumentCatalogCache();
  const catalog = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime), now: () => baseTime, forceRefresh: true });
  assert.equal(catalog.status, "available");
  assert.equal(catalog.coverage.realityTokens, 1);
  assert.equal(catalog.coverage.stockPerpetuals, 1);
  assert.equal(catalog.coverage.etfPerpetuals, 3);

  const spot = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "RNVDAUSDT");
  const stockPerp = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDAUSDT");
  const inverseNvdaEtfPerp = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDUSDT");
  const etfPerp = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDLUSDT");
  const inverseEtfPerp = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "TZAUSDT");
  assert.equal(spot.instrument.instrumentType, "reality_token");
  assert.equal(spot.instrument.baseUnit, "rNVDA");
  assert.equal(spot.instrument.priceUnit, "USDT");
  assert.deepEqual(spot.instrument.underlying, { assetId: `isin:${ISIN_NVDA}`, symbol: "NVDA", assetClass: "equity" });
  assert.equal(stockPerp.instrument.instrumentType, "us_stock_perpetual");
  assert.equal(stockPerp.instrument.underlying.assetId, `isin:${ISIN_NVDA}`);
  assert.equal(stockPerp.instrument.contract.maxLeverage, "100");
  assert.equal(stockPerp.instrument.contract.isInverse, null);
  assert.ok(stockPerp.instrument.riskFlags.includes("leveraged"));
  assert.equal(inverseNvdaEtfPerp.instrument.instrumentType, "us_etf_perpetual");
  assert.equal(inverseNvdaEtfPerp.instrument.venueProductId, "USDT-FUTURES");
  assert.equal(inverseNvdaEtfPerp.instrument.nativeInstrumentId, "NVDUSDT");
  assert.deepEqual(inverseNvdaEtfPerp.instrument.underlying, { assetId: "isin:US38747R6291", symbol: "NVD", assetClass: "etf" });
  assert.equal(inverseNvdaEtfPerp.sourceRecord.baseCoin, "NVD");
  assert.equal(inverseNvdaEtfPerp.sourceRecord.rawProviderRecord.baseCoin, "NVD");
  assert.equal(inverseNvdaEtfPerp.sourceRecord.isin, "US38747R6291");
  assert.equal(inverseNvdaEtfPerp.instrument.contract.maxLeverage, "20");
  assert.equal(inverseNvdaEtfPerp.instrument.contract.isInverse, null);
  assert.equal(inverseNvdaEtfPerp.sourceRecord.underlyingExposure.dailyTarget, "−2x daily");
  assert.equal(inverseNvdaEtfPerp.sourceRecord.underlyingExposure.direction, "inverse");
  assert.ok(inverseNvdaEtfPerp.instrument.riskFlags.includes("inverse"));
  assert.ok(inverseNvdaEtfPerp.instrument.evidence.some(evidence => evidence.sourceUrl === "https://graniteshares.com/etfs/nvd/"));
  assert.equal(etfPerp.instrument.instrumentType, "us_etf_perpetual");
  assert.deepEqual(etfPerp.instrument.underlying, { assetId: "isin:US38747R8271", symbol: "NVDL", assetClass: "etf" });
  assert.equal(etfPerp.sourceRecord.underlyingExposure.dailyTarget, "2x daily");
  assert.equal(etfPerp.sourceRecord.underlyingExposure.direction, "long");
  assert.equal(etfPerp.instrument.contract.maxLeverage, "20");
  assert.equal(etfPerp.instrument.contract.isInverse, null);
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

test("GraniteShares NVD inverse risk requires the exact Bitget product identity and ISIN", async () => {
  const cases = [
    {
      label: "wrong symbol",
      mutate: (rows) => rows.map((row) => row.symbol === "NVDUSDT" ? { ...row, symbol: "OTHERUSDT" } : row),
      symbol: "OTHERUSDT",
      isin: "US38747R6291",
    },
    {
      label: "wrong ISIN",
      mutate: (rows) => rows.map((row) => row.symbol === "NVDUSDT" ? { ...row, isin: "US38747R8271" } : row),
      symbol: "NVDUSDT",
      isin: "US38747R8271",
    },
  ];

  for (const scenario of cases) {
    resetBitgetInstrumentCatalogCache();
    const catalog = await getBitgetInstrumentCatalog({
      fetcher: mockFetch(baseTime, "normal", scenario.mutate),
      now: () => baseTime,
      forceRefresh: true,
    });
    const item = catalog.instruments.find(({ instrument }) => instrument.nativeInstrumentId === scenario.symbol);
    assert.ok(item, scenario.label);
    assert.equal(item.sourceRecord.isin, scenario.isin, scenario.label);
    assert.equal(item.sourceRecord.underlyingExposure, null, scenario.label);
    assert.equal(item.instrument.riskFlags.includes("inverse"), false, scenario.label);
  }
});

test("UI separates Bitget contract leverage from underlying ETF daily exposure", () => {
  assert.match(catalogUi, /risks\.push\(`Bitget contract max leverage/);
  assert.match(catalogUi, /risks\.push\(`Underlying ETF daily exposure/);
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

test("Bitget duplicate product rows are deduplicated while raw records and an audit warning are retained", async () => {
  resetBitgetInstrumentCatalogCache();
  const underlyingFetcher = mockFetch(baseTime);
  const fetcher = async url => {
    const response = await underlyingFetcher(url);
    const parsed = new URL(url);
    if (!parsed.pathname.endsWith("/market/instruments") || parsed.searchParams.get("category") !== "SPOT") return response;
    const body = await response.json();
    body.data.push({ ...body.data[0] });
    return Response.json(body);
  };
  const catalog = await getBitgetInstrumentCatalog({ fetcher, now: () => baseTime, forceRefresh: true });
  const spotRows = catalog.instruments.filter(({ instrument }) => instrument.venueProductId === "SPOT" && instrument.nativeInstrumentId === "RNVDAUSDT");
  assert.equal(spotRows.length, 1);
  assert.equal(spotRows[0].sourceRecord.rawProviderRecord.duplicateProviderRecords.length, 1);
  assert.ok(catalog.warnings.some(warning => warning.includes("Duplicate Bitget product identities")));
});

test("Bitget product rows with conflicting quote currencies fail closed for that identity", async () => {
  resetBitgetInstrumentCatalogCache();
  const underlyingFetcher = mockFetch(baseTime);
  const fetcher = async url => {
    const response = await underlyingFetcher(url);
    const parsed = new URL(url);
    if (!parsed.pathname.endsWith("/market/instruments") || parsed.searchParams.get("category") !== "SPOT") return response;
    const body = await response.json();
    body.data.push({ ...body.data[0], quoteCoin: "USDC" });
    return Response.json(body);
  };
  const catalog = await getBitgetInstrumentCatalog({ fetcher, now: () => baseTime, forceRefresh: true });
  assert.equal(catalog.status, "partial");
  assert.equal(catalog.instruments.some(({ instrument }) => instrument.nativeInstrumentId === "RNVDAUSDT" && instrument.venueProductId === "SPOT"), false);
  assert.ok(catalog.warnings.some(warning => warning.includes("quote currency mismatch")));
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
  assert.equal(first.instruments.length, 7);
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

test("an older provider clock cannot replace a more recent catalog even within the freshness window", async () => {
  resetBitgetInstrumentCatalogCache();
  await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime), now: () => baseTime, forceRefresh: true });
  const olderClock = baseTime - 1000;
  const rolledBack = await getBitgetInstrumentCatalog({
    fetcher: mockFetch(olderClock, "normal", rows => rows.map(row => row.symbol === "NVDAUSDT" ? { ...row, status: "offline" } : row)),
    now: () => baseTime + 1000, forceRefresh: true,
  });
  assert.equal(rolledBack.sourceStatus.usdtFutures, "stale");
  assert.equal(rolledBack.providerTimestamp, new Date(baseTime).toISOString());
  const found = rolledBack.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDAUSDT");
  assert.equal(found.instrument.venueStatus, "online");
  assert.equal(found.instrument.evidence[0].providerTimestamp, new Date(baseTime).toISOString());
  assert.ok(rolledBack.warnings.some(text => text.includes("older")));
});

test("a misrouted category never receives another endpoint's clock, and corrupt feed cannot replace cached data", async () => {
  resetBitgetInstrumentCatalogCache();
  const misroutedRow = { category: "SPOT", symbol: "RBADUSDT", baseCoin: "rBAD", quoteCoin: "USDT", instrumentType: "stock", marketRegion: "US", isReality: "yes", status: "online" };
  const withMixed = await getBitgetInstrumentCatalog({
    fetcher: mockFetch(baseTime, "normal", rows => [...rows, misroutedRow]), now: () => baseTime, forceRefresh: true,
  });
  assert.equal(withMixed.status, "partial");
  assert.ok(withMixed.warnings.some(text => text.includes("category")));
  assert(!withMixed.instruments.some(({ instrument }) => instrument.nativeInstrumentId === "RBADUSDT"));
  const whollyMisrouted = await getBitgetInstrumentCatalog({
    fetcher: mockFetch(baseTime + 1000, "normal", () => [misroutedRow]), now: () => baseTime + 1000, forceRefresh: true,
  });
  assert.equal(whollyMisrouted.sourceStatus.usdtFutures, "stale");
  const found = whollyMisrouted.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDAUSDT");
  assert.equal(found.instrument.evidence[0].providerTimestamp, new Date(baseTime).toISOString());
  assert(!whollyMisrouted.instruments.some(({ instrument }) => instrument.nativeInstrumentId === "RBADUSDT"));
});

test("a Reality reference must match the exact native identity and conflicts cannot resolve an underlying", async () => {
  for (const alternateRows of [
    [{ symbol: "rnVDAUSDT", code: "FALSE" }],
    [{ symbol: "RNVDAUSDT", code: "NVDA" }, { symbol: "RNVDAUSDT", code: "FALSE" }],
  ]) {
    resetBitgetInstrumentCatalogCache();
    const fetcher = url => String(url).includes("/reality/market/stock-info")
      ? responseFor(url, baseTime, { data: alternateRows }) : responseFor(url, baseTime);
    const output = await getBitgetInstrumentCatalog({ fetcher, now: () => baseTime, forceRefresh: true });
    const found = output.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "RNVDAUSDT");
    assert.equal(found.instrument.underlying, null);
    assert(found.instrument.evidence.every(entry => entry.kind !== "reference"));
  }
});

test("a late result from an earlier request cannot overwrite the module's newest good response", async () => {
  resetBitgetInstrumentCatalogCache();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const slow = getBitgetInstrumentCatalog({
    fetcher: async url => { await gate; return mockFetch(baseTime)(url); },
    now: () => baseTime, forceRefresh: true,
  });
  const newerTime = baseTime + 5000;
  const newer = await getBitgetInstrumentCatalog({
    fetcher: mockFetch(newerTime), now: () => newerTime, forceRefresh: true,
  });
  release();
  await slow;
  const after = await getBitgetInstrumentCatalog({ fetcher: () => { throw new Error("should use cache"); }, now: () => newerTime + 5 });
  assert.equal(after.status, "available");
  assert.equal(after.providerTimestamp, newer.providerTimestamp);
});

test("requests started in the same millisecond still preserve newer request order", async () => {
  resetBitgetInstrumentCatalogCache();
  let release;
  let firstReads = 0, secondReads = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const first = getBitgetInstrumentCatalog({
    fetcher: async url => { await gate; return mockFetch(baseTime, "normal", rows => rows.map(row => row.symbol === "NVDAUSDT" ? { ...row, status: "offline" } : row))(url); },
    now: () => baseTime + (firstReads++ === 0 ? 0 : 250), forceRefresh: true,
  });
  const newer = await getBitgetInstrumentCatalog({
    fetcher: mockFetch(baseTime),
    now: () => baseTime + (secondReads++ === 0 ? 0 : 125),
    forceRefresh: true,
  });
  release();
  await first;
  const after = await getBitgetInstrumentCatalog({ fetcher: () => { throw new Error("should use newer cache"); }, now: () => baseTime + 1 });
  assert.equal(after.status, "available");
  assert.equal(after, newer);
  assert.equal(after.observedAt, new Date(baseTime + 125).toISOString());
  assert.equal(after.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDAUSDT").instrument.venueStatus, "online");

  const fallback = await getBitgetInstrumentCatalog({ fetcher: mockFetch(baseTime + 1000, "rate-limited"), now: () => baseTime + 1000, forceRefresh: true });
  assert.equal(fallback.status, "stale");
  assert.equal(fallback.observedAt, after.observedAt, "cached receipts are not restamped");
  assert.equal(fallback.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "NVDAUSDT").instrument.venueStatus, "online",
    "a later receipt from an older request must not replace the newest requested snapshot");
});

test("a backwards or unusable local clock cannot stamp a validated working catalog", async () => {
  for (const bad of [baseTime - 1, NaN]) {
    resetBitgetInstrumentCatalogCache();
    let reads = 0;
    const result = await getBitgetInstrumentCatalog({
      fetcher: mockFetch(baseTime), now: () => reads++ === 0 ? baseTime : bad, forceRefresh: true,
    });
    assert.equal(result.status, "unavailable");
    assert.deepEqual(result.instruments, []);
    assert.ok(result.warnings.some(message => message.includes("receipt time")));
  }
});

test("padded native IDs do not join from either the instrument or Reality reference", async () => {
  resetBitgetInstrumentCatalogCache();
  const referencePadded = url => String(url).includes("/reality/market/stock-info")
    ? responseFor(url, baseTime, { data: [{ symbol: " RNVDAUSDT ", code: "FALSE" }] }) : responseFor(url, baseTime);
  const fromPadded = await getBitgetInstrumentCatalog({ fetcher: referencePadded, now: () => baseTime, forceRefresh: true });
  assert.equal(fromPadded.instruments.find(({ instrument }) => instrument.nativeInstrumentId === "RNVDAUSDT").instrument.underlying, null);
  resetBitgetInstrumentCatalogCache();
  const instrumentPadded = async url => {
    const response = responseFor(url, baseTime);
    if (!String(url).includes("category=SPOT")) return response;
    const body = await response.json();
    body.data[0].symbol = " RNVDAUSDT";
    return Response.json(body);
  };
  const padded = await getBitgetInstrumentCatalog({ fetcher: instrumentPadded, now: () => baseTime, forceRefresh: true });
  assert(!padded.instruments.some(({ instrument }) => instrument.nativeInstrumentId === "RNVDAUSDT"));
});
