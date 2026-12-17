import assert from "node:assert/strict";
import test from "node:test";
import {
  createBitgetSpotListingCache, readBitgetSpotListingJson,
} from "../lib/bitget-spot-listing-cache.ts";
import {
  getBitgetInstrumentCatalog, resetBitgetInstrumentCatalogCache,
} from "../lib/bitget-instrument-catalog.ts";
import { getBitgetMarketUniverse } from "../lib/bitget-market.ts";

const initialTime = Date.parse("2026-12-17T00:00:00Z");
const halfHour = 30 * 60 * 1000;
const instrument = {
  category: "SPOT", symbol: "RNVDAUSDT", baseCoin: "rNVDA", quoteCoin: "USDT",
  isReality: "yes", isRwa: "yes", status: "online", instrumentType: "stock",
  isin: "US67066G1040", fullName: "Nvidia",
};
const envelope = (data, requestTime = initialTime) => ({ code: "00000", requestTime, data });

test("a >2 MiB raw response is uncached, one concurrent fetch projects only market fields, and expiry rechecks", async () => {
  let now = initialTime;
  let count = 0;
  const bulky = { ...instrument, extraProviderColumn: "x".repeat(2 * 1024 * 1024) };
  const load = createBitgetSpotListingCache({
    now: () => now,
    fetcher: async (url, init) => {
      count++;
      assert.equal(url, "https://api.bitget.com/api/v3/market/instruments?category=SPOT");
      assert.equal(init.cache, "no-store");
      assert.equal(init.next, undefined);
      return Response.json(envelope([bulky, { ...instrument, status: "offline", category: "USDT-FUTURES" }], now));
    },
  });
  const [first, concurrent] = await Promise.all([load(), load()]);
  assert.equal(first, concurrent);
  assert.equal(count, 1);
  assert.deepEqual(first, [{
    category: "SPOT", symbol: "RNVDAUSDT", baseCoin: "rNVDA", quoteCoin: "USDT",
    isReality: "yes", isRwa: "yes", status: "online",
  }]);
  now += halfHour - 1;
  assert.equal(await load(), first);
  now++;
  assert.notEqual(await load(), first);
  assert.equal(count, 2);
});

test("an older or unclocked response cannot revive an expired listing; a good next response recovers", async () => {
  let now = initialTime, time = initialTime, malformed = false;
  const load = createBitgetSpotListingCache({
    now: () => now,
    fetcher: async () => Response.json(envelope([instrument], malformed ? null : time)),
  });
  await load();
  now += halfHour;
  await assert.rejects(load(), /clock/i);
  malformed = true;
  await assert.rejects(load(), /clock/i);
  malformed = false;
  time = now;
  assert.equal((await load())[0].symbol, "RNVDAUSDT");
});

test("expired cached listings are not reused after transport errors or mislabeled markets", async () => {
  let now = initialTime, mode = "ok";
  const load = createBitgetSpotListingCache({
    now: () => now,
    fetcher: async () => mode === "error"
      ? new Response("{}", { status: 429 })
      : Response.json(envelope([{ ...instrument, category: mode === "wrong" ? "USDT-FUTURES" : "SPOT" }], now)),
  });
  await load();
  now += halfHour;
  mode = "error";
  await assert.rejects(load(), /429/);
  mode = "wrong";
  await assert.rejects(load(), /SPOT/);
  mode = "ok";
  assert.equal((await load()).length, 1);
});

test("bounded decoder cancels a stream that exceeds its actual byte budget even if Content-Length is small", async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(17)); },
    cancel() { cancelled = true; },
  }), { headers: { "content-length": "8" } });
  await assert.rejects(readBitgetSpotListingJson(response, 16), /exceeds/);
  assert.equal(cancelled, true);
});

test("the catalog keeps audited raw stock fields while universe quotes and single-source freshness stay separate", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const u = new URL(url), now = Date.now();
    if (u.pathname.endsWith("/market/instruments")) {
      if (u.searchParams.get("category") === "SPOT") {
        assert.equal(init.cache, "no-store");
        assert.equal(init.next, undefined);
        return Response.json(envelope([{ ...instrument, auditedProviderField: "readable" }], now));
      }
      assert.deepEqual(init.next, { revalidate: 1800 });
      return Response.json(envelope([], now));
    }
    if (u.pathname.endsWith("/reality/market/stock-info")) {
      return Response.json(envelope([{ symbol: "RNVDAUSDT", code: "NVDA" }], now));
    }
    if (u.pathname.endsWith("/market/tickers")) {
      assert.deepEqual(init.next, { revalidate: 12 });
      return Response.json(envelope([{ symbol: "RNVDAUSDT", lastPrice: "128.42", ts: String(now - 1000) }], now));
    }
    return Response.json(envelope({ market: "US", stateList: [] }, now));
  });
  resetBitgetInstrumentCatalogCache();
  const [catalog, universe] = await Promise.all([getBitgetInstrumentCatalog(), getBitgetMarketUniverse()]);
  const asset = universe.assets[0];
  assert.equal(catalog.instruments[0].sourceRecord.rawProviderRecord.auditedProviderField, "readable");
  assert.deepEqual([asset.symbol, asset.kind, asset.lastPrice], ["RNVDAUSDT", "rtoken", 128.42]);
  assert.ok(asset.providerTimestamp < asset.receivedAt);
  assert.equal(universe.coverage.listedRTokens, 1);
  resetBitgetInstrumentCatalogCache();
});
