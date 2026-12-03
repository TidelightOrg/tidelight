import test from "node:test";
import assert from "node:assert/strict";
import { getBitgetHistoricalFunding } from "../lib/bitget-market.ts";

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const end = Date.now() - FOUR_HOURS;
const start = end - FOUR_HOURS;

test("Bitget historical funding uses the stock-perpetual product, paginates safely and sorts settlements", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const pageNo = Number(url.searchParams.get("pageNo"));
    if (pageNo === 1) return Response.json({ code: "00000", data: Array.from({ length: 100 }, (_, index) => ({ fundingRate: "0", fundingTime: String(end + (100 - index) * 1000) })) });
    if (pageNo === 2) return Response.json({ code: "00000", data: [
      { fundingRate: "0.002", fundingTime: String(end) },
      { fundingRate: "0.001", fundingTime: String(start) },
    ] });
    return Response.json({ code: "00000", data: [] });
  });

  const result = await getBitgetHistoricalFunding("NVDAUSDT", start, end);
  assert.equal(calls.length, 6);
  assert.ok(calls.every(call => call.url.pathname === "/api/v2/mix/market/history-fund-rate"));
  assert.ok(calls.every(call => call.url.searchParams.get("symbol") === "NVDAUSDT"));
  assert.ok(calls.every(call => call.url.searchParams.get("productType") === "USDT-FUTURES"));
  assert.ok(calls.every(call => call.url.searchParams.get("pageSize") === "100"));
  assert.deepEqual(calls.map(call => Number(call.url.searchParams.get("pageNo"))).sort(), [1, 2, 3, 4, 5, 6]);
  assert.ok(calls.every(call => call.init.cache === "no-store"));
  assert.deepEqual(result.settlements, [{ timestamp: start, rate: 0.001 }, { timestamp: end, rate: 0.002 }]);
  assert.ok(Number.isSafeInteger(result.receivedAt));
});

test("Bitget funding rejects unsupported symbols, overlong windows and malformed provider rows", async (t) => {
  await assert.rejects(getBitgetHistoricalFunding("UNKNOWNUSDT", start, end), /supported stock perpetuals/);
  await assert.rejects(getBitgetHistoricalFunding("NVDAUSDT", end - 91 * DAY, end), /90-day history window/);
  t.mock.method(globalThis, "fetch", async () => Response.json({ code: "00000", data: [{ fundingRate: "", fundingTime: String(end) }] }));
  await assert.rejects(getBitgetHistoricalFunding("NVDAUSDT", start, end), /invalid historical funding settlement/);
});
