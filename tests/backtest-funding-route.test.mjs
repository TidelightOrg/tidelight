import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { verifyBacktestExperimentManifest } from "../lib/backtest-manifest.ts";

const FOUR_HOURS = 4 * 60 * 60 * 1000;
const floor = Math.floor(Date.now() / FOUR_HOURS) * FOUR_HOURS;
const first = floor - 540 * FOUR_HOURS;
const candles = Array.from({ length: 540 }, (_, index) => {
  const close = 200 + index * 0.03 + 5 * Math.sin(index / 13);
  const open = index ? 200 + (index - 1) * 0.03 + 5 * Math.sin((index - 1) / 13) : 200;
  return { timestamp: first + index * FOUR_HOURS, open, high: Math.max(open, close) + 0.1, low: Math.min(open, close) - 0.1, close, volume: 10_000 + index, turnover: 2_000_000 + index };
});

test("US stock perpetual route saves only a fully covered exchange-aware v4 replay", async () => {
  const asset = { symbol: "NVDAUSDT", quoteCoin: "USDT", name: "NVIDIA Corporation", kind: "stock-perpetual", providerTimestamp: floor, receivedAt: Date.now(), instrumentStatus: "online", marketSessionStatus: "available", tradingSessions: ["24/7"], weekendTradable: true, marketSession: null };
  globalThis.backtestFundingRouteTest = { candles, asset, inserted: null, incomplete: false, markUnavailable: false, specificationUnavailable: false, tierUnavailable: false, providerTimestamp: floor };
  const mocks = {
    "@/lib/bitget-market": `
      export const STOCK_PERP_UNIVERSE=['NVDAUSDT'];
      export const getBitgetAsset=async()=>null;
      export const getBitgetStockPerp=async()=>globalThis.backtestFundingRouteTest.asset;
      export const getBitgetCandles=async()=>globalThis.backtestFundingRouteTest.candles;
      export const getBitgetHistoricalFunding=async(_symbol,startTime,endTime)=>{const cadence=8*60*60*1000;const first=Math.ceil(startTime/cadence)*cadence;const settlements=Array.from({length:Math.floor((endTime-first)/cadence)+1},(_,index)=>({timestamp:first+index*cadence,rate:0.0001}));return {settlements:globalThis.backtestFundingRouteTest.incomplete?settlements.slice(2):settlements,settlementIntervalHours:8,receivedAt:Date.now()};};
      export const getBitgetHistoricalFundingMarkPrices=async(_symbol,settlements,startAt)=>{if(globalThis.backtestFundingRouteTest.markUnavailable)throw new Error('mark-history-unavailable');return {marks:settlements.map(item=>({fundingTimestamp:item.timestamp,candleTimestamp:item.timestamp-4*60*60*1000,close:100})),candles:globalThis.backtestFundingRouteTest.candles.filter(item=>item.timestamp>=startAt).map(item=>({timestamp:item.timestamp,open:100,high:101,low:99,close:100})),providerTimestamp:globalThis.backtestFundingRouteTest.providerTimestamp,receivedAt:Date.now()};};
      export const getBitgetStockPerpContractSpecification=async()=>{if(globalThis.backtestFundingRouteTest.specificationUnavailable)throw new Error('contract-spec-unavailable');return {specification:{symbol:'NVDAUSDT',baseCoin:'NVDA',quoteCoin:'USDT',makerFeeRate:'0.0002',takerFeeRate:'0.0006',minTradeNum:'0.01',minTradeUSDT:'5',priceEndStep:'1',pricePlace:'2',volumePlace:'2',sizeMultiplier:'0.01',maxOrderQty:'71000',maxMarketOrderQty:'17000',minLever:'1',maxLever:'100',openCostUpRatio:'0.01',posLimit:'0.2',supportMarginCoins:['USDT'],symbolType:'perpetual',symbolStatus:'normal',fundInterval:'8',isRwa:'YES'},providerTimestamp:globalThis.backtestFundingRouteTest.providerTimestamp,receivedAt:Date.now()};};
      export const getBitgetStockPerpPositionTiers=async()=>{if(globalThis.backtestFundingRouteTest.tierUnavailable)throw new Error('tiers-unavailable');return {tiers:[{symbol:'NVDAUSDT',level:'1',startUnit:'0',endUnit:'1000000',leverage:'100',keepMarginRate:'0.005'}],providerTimestamp:globalThis.backtestFundingRouteTest.providerTimestamp,receivedAt:Date.now()};};
    `,
    "@/lib/supabase/server": `export const createClient=async()=>{
      return {
        from:()=>({
          insert:(values)=>{
            globalThis.backtestFundingRouteTest.inserted=values;
            return { select:()=>({ single:async()=>({data:{id:'93b1b5e8-64a4-4bc5-9ba0-f97bc0ad6a6c',created_at:new Date().toISOString()},error:null}) }) };
          }
        })
      };
    };`,
    "@/lib/supabase/auth-user": "export const getServerAuthState=async()=>({user:{id:'owner'},errorCode:null});",
  };
  const hooks = registerHooks({ resolve(specifier, _context, nextResolve) {
    if (specifier === "@/lib/backtest") return { url: new URL("../lib/backtest.ts", import.meta.url).href, shortCircuit: true };
    if (specifier === "@/lib/backtest-manifest") return { url: new URL("../lib/backtest-manifest.ts", import.meta.url).href, shortCircuit: true };
    if (specifier === "@/lib/backtest-funding") return { url: new URL("../lib/backtest-funding.ts", import.meta.url).href, shortCircuit: true };
    if (mocks[specifier]) return { url: `data:text/javascript,${encodeURIComponent(mocks[specifier])}`, shortCircuit: true };
    return nextResolve(specifier);
  } });
  try {
    const route = await import("../app/api/strategies/backtest/route.ts?test=funding-aware");
    const response = await route.POST(new Request("https://tidelight.app/api/strategies/backtest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", strategyKey: "sma_trend_v1" }) }));
    const firstResponseBody = await response.json();
    assert.equal(response.status, 200, JSON.stringify(firstResponseBody));
    const run = firstResponseBody.run;
    assert.equal(run.experimentManifest.engine.version, "alpha-backtest-v4");
    assert.equal(run.experimentManifest.execution.funding, "historical_settlements_included");
    assert.equal(run.experimentManifest.dataset.funding.settlementIntervalHours, 8);
    assert.equal(run.experimentManifest.dataset.funding.markPriceSource, "historical-4h-mark-candle-close");
    assert.equal(run.experimentManifest.dataset.markPrices.rowCount, run.fundingSettlements.length);
    assert.equal(run.experimentManifest.dataset.contractSpecification.specification.sizeMultiplier, "0.01");
    assert.equal(run.experimentManifest.dataset.positionTiers.rowCount, 1);
    assert.equal(run.experimentManifest.dataset.riskMarkCandles.rowCount, run.candles.length - 50);
    assert.equal(run.parameters.fundingIntervalHours, 8);
    assert.ok(run.fundingSettlements.length > 200);
    assert.ok(run.fundingSettlements.every(item => Number.isFinite(item.markPrice) && item.markCandleTimestamp === item.timestamp - FOUR_HOURS));
    assert.equal(globalThis.backtestFundingRouteTest.inserted.parameters.fundingMarkReceivedAt, run.experimentManifest.dataset.markPrices.receivedAt);
    assert.equal(globalThis.backtestFundingRouteTest.inserted.parameters.contractSpecificationReceivedAt, run.experimentManifest.dataset.contractSpecification.receivedAt);
    assert.equal(globalThis.backtestFundingRouteTest.inserted.parameters.positionTierReceivedAt, run.experimentManifest.dataset.positionTiers.receivedAt);
    assert.equal(globalThis.backtestFundingRouteTest.inserted.parameters.riskMarkReceivedAt, run.experimentManifest.dataset.riskMarkCandles.receivedAt);
    assert.ok(run.test.fundingCost > 0);
    assert.ok(run.test.exchangeFees > 0);
    assert.equal(verifyBacktestExperimentManifest(run.experimentManifest, run.candles, run.fundingSettlements, run.parameters.riskMarkCandles), true);
    assert.deepEqual(globalThis.backtestFundingRouteTest.inserted.parameters.fundingSettlements, run.fundingSettlements);
    assert.deepEqual(globalThis.backtestFundingRouteTest.inserted.parameters.experimentManifest, run.experimentManifest);

    globalThis.backtestFundingRouteTest.incomplete = true;
    const incompleteResponse = await route.POST(new Request("https://tidelight.app/api/strategies/backtest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", strategyKey: "sma_trend_v1" }) }));
    assert.equal(incompleteResponse.status, 422);
    assert.equal((await incompleteResponse.json()).code, "funding_history_unavailable");
    assert.deepEqual(globalThis.backtestFundingRouteTest.inserted.parameters.experimentManifest, run.experimentManifest, "incomplete rate coverage cannot overwrite or save a price-only fallback");

    globalThis.backtestFundingRouteTest.incomplete = false;
    globalThis.backtestFundingRouteTest.markUnavailable = true;
    const missingMarksResponse = await route.POST(new Request("https://tidelight.app/api/strategies/backtest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", strategyKey: "sma_trend_v1" }) }));
    assert.equal(missingMarksResponse.status, 422);
    assert.equal((await missingMarksResponse.json()).code, "instrument_evidence_unavailable");
    globalThis.backtestFundingRouteTest.markUnavailable = false;
    globalThis.backtestFundingRouteTest.specificationUnavailable = true;
    const missingSpecificationResponse = await route.POST(new Request("https://tidelight.app/api/strategies/backtest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", strategyKey: "sma_trend_v1" }) }));
    assert.equal(missingSpecificationResponse.status, 422);
    assert.equal((await missingSpecificationResponse.json()).code, "instrument_evidence_unavailable");
    globalThis.backtestFundingRouteTest.specificationUnavailable = false;
    globalThis.backtestFundingRouteTest.tierUnavailable = true;
    const missingTierResponse = await route.POST(new Request("https://tidelight.app/api/strategies/backtest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "NVDAUSDT", marketCategory: "USDT-FUTURES", interval: "4H", strategyKey: "sma_trend_v1" }) }));
    assert.equal(missingTierResponse.status, 422);
    assert.equal((await missingTierResponse.json()).code, "instrument_evidence_unavailable");
    assert.deepEqual(globalThis.backtestFundingRouteTest.inserted.parameters.experimentManifest, run.experimentManifest, "missing marks, contract terms, or position tiers cannot save a fallback replay");
  } finally {
    hooks.deregister();
    delete globalThis.backtestFundingRouteTest;
  }
});
