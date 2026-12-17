import test from "node:test";
import assert from "node:assert/strict";
import { getBitgetAsset, getBitgetMarketUniverse } from "../lib/bitget-market.ts";
import { countFreshBitgetRealityQuotes } from "../lib/bitget-spot-quote-evidence.ts";

const now = Date.now();
const symbol = "RNVDAUSDT";
const listings = [symbol, "BTCUSDT"].map(pair => ({
  symbol: pair, category: "SPOT", baseCoin: pair.slice(0, -4), quoteCoin: "USDT", status: "online",
  isReality: pair === symbol ? "yes" : "no", instrumentType: pair === symbol ? "stock" : "crypto",
}));
const ticker = (overrides = {}) => ({ symbol, category: "SPOT", lastPrice: "100.25", ts: String(now), ...overrides });

function fixtures(t) {
  let rows, requestTime;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async input => {
    const url = new URL(input);
    if (url.pathname.endsWith("/market/instruments")) return Response.json({ code: "00000", requestTime: now, data: listings });
    if (url.pathname.endsWith("/market/tickers")) {
      return Response.json({ code: "00000", requestTime, data: [...rows, ticker({ symbol: "BTCUSDT" })] });
    }
    return Response.json({ code: "00000", requestTime: now, data: [] });
  });
  return async (replacement, clock = now) => {
    rows = replacement;
    requestTime = clock;
    const [detail, universe] = await Promise.all([getBitgetAsset(symbol), getBitgetMarketUniverse()]);
    const market = universe.assets.find(row => row.symbol === symbol) ?? null;
    assert.deepEqual(detail, market);
    assert.ok(universe.assets.some(row => row.symbol === "BTCUSDT"), "Unrelated valid quote remains");
    return { detail, coverage: universe.coverage };
  };
}

test("bad or nonpositive Bitget ticker prices never become zero, a quote, or counted live", async t => {
  const read = fixtures(t);
  for (const lastPrice of [null, undefined, true, false, [], {}, "", " ", " 5 ", "0x20", "-2", 0, "-0", Infinity, "Infinity", "1\n"]) {
    const { detail, coverage } = await read([ticker({ lastPrice })]);
    assert.equal(detail, null, JSON.stringify(lastPrice));
    assert.deepEqual([coverage.rTokens, coverage.listedRTokens, coverage.unavailableRTokens], [0, 1, 1]);
  }
});

test("the wire shape preserves valid signed change and zero volume, with malformed optional fields omitted as null", async t => {
  const read = fixtures(t);
  const { detail, coverage } = await read([ticker({
    lastPrice: 100.25, openPrice24h: null, highPrice24h: "0x67", lowPrice24h: "-1", price24hPcnt: "-0.012",
    volume24h: "0", turnover24h: true,
  })]);
  assert.deepEqual([detail.lastPrice, detail.providerTimestamp, detail.receivedAt, detail.change24h, detail.volume24h],
    [100.25, now, now, -0.012, 0]);
  assert.deepEqual([detail.open24h, detail.high24h, detail.low24h, detail.turnover24h], [null, null, null, null]);
  assert.equal(coverage.rTokens, 1);
});

test("only fresh provider milliseconds count live; old prices keep the old clock and unknown prices never borrow time", async t => {
  const read = fixtures(t);
  const stale = now - 120_001;
  const old = await read([ticker({ ts: String(stale) })]);
  assert.deepEqual([old.detail.providerTimestamp, old.detail.receivedAt, old.coverage.rTokens, old.coverage.unavailableRTokens], [stale, now, 0, 1]);
  assert.equal((await read([ticker({ ts: now - 120_000 })])).coverage.rTokens, 1);
  for (const ts of [null, undefined, false, true, " ", "0", "-1", "0x19bbccd", "1760000000", "1760000000000000", now + 0.5, now + 5_001, now + 60_001]) {
    const { detail, coverage } = await read([ticker({ ts })]);
    assert.deepEqual([detail?.lastPrice, detail?.providerTimestamp, coverage.rTokens], [100.25, null, 0], JSON.stringify(ts));
  }
  for (const envelopeTime of [null, true, "0x20", now + 5_001, now + 60_001, now - 10_000]) {
    const { detail, coverage } = await read([ticker()], envelopeTime);
    assert.deepEqual([detail?.providerTimestamp, detail?.receivedAt, coverage.rTokens], [null, now, 0]);
  }
});

test("the selected ticker is an exact SPOT pair and newest trustworthy snapshot; price conflicts are order-independent", async t => {
  const read = fixtures(t);
  const earlier = ticker({ lastPrice: "99", ts: now - 1_000 });
  const latest = ticker();
  const scopedOut = [ticker({ category: "USDT-FUTURES", lastPrice: "5" }), ticker({ category: undefined }), ticker({ symbol: " RNVDAUSDT", lastPrice: "5" }), null];
  for (const pair of [[earlier, latest], [latest, earlier]]) {
    assert.equal((await read([...pair, ...scopedOut])).detail?.lastPrice, 100.25);
  }
  assert.equal((await read(scopedOut)).detail, null);
  for (const competingPrice of ["100.26", null]) {
    const competing = ticker({ lastPrice: competingPrice });
    for (const pair of [[latest, competing], [competing, latest]]) {
      const { detail, coverage } = await read([earlier, ...pair]);
      assert.equal(detail, null);
      assert.equal(coverage.rTokens, 0);
    }
  }
  assert.equal((await read([earlier, ticker({ lastPrice: null })])).detail, null);
  assert.equal((await read([latest, ticker({ lastPrice: "100.250", volume24h: "31" })])).detail?.lastPrice, 100.25);
  assert.equal((await read([ticker({ ts: null, lastPrice: "101" }), ticker({ ts: null, lastPrice: "100" })])).detail, null);
  for (const [price, replacement] of [
    ["100", "100.0000000000000001"], ["9007199254740992", "9007199254740993"],
  ]) {
    const pair = [ticker({ lastPrice: price }), ticker({ lastPrice: replacement })];
    assert.equal((await read(pair)).detail, null);
    assert.equal((await read(pair.toReversed())).detail, null);
  }
  assert.equal((await read([ticker({ lastPrice: "000100.2500" }), ticker({ lastPrice: 100.25 })])).detail?.lastPrice, 100.25);
  assert.equal((await read([ticker({ lastPrice: "0.00000001" }), ticker({ lastPrice: 1e-8 })])).detail?.lastPrice, 1e-8);
  const summaries = await read([ticker({ volume24h: "9", turnover24h: "19" }), ticker({ volume24h: "11", turnover24h: "19" })]);
  assert.deepEqual([summaries.detail.lastPrice, summaries.detail.volume24h, summaries.detail.turnover24h], [100.25, null, 19]);
});

test("an open market map reclassifies a retained snapshot after the provider clock expires", () => {
  const known = { symbol, isReality: true, lastPrice: 100, providerTimestamp: now };
  const assets = [known, known, { ...known, symbol: "ROTHERUSDT", providerTimestamp: null },
    { ...known, symbol: "RGOLFUSDT", isReality: false }, { ...known, symbol: "RZEROUSDT", lastPrice: 0 }];
  assert.equal(countFreshBitgetRealityQuotes(assets, now + 120_000), 1);
  assert.equal(countFreshBitgetRealityQuotes(assets, now + 120_001), 0);
});
