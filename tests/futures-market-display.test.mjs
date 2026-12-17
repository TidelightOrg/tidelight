import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const React = require("react");
const { act } = React;

async function component(file, load, fetch) {
  const source = await readFile(new URL("../app/ui/" + file, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", "fetch", compiled)(load, exports, fetch);
  return exports;
}

function snapshot(symbol, interval, close) {
  const now = Date.now();
  return {
    interval, market: { symbol, lastPrice: close, providerTimestamp: now, high24h: close + 1, low24h: close - 1, open24h: close, change24h: 0, volume24h: 3, turnover24h: 9 },
    candles: [0, 1].map(i => ({ timestamp: now - (1 - i) * 900000, open: close, high: close + 1, low: close - 1, close, volume: 5 })),
    funding: null, orderbook: { asks: [{ price: close + 1, size: 2 }], bids: [{ price: close - 1, size: 2 }], timestamp: now, receivedAt: now },
    trades: [{ id: "trade", timestamp: now, side: "buy", price: close, size: 3 }],
  };
}

test("the desk never relabels the prior contract's chart, depth, shares, errors or trades", async t => {
  const dom = new JSDOM("<div id='app'></div>", { url: "https://example.test/futures" });
  const { window } = dom;
  const { document } = window;
  Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = require("react-dom/client").createRoot(document.querySelector("#app"));
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });

  let poll;
  const requests = [];
  window.setInterval = (fn, ms) => { if (ms === 8000) poll = fn; return 1; };
  const fetch = (url, options) => new Promise(resolve => requests.push({ url, signal: options.signal, resolve }));
  const share = await component("chart-share-button.tsx", name => name.endsWith(".css") ? { default: {} } : require(name), fetch);
  const empty = () => null;
  const dependencies = {
    "next/navigation": { useRouter: () => ({}) },
    "next/link": { default: empty },
    "@/app/ui/language-provider": { useLanguage: () => ({ language: "en" }) },
    "@/app/ui/use-modal-keyboard": { useModalKeyboard: empty },
    "@/app/ui/chart-share-button": share,
    "@/lib/backtest": { ALPHA_STRATEGIES: {}, BACKTEST_STRATEGY: "test" },
    "@/lib/bitget-market": { STOCK_PERP_UNIVERSE: ["NVDAUSDT", "AMDUSDT"] },
    "@/lib/execution-feasibility": require("../lib/execution-feasibility.ts"),
    "@/lib/market-quote-freshness": require("../lib/market-quote-freshness.ts"),
    "@/lib/futures-paper-equity": require("../lib/futures-paper-equity.ts"),
    "@/app/ui/futures-workshop-panels": { LeverageControl: empty, OrderGuideSheet: empty, OrderTypeControl: empty, TradingToolsButton: empty },
  };
  const { default: Desk } = await component("futures-trading-station.tsx", name => dependencies[name] ?? (name.startsWith("@/") ? { default: empty } : require(name)), fetch);
  await act(async () => root.render(React.createElement(Desk, { signedIn: false, cash: 10000, position: null, fills: [], decisions: [] })));
  const find = selector => document.querySelector(selector);
  const click = label => act(async () => Array.from(document.querySelectorAll("button")).find(button => button.textContent === label).click());
  const change = symbol => act(async () => {
    const select = find(".station-market-strip select");
    select.value = symbol;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  const answer = (index, data) => act(async () => requests[index].resolve({ ok: !data.error, json: async () => data }));
  const waiting = () => {
    assert.equal(find(".station-book-row, .station-trade-row, .station-depth-ratio, .station-spread"), null);
    assert.equal(find(".station-ohlc b").textContent, "—");
    assert.equal(find('[aria-label="Share chart"]').disabled, true);
    assert.match(find(".station-chart-foot").textContent, /^0 candles/);
    assert.ok(find(".station-chart-empty"));
  };
  const ready = price => {
    assert.equal(find(".station-ohlc b").textContent, String(price));
    assert.equal(find('[aria-label="Share chart"]').disabled, false);
    assert.match(find(".station-chart-foot").textContent, /^2 candles/);
    assert.equal(find(".station-chart-empty"), null);
  };

  waiting();
  await answer(0, snapshot("NVDAUSDT", "15m", 150));
  ready(150);
  assert.ok(find(".station-book-row"));
  await click("Recent trades");
  assert.equal(find(".station-trade-row b").textContent, "150");
  poll();
  await change("AMDUSDT");
  assert.equal(requests[1].signal.aborted, true);
  assert.match(requests[2].url, /symbol=AMDUSDT&interval=15m/);
  waiting();
  await answer(1, snapshot("NVDAUSDT", "15m", 151));
  waiting();
  await answer(2, snapshot("NVDAUSDT", "15m", 152));
  waiting();
  assert.match(find(".station-chart-empty").textContent, /matching/);
  await change("NVDAUSDT");
  waiting();
  assert.doesNotMatch(find(".station-chart-empty").textContent, /matching/);
  await answer(3, snapshot("NVDAUSDT", "15m", 153));
  ready(153);

  await click("Order book");
  await click("1H");
  assert.equal(requests[3].signal.aborted, true);
  assert.match(requests[4].url, /symbol=NVDAUSDT&interval=1H/);
  waiting();
  await answer(4, snapshot("NVDAUSDT", "15m", 154));
  waiting();
  poll();
  poll();
  await answer(6, snapshot("NVDAUSDT", "1H", 156));
  await answer(5, snapshot("NVDAUSDT", "1H", 155));
  ready(156);
  assert.equal(find(".station-book-row b").textContent, "157");
  assert.match(find(".station-chart-foot").textContent, /1H/);
  await click("1H");
  assert.equal(requests.length, 7);
  ready(156);
});
