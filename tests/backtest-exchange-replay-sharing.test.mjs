import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createBacktestExperimentManifest, verifyBacktestExperimentManifest } from "../lib/backtest-manifest.ts";
import { runBacktest } from "../lib/backtest.ts";

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const start = Date.UTC(2026, 0, 1);
const candles = Array.from({ length: 540 }, (_, index) => {
  const close = 100 + index * 0.04 + 4 * Math.sin(index / 13) + Math.sin(index / 3);
  const prior = index ? 100 + (index - 1) * 0.04 + 4 * Math.sin((index - 1) / 13) + Math.sin((index - 1) / 3) : close;
  return { timestamp: start + index * FOUR_HOURS, open: prior, high: Math.max(prior, close) + 0.2, low: Math.min(prior, close) - 0.2, close, volume: 10_000 + index, turnover: close * (10_000 + index) };
});
const capturedAt = candles.at(-1).timestamp + FOUR_HOURS;
const firstSettlement = Math.ceil((candles[50].timestamp + FOUR_HOURS) / (2 * FOUR_HOURS)) * (2 * FOUR_HOURS);
const fundingSettlements = Array.from({ length: Math.floor((capturedAt - firstSettlement) / (2 * FOUR_HOURS)) + 1 }, (_, index) => {
  const timestamp = firstSettlement + index * 2 * FOUR_HOURS;
  const mark = candles.find(candle => candle.timestamp === timestamp - FOUR_HOURS);
  return { timestamp, rate: 0.0001, markPrice: mark.close, markCandleTimestamp: mark.timestamp };
});
const riskMarkCandles = candles.slice(50).map(({ timestamp, open, high, low, close }) => ({ timestamp, open, high, low, close }));
const contractSpecification = {
  symbol: "NVDAUSDT", baseCoin: "NVDA", quoteCoin: "USDT", makerFeeRate: "0.0002", takerFeeRate: "0.0006",
  minTradeNum: "0.01", minTradeUSDT: "5", priceEndStep: "1", pricePlace: "2", volumePlace: "2", sizeMultiplier: "0.01",
  maxOrderQty: "71000", maxMarketOrderQty: "17000", minLever: "1", maxLever: "100", openCostUpRatio: "0.01", posLimit: "0.2",
  supportMarginCoins: ["USDT"], symbolType: "perpetual", symbolStatus: "normal", fundInterval: "8", isRwa: "YES",
};
const positionTiers = [
  { symbol: "NVDAUSDT", level: "1", startUnit: "0", endUnit: "20000", leverage: "100", keepMarginRate: "0.005" },
  { symbol: "NVDAUSDT", level: "2", startUnit: "20000", endUnit: "100000", leverage: "50", keepMarginRate: "0.01" },
];
const exchangeExecution = { contractSpecification, positionTiers, markCandles: riskMarkCandles, leverage: 1 };
const result = runBacktest("NVDAUSDT", "4H", candles, capturedAt, "sma_trend_v1", fundingSettlements, 8, exchangeExecution);
const manifest = createBacktestExperimentManifest({
  symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", assetName: "NVIDIA", assetKind: "stock-perpetual",
  strategyKey: result.strategyKey, candles, splitIndex: result.splitIndex, trainStart: result.trainStart, capturedAt,
  providerTimestamp: capturedAt, feeBpsPerSide: result.parameters.feeBpsPerSide, slippageBpsPerSide: result.parameters.slippageBpsPerSide,
  initialEquity: result.parameters.initialEquity, sourceRevision: "a".repeat(40), fundingSettlements, fundingIntervalHours: 8,
  fundingReceivedAt: capturedAt, fundingMarkProviderTimestamp: capturedAt, fundingMarkReceivedAt: capturedAt,
  contractSpecification: { specification: contractSpecification, providerTimestamp: capturedAt, receivedAt: capturedAt },
  riskMarkCandles, riskMarkProviderTimestamp: capturedAt, riskMarkReceivedAt: capturedAt,
  positionTierCapture: { tiers: positionTiers, providerTimestamp: capturedAt, receivedAt: capturedAt },
});

test("public v4 replay publication preserves and verifies the risk archives", async () => {
  const runId = "d475bd46-5035-4ae5-9f19-e2959a4f0734";
  const publicId = "d2c5b271-9da4-4df1-8798-14a430cf91fc";
  const run = {
    id: runId, symbol: "NVDAUSDT", interval: "4H", strategy_key: "sma_trend_v1", candles,
    train_metrics: result.train, test_metrics: result.test, candle_count: candles.length,
    data_start: new Date(candles[0].timestamp).toISOString(), data_end: new Date(candles.at(-1).timestamp).toISOString(), created_at: new Date(capturedAt).toISOString(),
    parameters: {
      marketCategory: "USDT-FUTURES", assetName: "NVIDIA", assetKind: "stock-perpetual", initialEquity: 10_000,
      feeBpsPerSide: result.parameters.feeBpsPerSide, slippageBpsPerSide: result.parameters.slippageBpsPerSide,
      candleHash: "a".repeat(64), experimentManifest: manifest,
      fundingSettlements, fundingIntervalHours: 8, fundingReceivedAt: capturedAt, fundingMarkReceivedAt: capturedAt,
      contractSpecificationReceivedAt: capturedAt, riskMarkCandles, riskMarkReceivedAt: capturedAt, positionTierReceivedAt: capturedAt,
      marketObservation: { quoteCurrency: "USDT" }, marketObservationDigest: "b".repeat(64), researchRunId: "private-research-run",
    },
  };
  const calls = [];
  const query = table => ({
    filters: [], values: null,
    select() { return this; }, eq(column, value) { this.filters.push([column, value]); return this; },
    is(column, value) { this.filters.push([column, value]); return this; }, gt(column, value) { this.filters.push([column, value]); return this; },
    lte(column, value) { this.filters.push([column, value]); return this; },
    update(values) { this.values = values; calls.push({ table, operation: "update", values }); return this; },
    insert(values) { this.values = values; calls.push({ table, operation: "insert", values }); return this; },
    maybeSingle() { return Promise.resolve({ data: table === "strategy_backtest_runs" ? run : null, error: null }); },
    single() { return Promise.resolve({ data: { public_id: publicId, expires_at: this.values.expires_at }, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: null, error: null }).then(resolve, reject); },
  });
  const db = { from(table) { return query(table); } };
  globalThis.exchangeReplayTest = { db };
  const mocks = {
    "next/server": "export const NextResponse=class extends Response { static json(data,init={}) { return Response.json(data,init); } };",
    "@/lib/supabase/server": "export const createClient=async()=>globalThis.exchangeReplayTest.db;",
    "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.exchangeReplayTest.db;",
    "@/lib/supabase/auth-user": "export const getServerAuthState=async()=>({user:{id:'owner'},errorCode:null});",
  };
  const hooks = registerHooks({ resolve(specifier, _context, nextResolve) {
    if (specifier === "@/lib/backtest-manifest") return { url: new URL("../lib/backtest-manifest.ts", import.meta.url).href, shortCircuit: true };
    if (mocks[specifier]) return { url: `data:text/javascript,${encodeURIComponent(mocks[specifier])}`, shortCircuit: true };
    return nextResolve(specifier);
  } });
  try {
    const route = await import("../app/api/strategy-replays/route.ts?test=exchange-aware-publish");
    const response = await route.POST(new Request("https://tidelight.app/api/strategy-replays", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ runId }) }));
    assert.equal(response.status, 200);
    const insert = calls.find(call => call.operation === "insert" && call.table === "public_strategy_replays");
    assert.ok(insert);
    assert.equal(insert.values.payload.experimentManifest.engine.version, "alpha-backtest-v4");
    assert.equal(insert.values.payload.run.parameters.riskMarkCandles.length, riskMarkCandles.length);
    assert.deepEqual(insert.values.payload.run.parameters.riskMarkCandles, riskMarkCandles);
    assert.deepEqual(insert.values.payload.experimentManifest.dataset.positionTiers.tiers, positionTiers);
    assert.equal(verifyBacktestExperimentManifest(insert.values.payload.experimentManifest, insert.values.payload.candles, insert.values.payload.run.parameters.fundingSettlements, insert.values.payload.run.parameters.riskMarkCandles), true);
    assert.equal("researchRunId" in insert.values.payload.run.parameters, false);
    assert.equal("marketObservation" in insert.values.payload.run.parameters, false);
    run.parameters.riskMarkCandles[0] = { ...run.parameters.riskMarkCandles[0], low: run.parameters.riskMarkCandles[0].low - 1 };
    const tamperedMarkResponse = await route.POST(new Request("https://tidelight.app/api/strategy-replays", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ runId }) }));
    assert.equal(tamperedMarkResponse.status, 422);
    run.parameters.riskMarkCandles = riskMarkCandles;
    run.parameters.experimentManifest.dataset.positionTiers.tiers[0].keepMarginRate = "0.02";
    const tamperedTierResponse = await route.POST(new Request("https://tidelight.app/api/strategy-replays", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ runId }) }));
    assert.equal(tamperedTierResponse.status, 422);
  } finally {
    hooks.deregister();
    delete globalThis.exchangeReplayTest;
  }
});
