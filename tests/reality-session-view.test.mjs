import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { getBitgetInstrumentCatalog, resetBitgetInstrumentCatalogCache } from "../lib/bitget-instrument-catalog.ts";
import { realityTimetable, selectRealityMarketState } from "../lib/bitget-reality-timetable.ts";
import { spotVenueSnapshot } from "../lib/reality-session-view.ts";

const template = JSON.parse(readFileSync(new URL("./fixtures/bitget-reality-market-states-2026-12-11.json", import.meta.url))).data;
const symbol = "RNVDAUSDT";
const spot = { category: "SPOT", symbol, baseCoin: "rNVDA", quoteCoin: "USDT", symbolType: "stock", instrumentType: "stock", marketRegion: "US", isin: "US67066G1040", isReality: "yes", status: "online" };
const reference = { symbol, code: "NVDA", name: "NVIDIA", tradingPeriod: ["regular"] };

async function snapshot(date = "2026-12-17T17:00:00Z") {
  const at = new Date(date);
  const now = at.getTime();
  resetBitgetInstrumentCatalogCache();
  const catalog = await getBitgetInstrumentCatalog({ forceRefresh: true, now: () => now, fetcher: async input => {
    const url = new URL(input);
    const category = url.searchParams.get("category");
    const data = category === "SPOT" ? [spot] : category === "USDT-FUTURES" ? [
      { ...spot, category, symbol: "NVDAUSDT", baseCoin: "NVDA", type: "perpetual", isRwa: "yes", isReality: "no" },
    ] : [reference];
    return Response.json({ code: "00000", data, requestTime: now });
  } });
  assert.equal(catalog.status, "available");
  const issuer = {
    ticker: "NVDA", cik: "0001045810", exchange: "Nasdaq", exchangeRecordCount: 1,
    issuerRecordMatchCount: 1, issuerIdentityVerified: true, retrievedAt: at.toISOString(),
    sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=0001045810",
  };
  return { symbol, expectedUnderlyingTicker: "NVDA", catalog, issuer, issuerFreshness: "current", at };
}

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
