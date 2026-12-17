import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/bitget-market") {
    const fixture = `
      export const STOCK_PERP_UNIVERSE = ["NVDAUSDT"];
      export const getBitgetStockPerp = async () => ({ symbol: "NVDAUSDT", lastPrice: 100, change24h: 0, high24h: 101, low24h: 99, open24h: 100, volume24h: 1, turnover24h: 100, providerTimestamp: 1000 });
      export const getBitgetCandles = async () => [];
    `;
    return { url: `data:text/javascript,${encodeURIComponent(fixture)}`, shortCircuit: true };
  }
  return nextResolve(specifier, context);
} });
const route = await import("../app/api/futures/candles/route.ts");
hooks.deregister();

test("execution market route disables cached order-book snapshots", async (t) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    requests.push({ url: String(input), init });
    return Response.json({ code: "00000", data: [] });
  });
  const response = await route.GET(new Request("https://tidelight.app/api/futures/candles?symbol=NVDAUSDT&interval=15m"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(requests.length, 3);
  assert.ok(requests.every(({ init }) => init.cache === "no-store"), "Bitget book, trade, and funding responses bypass the Next data cache");
  assert.ok(requests.some(({ url }) => url.includes("/market/orderbook?")), "the visible depth request is among the uncached requests");
});

const now = 1_800_000_000_000;
const row = { symbol: "NVDAUSDT", fundingRate: "-0.0001", nextUpdate: String(now + 60_000), fundingRateInterval: "4" };
const fresh = { code: "00000", requestTime: now, data: [row] };

function mockFunding(t) {
  t.mock.method(Date, "now", () => now);
  let funding;
  t.mock.method(globalThis, "fetch", async (input) => {
    if (!String(input).includes("current-fund-rate")) return Response.json({ code: "00000", data: [] });
    return funding instanceof Response ? funding : Response.json(funding);
  });
  return async (body) => {
    funding = body;
    const response = await route.GET(new Request("https://tidelight.app/api/futures/candles?symbol=NVDAUSDT"));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.market.symbol, "NVDAUSDT");
    return result.funding;
  };
}

test("funding rates distinguish missing or malformed values from zero and exclude dividend adjustments", async (t) => {
  const get = mockFunding(t);
  for (const fundingRate of [undefined, null, "", "  \t", true, false, [], [1], {}, "1e-4", "0x0", "Infinity", "1.1", -2, "-0.00000000000000000001"]) {
    assert.equal(await get({ ...fresh, data: [{ ...row, fundingRate, cashDividend: "0.37" }] }), null, JSON.stringify(fundingRate));
  }
  for (const fundingRate of ["0", " 0 ", 0, "-0.0001", 0.001]) {
    assert.deepEqual(await get({ ...fresh, data: [{ ...row, fundingRate, cashDividend: "0.37" }] }), {
      rate: Number(fundingRate), nextUpdate: now + 60_000, intervalHours: 4, providerTimestamp: now, receivedAt: now,
    });
  }
});

test("funding requires a successful, timely response containing one exact instrument", async (t) => {
  const get = mockFunding(t);
  for (const data of [[], [row, row], null, [null], { 0: row }, [{ ...row, symbol: undefined }], [{ ...row, symbol: "AMDUSDT" }], [{ ...row, category: "COIN-FUTURES" }]]) {
    assert.equal(await get({ ...fresh, data }), null);
  }
  for (const code of ["40000", undefined, ""]) assert.equal(await get({ ...fresh, code }), null);
  for (const requestTime of [undefined, null, String(now), now - 15_001, now + 5_001]) {
    assert.equal(await get({ ...fresh, requestTime }), null);
  }
  const late = await get({ ...fresh, requestTime: now - 14_900 });
  assert.equal(late.providerTimestamp, now - 14_900);
  assert.equal(late.receivedAt, now);
  assert.equal(await get({ ...fresh, requestTime: now + 1_000, data: [{ ...row, nextUpdate: now + 500 }] }), null);
  for (const nextUpdate of [true, null, " ", undefined, [now + 1], String(now), now - 1, now + 0.5, now + 86_400_001, "1800000060"]) {
    assert.equal(await get({ ...fresh, data: [{ ...row, nextUpdate, cashDividendNextUpdate: String(now + 30_000) }] }), null);
  }
  assert.equal(await get(new Response("Temporarily unavailable", { status: 503 })), null);
});

test("unknown funding cadence stays unknown without losing valid rates or assuming eight hours", async (t) => {
  const get = mockFunding(t);
  for (const fundingRateInterval of [null, undefined, "", " ", [8], 0, -1, "1.5", "8h", 25, true, "0x8"]) {
    assert.deepEqual(await get({ ...fresh, data: [{ ...row, fundingRateInterval }] }), {
      rate: -0.0001, nextUpdate: now + 60_000, intervalHours: null, providerTimestamp: now, receivedAt: now,
    });
  }
  for (const fundingRateInterval of [1, "2", "4", 8]) {
    const result = await get({ ...fresh, data: [{ ...row, nextUpdate: now + 60_000, fundingRateInterval }] });
    assert.equal(result.intervalHours, Number(fundingRateInterval));
  }
});
