import test from "node:test";
import assert from "node:assert/strict";
import { getBitgetStockPerp } from "../lib/bitget-market.ts";

const instrument = {
  symbol: "NVDAUSDT",
  category: "USDT-FUTURES",
  baseCoin: "NVDA",
  quoteCoin: "USDT",
  status: "online",
  type: "perpetual",
};

function ticker(lastPrice, timestamp) {
  return { symbol: "NVDAUSDT", lastPrice: String(lastPrice), ts: String(timestamp) };
}

test("Bitget refetches an envelope whose provider request time is far beyond its cache lifetime", async (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("/market/instruments")) return Response.json({ code: "00000", requestTime: now, data: [instrument] });
    if (calls.filter(call => call.url.includes("/market/tickers")).length === 1) {
      return Response.json({ code: "00000", requestTime: now - 60_000, data: [ticker(151, now - 60_000)] });
    }
    return Response.json({ code: "00000", requestTime: now, data: [ticker(155, now)] });
  });

  const asset = await getBitgetStockPerp("NVDAUSDT");
  const tickerCalls = calls.filter(call => call.url.includes("/market/tickers"));
  assert.equal(tickerCalls.length, 2);
  assert.equal(tickerCalls[0].init.next.revalidate, 12);
  assert.equal(tickerCalls[1].init.cache, "no-store");
  assert.equal(tickerCalls[1].init.next, undefined);
  assert.equal(asset?.lastPrice, 155);
  assert.equal(asset?.providerTimestamp, now);
});

test("Bitget does not bypass a cache response within its freshness window", async (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  let tickerCalls = 0;
  t.mock.method(globalThis, "fetch", async (input) => {
    if (String(input).includes("/market/instruments")) return Response.json({ code: "00000", requestTime: now, data: [instrument] });
    tickerCalls += 1;
    return Response.json({ code: "00000", requestTime: now - 20_000, data: [ticker(153, now - 20_000)] });
  });

  const asset = await getBitgetStockPerp("NVDAUSDT");
  assert.equal(tickerCalls, 1);
  assert.equal(asset?.lastPrice, 153);
});

test("Bitget keeps the cached response available if an uncached freshness retry fails", async (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("/market/instruments")) return Response.json({ code: "00000", requestTime: now, data: [instrument] });
    if (init.cache === "no-store") throw new Error("upstream unavailable");
    return Response.json({ code: "00000", requestTime: now - 60_000, data: [ticker(151, now - 60_000)] });
  });

  const asset = await getBitgetStockPerp("NVDAUSDT");
  assert.equal(calls.filter(call => call.url.includes("/market/tickers")).length, 2);
  assert.equal(asset?.lastPrice, 151);
  assert.equal(asset?.providerTimestamp, now - 60_000);
});
