import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { getBitgetInstrumentCatalog, resetBitgetInstrumentCatalogCache } from "../lib/bitget-instrument-catalog.ts";
import { realityTimetable, selectRealityMarketState } from "../lib/bitget-reality-timetable.ts";
import { spotVenueSnapshot } from "../lib/reality-session-view.ts";
import { resolveDiscoveredPerpetualContext } from "../lib/discovered-perpetual-context.ts";

const template = JSON.parse(readFileSync(new URL("./fixtures/bitget-reality-market-states-2026-12-11.json", import.meta.url))).data;
const symbol = "RNVDAUSDT";
const spot = { category: "SPOT", symbol, baseCoin: "rNVDA", quoteCoin: "USDT", symbolType: "stock", instrumentType: "stock", marketRegion: "US", isin: "US67066G1040", isReality: "yes", status: "online" };
const reference = { symbol, code: "NVDA", name: "NVIDIA", tradingPeriod: ["regular"] };

async function snapshot(date = "2026-12-17T17:00:00Z", offsets = {}) {
  const start = Date.parse(date);
  const { provider = 0, receipt = 0, evaluation = 0, futuresProvider = provider,
    referenceProvider = provider, checkCatalogStatus = true, etf = false } = offsets;
  const at = new Date(start + evaluation);
  let calls = 0;
  resetBitgetInstrumentCatalogCache();
  const clock = () => start + (calls++ === 0 ? 0 : receipt);
  const catalog = await getBitgetInstrumentCatalog({ forceRefresh: true, now: clock, fetcher: async input => {
    const url = new URL(input);
    const category = url.searchParams.get("category");
    const data = category === "SPOT" ? [etf ? { ...spot, instrumentType: "etf", symbolType: "etf" } : spot] : category === "USDT-FUTURES" ? [
      { ...spot, category, symbol: "NVDAUSDT", baseCoin: "NVDA", type: "perpetual", isRwa: "yes", isReality: "no" },
    ] : [reference];
    const providerOffset = category === "SPOT" ? provider : category === "USDT-FUTURES" ? futuresProvider : referenceProvider;
    return Response.json({ code: "00000", data, requestTime: start + providerOffset });
  } });
  if (checkCatalogStatus) assert.equal(catalog.status, "available");
  const issuer = {
    ticker: "NVDA", cik: "0001045810", exchange: "Nasdaq", exchangeRecordCount: 1,
    exchanges: ["Nasdaq"], companyName: "NVIDIA",
    issuerRecordMatchCount: 1, issuerIdentityVerified: true, retrievedAt: at.toISOString(),
    sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=0001045810",
  };
  return { symbol, expectedUnderlyingTicker: "NVDA", catalog, issuer, issuerFreshness: "current", at };
}

test("real catalog-shaped response separates request start, Bitget time and local receipt", async () => {
  const date = "2026-12-17T17:00:00.000Z";
  const snapshotAt = async offsets => {
    const captured = await snapshot(date, offsets);
    const spot = spotVenueSnapshot(captured).context;
    const futures = resolveDiscoveredPerpetualContext({
      catalog: captured.catalog, symbol: "NVDAUSDT", issuer: captured.issuer, evaluatedAt: captured.at,
    });
    return { captured, spot, futures };
  };
  const after = await snapshotAt({ provider: 125, receipt: 250, evaluation: 500 });
  assert.deepEqual([after.spot.status, after.futures.underlyingSession.status, after.futures.issuerLookupTicker],
    ["open", "open", "NVDA"], "normal receipt lag must not hide the known underlying session");
  assert.equal(after.captured.catalog.observedAt, "2026-12-17T17:00:00.250Z");
  assert.equal(after.captured.catalog.providerTimestamp, "2026-12-17T17:00:00.125Z");
  for (const row of after.captured.catalog.instruments) {
    for (const evidence of row.instrument.evidence) {
      assert.equal(evidence.observedAt, "2026-12-17T17:00:00.250Z");
      assert.equal(evidence.providerTimestamp, "2026-12-17T17:00:00.125Z");
    }
  }
  for (const offsets of [
    { provider: 125, receipt: 250, evaluation: 200 },
    { provider: 251, receipt: 250, evaluation: 500 },
  ]) {
    const unresolved = await snapshotAt(offsets);
    assert.deepEqual([unresolved.spot.status, unresolved.futures.underlyingSession.status, unresolved.futures.issuerLookupTicker],
      ["unknown", "unknown", null], "not-yet-received and post-receipt provider clocks cannot verify the label");
  }
});

test("Futures rechecks the exact provider age at receipt, after SEC discovery, and from the catalog cache", async () => {
  const date = "2026-12-17T17:00:00.000Z";
  const start = Date.parse(date);
  const sixHours = 6 * 60 * 60 * 1000;
  const resolveFutures = (catalog, issuer, ms) =>
    resolveDiscoveredPerpetualContext({ catalog, symbol: "NVDAUSDT", issuer, evaluatedAt: new Date(start + ms) });
  const expiredOnReceipt = await snapshot(date, {
    futuresProvider: -sixHours + 50, receipt: 213, evaluation: 700, checkCatalogStatus: false,
  });
  const rejected = resolveFutures(expiredOnReceipt.catalog, expiredOnReceipt.issuer, 700);
  assert.deepEqual([rejected.issuerLookupTicker, rejected.identity.status, rejected.underlyingSession.status],
    [null, "unknown", "unknown"], "provider must still be current on actual receipt");
  assert.equal(expiredOnReceipt.catalog.sourceStatus.usdtFutures, "stale");

  const whileSec = await snapshot(date, { futuresProvider: -sixHours + 475, receipt: 213, evaluation: 700 });
  assert.equal(resolveFutures(whileSec.catalog, null, 300).issuerLookupTicker, "NVDA");
  const exactlyCurrent = resolveFutures(whileSec.catalog, { ...whileSec.issuer, retrievedAt: new Date(start + 475).toISOString() }, 475);
  assert.equal(exactlyCurrent.underlyingSession.status, "open");
  const expired = resolveFutures(whileSec.catalog, whileSec.issuer, 700);
  assert.deepEqual([expired.identity.status, expired.underlyingSession.status, expired.underlyingSession.reason],
    ["unknown", "unknown", "catalog-not-current"], "the first viable lookup cannot freeze freshness while SEC responds");

  const primed = await snapshot(date, { futuresProvider: -sixHours + 120_000, receipt: 213, evaluation: 700 });
  let fetches = 0;
  const cached = await getBitgetInstrumentCatalog({ now: () => start + 130_000, fetcher: () => {
    fetches++;
    throw new Error("Fixture should not need a provider call for the cached read");
  } });
  assert.equal(cached, primed.catalog);
  assert.equal(fetches, 0);
  const cachedExpired = resolveFutures(cached, primed.issuer, 130_000);
  assert.deepEqual([cachedExpired.issuerLookupTicker, cachedExpired.underlyingSession.status], [null, "unknown"]);

  const boundary = await snapshot(date, { futuresProvider: -sixHours + 700, receipt: 213, evaluation: 700 });
  const evidence = boundary.catalog.instruments.find(row => row.instrument.nativeInstrumentId === "NVDAUSDT").instrument.evidence[0];
  evidence.providerTimestamp = "2026-12-17T11:00:00.700000000Z";
  assert.equal(resolveFutures(boundary.catalog, boundary.issuer, 700).underlyingSession.status, "open");
  evidence.providerTimestamp = "2026-12-17T11:00:00.699999999Z";
  assert.equal(resolveFutures(boundary.catalog, boundary.issuer, 700).underlyingSession.status, "unknown");
  evidence.providerTimestamp = "2026-12-17T17:00:00.200Z";
  boundary.catalog.staleAfterMs = 100;
  assert.equal(resolveFutures(boundary.catalog, boundary.issuer, 700).underlyingSession.status, "unknown");
});

test("Spot cannot borrow an exact listing's valid clock for a future Reality reference", async () => {
  const date = "2026-12-17T17:00:00.000Z";
  const valid = await snapshot(date, { provider: 75, referenceProvider: 220, receipt: 400, evaluation: 700 });
  assert.equal(spotVenueSnapshot(valid).context.status, "open", "independently observed listing and reference are both valid");
  const postReceipt = await snapshot(date, { provider: 75, referenceProvider: 401, receipt: 400, evaluation: 700 });
  assert.equal(spotVenueSnapshot(postReceipt).context.status, "unknown", "a reference clock after receipt is not usable even if it precedes evaluation");

  const ref = valid.catalog.instruments.find(row => row.instrument.nativeInstrumentId === symbol).instrument.evidence.find(row => row.kind === "reference");
  ref.providerTimestamp = "2026-12-17T17:00:00.400000001Z";
  assert.equal(spotVenueSnapshot(valid).context.status, "unknown", "sub-millisecond future reference must not be rounded into bounds");
  ref.providerTimestamp = "2026-12-17T17:00:00.400000000Z";
  assert.equal(spotVenueSnapshot(valid).context.status, "open");
  ref.effectiveAt = "2026-12-17T17:00:00.700000001Z";
  assert.equal(spotVenueSnapshot(valid).context.status, "unknown");
});

test("Bitget's documented array and observed US object provide the same timetable, not open status", () => {
  const raw = selectRealityMarketState(template);
  assert.deepEqual(raw, template);
  assert.deepEqual(selectRealityMarketState([{ market: "HK" }, template]), raw);
  const current = realityTimetable({ ...raw, schedule: raw.stateList }, "available");
  assert.equal(current.label, "US · Standard time");
  assert.equal(current.periods.at(-1).startTime, "20:00");
  assert.equal(current.periods.at(-1).endTime, "04:00");
  assert.equal("status" in current, false);
  assert.deepEqual(realityTimetable({ ...raw, schedule: raw.stateList }, "unavailable").periods, []);
  assert.equal(realityTimetable(null, "empty").label, "No published timetable");
});

test("unknown, malformed, overlapping or ambiguous schedules cannot manufacture an Eastern period", () => {
  for (const value of [null, {}, [], [template, template], [null, template], { ...template, market: "UK" },
    { ...template, daylightType: "winter" }, { ...template, stateList: [] }, { ...template, stateList: [null] },
    { ...template, stateList: [...template.stateList, template.stateList[2]] }]) {
    assert.equal(selectRealityMarketState(value), null);
  }
  assert.equal(selectRealityMarketState({ ...template, stateList: [{ ...template.stateList[3], startTime: "08:00", endTime: "11:00" }] }), null);
  for (const patch of [{ startTime: "24:00" }, { endTime: "09:30" }, { timeZone: "CT" }, { state: "weekend" }, { endTime: "17:00" }]) {
    const input = structuredClone(template);
    Object.assign(input.stateList[1], patch);
    assert.equal(selectRealityMarketState(input), null);
  }
});

test("US feed response arrays reach stock detail and map without assigning the timetable to crypto", async t => {
  const { getBitgetMarketUniverse, getBitgetAsset } = await import("../lib/bitget-market.ts");
  const now = Date.now();
  let records = [template];
  t.mock.method(globalThis, "fetch", async input => {
    const path = new URL(input).pathname;
    const data = path.endsWith("/market/instruments") ? [spot, { category: "SPOT", symbol: "BTCUSDT", baseCoin: "BTC", quoteCoin: "USDT" }]
      : path.endsWith("/market/tickers") ? [symbol, "BTCUSDT"].map(symbol => ({ symbol, category: "SPOT", ts: String(now), lastPrice: "1" }))
      : path.endsWith("/market/stock-info") ? [reference] : records;
    return Response.json({ code: "00000", requestTime: now, data });
  });
  const market = await getBitgetMarketUniverse();
  assert.equal(market.marketSessionStatus, "available");
  assert.equal(market.assets.find(row => row.symbol === "BTCUSDT").marketSession, null);
  const asset = await getBitgetAsset(symbol);
  assert.equal(asset.weekendTradable, null);
  assert.deepEqual(asset.marketSession.schedule, template.stateList);
  records = [template, template];
  assert.equal((await getBitgetAsset(symbol)).marketSessionStatus, "unavailable");
  assert.equal((await getBitgetMarketUniverse()).marketSessionStatus, "unavailable");
});

test("the dated Nasdaq calendar, not Bitget's 20:00 overnight template, decides the exchange snapshot", async () => {
  for (const [date, status] of [
    ["2026-12-18T01:30:00Z", "maintenance"],
    ["2026-12-19T01:30:00Z", "closed"],
    ["2026-12-24T18:00:00Z", "unknown"],
    ["2026-12-25T16:00:00Z", "closed"],
    ["2027-07-08T13:30:00Z", "open"],
    ["2028-01-05T15:00:00Z", "unknown"],
  ]) {
    const { context } = spotVenueSnapshot(await snapshot(date));
    assert.equal(context.status, status, date + ": " + context.reason);
    assert.equal(context.venueId, "XNAS");
    assert.ok(context.provenance.calendar.sourceUrls.includes("https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-77"));
  }
});

test("missing, stale, conflicting or mismatched inputs do not borrow a plausible venue", async () => {
  const original = await snapshot();
  const stale = new Date(original.at.getTime() - 21_600_001).toISOString();
  const future = new Date(original.at.getTime() + 1).toISOString();
  for (const change of [
    row => { row.expectedUnderlyingTicker = null; },
    row => { row.expectedUnderlyingTicker = "AMD"; },
    row => { row.issuer.ticker = "AMD"; },
    row => { row.issuerFreshness = "stale"; },
    row => { row.issuer.retrievedAt = stale; },
    row => { row.issuer.sourceUrl = "https://www.sec.gov/edgar/browse/?CIK=999"; },
    row => { row.issuer.sourceUrl += "&CIK=999"; },
    row => { row.issuer.sourceUrl = row.issuer.sourceUrl.replace("www.sec.gov", "www.sec.gov:444"); },
    row => { row.issuer.retrievedAt = row.at.toISOString().replace(/Z$/, "000001Z"); },
    row => { row.issuer.exchangeRecordCount = 2; },
    row => { row.catalog.sourceStatus.spot = "stale"; },
    row => { row.catalog.status = "partial"; },
    row => { row.catalog.providerTimestamp = future; },
    row => { row.catalog.observedAt = stale; },
    row => { row.catalog.instruments.push(...row.catalog.instruments); },
    row => { row.catalog.provider = "Another venue"; },
    row => { row.catalog.instruments = []; },
  ]) {
    const candidate = structuredClone(original);
    change(candidate);
    assert.equal(spotVenueSnapshot(candidate).context.status, "unknown");
  }
  for (const change of [
    row => { row.instrument.riskFlags.push("underlying_unverified"); },
    row => { row.instrument.riskFlags.push("session_unverified"); },
    row => { row.sourceRecord.instrumentType = "etf"; },
    row => { row.sourceRecord.marketRegion = "HK"; },
    row => { row.sourceRecord.isin = "US0079031078"; },
    row => { row.sourceRecord.quoteCoin = "USD"; },
    row => { row.sourceRecord.baseCoin = "rAMD"; },
    row => { row.sourceRecord.underlyingCode = "AMD"; },
    row => { row.sourceRecord = null; },
  ]) {
    const candidate = structuredClone(original);
    change(candidate.catalog.instruments.find(row => row.instrument.nativeInstrumentId === symbol));
    assert.equal(spotVenueSnapshot(candidate).context.status, "unknown");
  }
  for (const kind of ["catalog", "reference"]) {
    for (const patch of [{ sourceUrl: "https://example.org" }, { publisher: "Other" }, { recordId: "SPOT:RAMDUSDT" }, { observedAt: stale }, { providerTimestamp: future }]) {
      const candidate = structuredClone(original);
      const { instrument } = candidate.catalog.instruments.find(row => row.instrument.nativeInstrumentId === symbol);
      Object.assign(instrument.evidence.find(item => item.kind === kind), patch);
      assert.equal(spotVenueSnapshot(candidate).context.status, "unknown");
    }
  }
});

test("Spot publishes an underlying identity only when current listing and page ticker agree", async () => {
  const captured = await snapshot();
  assert.equal(spotVenueSnapshot(captured).underlying?.assetId, "isin:US67066G1040");
  for (const expectedUnderlyingTicker of [null, "AAPL"]) {
    const result = spotVenueSnapshot({ ...captured, expectedUnderlyingTicker });
    assert.ok(result.instrument, "catalog product metadata remains separate");
    assert.equal(result.underlying, null);
    assert.equal(result.context.status, "unknown");
  }
  const inconsistent = structuredClone(captured.catalog);
  const row = inconsistent.instruments.find(item => item.instrument.nativeInstrumentId === symbol);
  row.sourceRecord.underlyingCode = "AAPL";
  assert.equal(spotVenueSnapshot({ ...captured, catalog: inconsistent }).underlying, null);
  const stale = { ...captured.catalog, status: "stale" };
  assert.equal(spotVenueSnapshot({ ...captured, catalog: stale }).underlying, null);
});

test("Spot keeps an exact ETF underlying distinct from a verified equity calendar", async () => {
  const captured = await snapshot(undefined, { etf: true });
  const result = spotVenueSnapshot(captured);
  assert.deepEqual(result.underlying, { assetId: "isin:US67066G1040", symbol: "NVDA", assetClass: "etf" });
  assert.equal(result.context.status, "unknown");
  assert.equal(result.context.venueId, null);
  const row = captured.catalog.instruments.find(item => item.instrument.nativeInstrumentId === symbol);
  row.sourceRecord.symbolType = "stock";
  assert.equal(spotVenueSnapshot(captured).underlying, null);
  row.sourceRecord.symbolType = "etf";
  assert.equal(spotVenueSnapshot({ ...captured, catalog: { ...captured.catalog, status: "stale" } }).underlying, null);
});
