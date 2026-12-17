import test from "node:test";
import assert from "node:assert/strict";
import { getBitgetHistoricalFunding, getBitgetHistoricalFundingMarkPrices, getBitgetStockPerpContractSpecification, getBitgetStockPerpPositionTiers } from "../lib/bitget-market.ts";

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const end = Date.now() - FOUR_HOURS;
const start = end - FOUR_HOURS;

test("Bitget historical funding uses the stock-perpetual product, paginates safely and sorts settlements", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.pathname === "/api/v3/market/current-fund-rate") return Response.json({ code: "00000", requestTime: Date.now(), data: [{ symbol: "NVDAUSDT", fundingRateInterval: "8" }] });
    const pageNo = Number(url.searchParams.get("pageNo"));
    if (pageNo === 1) return Response.json({ code: "00000", requestTime: Date.now(), data: Array.from({ length: 100 }, (_, index) => ({ symbol: "NVDAUSDT", fundingRate: "0", fundingTime: String(end + (100 - index) * 1000) })) });
    if (pageNo === 2) return Response.json({ code: "00000", requestTime: Date.now(), data: [
      { symbol: "NVDAUSDT", fundingRate: "0.002", fundingTime: String(end) },
      { symbol: "NVDAUSDT", fundingRate: "0.001", fundingTime: String(start) },
    ] });
    return Response.json({ code: "00000", requestTime: Date.now(), data: [] });
  });

  const result = await getBitgetHistoricalFunding("NVDAUSDT", start, end);
  assert.equal(calls.length, 7);
  const intervalRequest = calls.find(call => call.url.pathname === "/api/v3/market/current-fund-rate");
  assert.equal(intervalRequest.url.searchParams.get("symbol"), "NVDAUSDT");
  assert.equal(intervalRequest.url.searchParams.get("category"), "USDT-FUTURES");
  const historyRequests = calls.filter(call => call.url.pathname === "/api/v2/mix/market/history-fund-rate");
  assert.equal(historyRequests.length, 6);
  assert.ok(historyRequests.every(call => call.url.searchParams.get("symbol") === "NVDAUSDT"));
  assert.ok(historyRequests.every(call => call.url.searchParams.get("productType") === "USDT-FUTURES"));
  assert.ok(historyRequests.every(call => call.url.searchParams.get("pageSize") === "100"));
  assert.deepEqual(historyRequests.map(call => Number(call.url.searchParams.get("pageNo"))).sort(), [1, 2, 3, 4, 5, 6]);
  assert.ok(calls.every(call => call.init.cache === "no-store"));
  assert.deepEqual(result.settlements, [{ timestamp: start, rate: 0.001 }, { timestamp: end, rate: 0.002 }]);
  assert.equal(result.settlementIntervalHours, 8);
  assert.ok(Number.isSafeInteger(result.receivedAt));
});

test("Bitget funding rejects unsupported symbols, overlong windows and malformed provider rows", async (t) => {
  await assert.rejects(getBitgetHistoricalFunding("UNKNOWNUSDT", start, end), /supported stock perpetuals/);
  await assert.rejects(getBitgetHistoricalFunding("NVDAUSDT", end - 91 * DAY, end), /90-day history window/);
  t.mock.method(globalThis, "fetch", async (input) => new URL(String(input)).pathname === "/api/v3/market/current-fund-rate"
    ? Response.json({ code: "00000", requestTime: Date.now(), data: [{ symbol: "NVDAUSDT", fundingRateInterval: "8" }] })
    : Response.json({ code: "00000", requestTime: Date.now(), data: [{ symbol: "NVDAUSDT", fundingRate: "", fundingTime: String(end) }] }));
  await assert.rejects(getBitgetHistoricalFunding("NVDAUSDT", start, end), /invalid historical funding settlement/);
});

test("Bitget funding rejects an unknown contract interval", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ code: "00000", requestTime: Date.now(), data: [{ symbol: "NVDAUSDT", fundingRateInterval: "12" }] }));
  await assert.rejects(getBitgetHistoricalFunding("NVDAUSDT", start, end), /did not return a supported current stock-perpetual funding interval/);
});

function simulateFunding(t) {
  let current, lastPage;
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(String(input));
    const data = url.pathname === "/api/v3/market/current-fund-rate"
      ? current : url.searchParams.get("pageNo") === "6" ? lastPage : { data: [] };
    return Response.json({ code: "00000", requestTime: Date.now(), ...data });
  });
  return async (interval, history) => {
    current = interval;
    lastPage = history;
    return getBitgetHistoricalFunding("NVDAUSDT", start, end);
  };
}

const contract = { symbol: "NVDAUSDT", fundingRateInterval: "4" };
const settled = { symbol: "NVDAUSDT", fundingTime: String(end), fundingRate: "-0.00001" };
const interval = { data: [contract] };
const history = { data: [settled] };

test("replay funding needs exactly one matching interval and verifies every page before filtering", async (t) => {
  const capture = simulateFunding(t);
  const mismatch = /does not match the requested stock perpetual/;
  await assert.rejects(capture({ data: [{ ...contract, symbol: "AMDUSDT" }] }, history), mismatch);
  await assert.rejects(capture({ data: [contract, contract] }, history), /invalid funding page/);
  await assert.rejects(capture({ data: [{ ...contract, fundingRateInterval: [4] }] }, history), /supported current stock-perpetual funding interval/);
  for (const row of [{ ...settled, symbol: undefined }, { ...settled, productType: "COIN-FUTURES" }, { ...settled, fundingTime: String(start - 1), symbol: "AMDUSDT" }]) {
    await assert.rejects(capture(interval, { data: [settled, row] }), mismatch);
  }
});

test("replay rejects stale capture clocks, nondecimal settlements and conflicting rows", async (t) => {
  const capture = simulateFunding(t);
  await assert.rejects(capture({ ...interval, requestTime: Date.now() - 121_000 }, history), /stale funding capture/);
  await assert.rejects(capture(interval, { ...history, requestTime: Date.now() + 60_000 }), /stale funding capture/);
  await assert.rejects(capture(interval, { data: [{ ...settled, fundingRate: "0x0" }] }), /invalid historical funding settlement/);
  await assert.rejects(capture(interval, { data: [{ ...settled, fundingTime: String(Date.now() + 60_000) }] }), /invalid historical funding settlement/);
  await assert.rejects(capture(interval, { data: [settled, { ...settled, fundingRate: 0 }] }), /conflicting rates/);
  const result = await capture(interval, { data: [settled, settled] });
  assert.deepEqual(result.settlements, [{ timestamp: end, rate: -0.00001 }]);
  assert.equal(result.settlementIntervalHours, 4);
});

test("Bitget contract capture retains exact exchange sizing, tick, fee and leverage inputs", async (t) => {
  let request;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    request = { url: new URL(String(input)), init };
    return Response.json({ code: "00000", requestTime: Date.now(), data: [{
      symbol: "NVDAUSDT", baseCoin: "NVDA", quoteCoin: "USDT", makerFeeRate: "0.0002", takerFeeRate: "0.0006",
      minTradeNum: "0.01", minTradeUSDT: "5", priceEndStep: "1", pricePlace: "2", volumePlace: "2", sizeMultiplier: "0.01",
      maxOrderQty: "71000", maxMarketOrderQty: "17000", minLever: "1", maxLever: "100", openCostUpRatio: "0.01", posLimit: "0.2",
      supportMarginCoins: ["USDT"], symbolType: "perpetual", symbolStatus: "normal", fundInterval: "8", isRwa: "YES",
    }] });
  });
  const capture = await getBitgetStockPerpContractSpecification("NVDAUSDT");
  assert.equal(request.url.pathname, "/api/v2/mix/market/contracts");
  assert.equal(request.url.searchParams.get("productType"), "USDT-FUTURES");
  assert.equal(request.url.searchParams.get("symbol"), "NVDAUSDT");
  assert.equal(request.init.cache, "no-store");
  assert.equal(capture.specification.sizeMultiplier, "0.01");
  assert.equal(capture.specification.minTradeNum, "0.01");
  assert.equal(capture.specification.priceEndStep, "1");
  assert.equal(capture.specification.takerFeeRate, "0.0006");
  assert.deepEqual(capture.specification.supportMarginCoins, ["USDT"]);
  assert.equal(capture.specification.fundInterval, "8");
  assert.ok(Number.isSafeInteger(capture.providerTimestamp));
  assert.ok(Number.isSafeInteger(capture.receivedAt));
});

test("Bitget position-tier capture retains the complete symbol-specific maintenance schedule", async (t) => {
  let request;
  const tiers = [
    { symbol: "NVDAUSDT", level: "1", startUnit: "0", endUnit: "20000", leverage: "100", keepMarginRate: "0.0050" },
    { symbol: "NVDAUSDT", level: "2", startUnit: "20000", endUnit: "100000", leverage: "50", keepMarginRate: "0.0100" },
  ];
  t.mock.method(globalThis, "fetch", async input => {
    request = new URL(String(input));
    return Response.json({ code: "00000", requestTime: Date.now(), data: tiers });
  });
  const capture = await getBitgetStockPerpPositionTiers("NVDAUSDT");
  assert.equal(request.pathname, "/api/v2/mix/market/query-position-lever");
  assert.equal(request.searchParams.get("productType"), "USDT-FUTURES");
  assert.equal(request.searchParams.get("symbol"), "NVDAUSDT");
  assert.deepEqual(capture.tiers, tiers);
  assert.ok(Number.isSafeInteger(capture.providerTimestamp));
  assert.ok(Number.isSafeInteger(capture.receivedAt));
});

test("Bitget position-tier capture rejects gaps, wrong symbols and stale snapshots", async t => {
  const base = [{ symbol: "NVDAUSDT", level: "1", startUnit: "0", endUnit: "20000", leverage: "100", keepMarginRate: "0.005" }];
  let response = { code: "00000", requestTime: Date.now(), data: [{ ...base[0], symbol: "AMDUSDT" }] };
  t.mock.method(globalThis, "fetch", async () => Response.json(response));
  await assert.rejects(getBitgetStockPerpPositionTiers("NVDAUSDT"), /different contract/);
  response = { code: "00000", requestTime: Date.now(), data: [base[0], { ...base[0], level: "2", startUnit: "21000", endUnit: "100000" }] };
  await assert.rejects(getBitgetStockPerpPositionTiers("NVDAUSDT"), /incomplete or inconsistent/);
  response = { code: "00000", requestTime: Date.now() - 121_000, data: base };
  await assert.rejects(getBitgetStockPerpPositionTiers("NVDAUSDT"), /stale position-tier/);
});

test("Bitget historical mark capture pages in bounded windows and aligns each settlement to the preceding 4H close", async (t) => {
  const last = Math.floor((Date.now() - FOUR_HOURS) / FOUR_HOURS) * FOUR_HOURS;
  const first = last - 200 * FOUR_HOURS;
  const settlements = Array.from({ length: 201 }, (_, index) => ({ timestamp: first + index * FOUR_HOURS, rate: 0 }));
  const requests = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(String(input));
    requests.push({ url, init });
    const pageStart = Number(url.searchParams.get("startTime"));
    const pageEnd = Number(url.searchParams.get("endTime"));
    const rows = [];
    for (let timestamp = pageStart; timestamp < pageEnd; timestamp += FOUR_HOURS) {
      const close = 100 + timestamp / FOUR_HOURS % 100;
      rows.push([String(timestamp), String(close), String(close + 1), String(close - 1), String(close), "0", "0"]);
    }
    return Response.json({ code: "00000", requestTime: Date.now(), data: rows });
  });
  const capture = await getBitgetHistoricalFundingMarkPrices("NVDAUSDT", settlements);
  assert.equal(requests.length, 2);
  assert.ok(requests.every(({ url, init }) => url.pathname === "/api/v2/mix/market/history-mark-candles" && init.cache === "no-store"));
  assert.ok(requests.every(({ url }) => url.searchParams.get("granularity") === "4H" && url.searchParams.get("limit") === "200"));
  assert.equal(capture.marks.length, settlements.length);
  assert.equal(capture.candles.length, settlements.length);
  assert.deepEqual(capture.marks[0], { fundingTimestamp: settlements[0].timestamp, candleTimestamp: settlements[0].timestamp - FOUR_HOURS, close: 100 + (settlements[0].timestamp - FOUR_HOURS) / FOUR_HOURS % 100 });
  assert.equal(capture.marks.at(-1).fundingTimestamp, settlements.at(-1).timestamp);
  assert.ok(Number.isSafeInteger(capture.providerTimestamp));
  assert.ok(Number.isSafeInteger(capture.receivedAt));
});

test("Bitget historical mark capture extends through the final risk candle after an 8H settlement", async (t) => {
  const latestSettlement = Math.floor((Date.now() - 8 * FOUR_HOURS) / (2 * FOUR_HOURS)) * (2 * FOUR_HOURS);
  const settlements = [latestSettlement - 2 * FOUR_HOURS, latestSettlement].map(timestamp => ({ timestamp, rate: 0 }));
  const firstRiskCandle = settlements[0].timestamp - FOUR_HOURS;
  const finalRiskCandle = latestSettlement + FOUR_HOURS;
  const requests = [];
  t.mock.method(globalThis, "fetch", async input => {
    const url = new URL(String(input));
    requests.push(url);
    const pageStart = Number(url.searchParams.get("startTime"));
    const pageEnd = Number(url.searchParams.get("endTime"));
    const rows = [];
    for (let timestamp = pageStart; timestamp < pageEnd; timestamp += FOUR_HOURS) rows.push([String(timestamp), "100", "101", "99", "100", "0", "0"]);
    return Response.json({ code: "00000", requestTime: Date.now(), data: rows });
  });

  const capture = await getBitgetHistoricalFundingMarkPrices("NVDAUSDT", settlements, firstRiskCandle, finalRiskCandle);

  assert.equal(requests.length, 1);
  assert.equal(Number(requests[0].searchParams.get("startTime")), firstRiskCandle);
  assert.equal(Number(requests[0].searchParams.get("endTime")), finalRiskCandle + FOUR_HOURS);
  assert.deepEqual(capture.marks.map(mark => mark.candleTimestamp), [firstRiskCandle, latestSettlement - FOUR_HOURS]);
  assert.deepEqual(capture.candles.map(candle => candle.timestamp), [firstRiskCandle, firstRiskCandle + FOUR_HOURS, latestSettlement - FOUR_HOURS, latestSettlement, finalRiskCandle]);
});

test("Bitget historical mark capture refuses missing or unaligned settlement prices", async (t) => {
  const settlementTime = Math.floor((Date.now() - FOUR_HOURS) / FOUR_HOURS) * FOUR_HOURS;
  await assert.rejects(getBitgetHistoricalFundingMarkPrices("UNKNOWNUSDT", [{ timestamp: settlementTime, rate: 0 }]), /supported stock-perpetual/);
  await assert.rejects(getBitgetHistoricalFundingMarkPrices("NVDAUSDT", [{ timestamp: settlementTime + 1, rate: 0 }]), /do not align/);
  t.mock.method(globalThis, "fetch", async () => Response.json({ code: "00000", requestTime: Date.now(), data: [] }));
  await assert.rejects(getBitgetHistoricalFundingMarkPrices("NVDAUSDT", [{ timestamp: settlementTime, rate: 0 }]), /coverage is incomplete/);
});

test("Bitget historical mark capture rejects a stale provider response", async (t) => {
  const settlementTime = Math.floor((Date.now() - FOUR_HOURS) / FOUR_HOURS) * FOUR_HOURS;
  const candleTime = settlementTime - FOUR_HOURS;
  t.mock.method(globalThis, "fetch", async () => Response.json({ code: "00000", requestTime: Date.now() - 121_000, data: [[String(candleTime), "100", "101", "99", "100", "0", "0"]] }));
  await assert.rejects(getBitgetHistoricalFundingMarkPrices("NVDAUSDT", [{ timestamp: settlementTime, rate: 0 }]), /stale historical mark-price/);
});

test("Bitget historical mark capture checks freshness on every page", async (t) => {
  const last = Math.floor((Date.now() - FOUR_HOURS) / FOUR_HOURS) * FOUR_HOURS;
  const first = last - 200 * FOUR_HOURS;
  const settlements = Array.from({ length: 201 }, (_, index) => ({ timestamp: first + index * FOUR_HOURS, rate: 0 }));
  let page = 0;
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(String(input));
    const pageStart = Number(url.searchParams.get("startTime"));
    const pageEnd = Number(url.searchParams.get("endTime"));
    const data = [];
    for (let timestamp = pageStart; timestamp < pageEnd; timestamp += FOUR_HOURS) data.push([String(timestamp), "100", "101", "99", "100", "0", "0"]);
    page += 1;
    return Response.json({ code: "00000", requestTime: page === 1 ? Date.now() - 121_000 : Date.now(), data });
  });
  await assert.rejects(getBitgetHistoricalFundingMarkPrices("NVDAUSDT", settlements), /stale historical mark-price page/);
});
