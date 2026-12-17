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

function asset(symbol) {
  return { asset: { symbol, baseCoin: symbol.slice(0, -4), quoteCoin: "USDT", kind: "rtoken", name: symbol, lastPrice: 175, change24h: null, high24h: null, low24h: null, open24h: null, tradingSessions: [], turnover24h: null, volume24h: null, weekendTradable: null } };
}

function history(symbol, interval, close) {
  return { symbol, interval, provider: "Bitget", candles: [0, 1].map(i => ({ timestamp: 1780000000000 + i * 3600000, open: close, high: close + 1, low: close - 1, close, volume: 5 })) };
}

test("spot chart, date range, closing price and share control use only the selected snapshot", async t => {
  const { window } = new JSDOM("<div id='app'></div>", { url: "https://example.test/markets/RAAPLUSDT" });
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
  const requests = [];
  const fetch = (url, options) => new Promise(resolve => requests.push({ url, signal: options?.signal, resolve }));
  const share = await component("chart-share-button.tsx", name => name.endsWith(".css") ? { default: {} } : require(name), fetch);
  const empty = () => null;
  const dependencies = {
    "next/link": { default: empty },
    "@/app/ui/use-modal-keyboard": { useModalKeyboard: empty },
    "@/app/ui/chart-share-button": share,
    "@/lib/bitget-reality-timetable": await import("../lib/bitget-reality-timetable.ts"),
    "@/lib/reality-session-view": await import("../lib/reality-session-view.ts"),
    "@/lib/research-instrument-session": await import("../lib/research-instrument-session.ts"),
    "@/lib/venue-market-sessions": await import("../lib/venue-market-sessions.ts"),
  };
  const load = name => dependencies[name] ?? (name.endsWith(".css") ? { default: {} } : require(name));
  const context = await component("research-instrument-context.tsx", load, fetch);
  dependencies["@/app/ui/research-instrument-context"] = context;
  dependencies["./research-instrument-context"] = context;
  dependencies["@/app/ui/market-session-indicator"] = await component("market-session-indicator.tsx", load, fetch);
  const { default: Detail } = await component("asset-detail.tsx", name => dependencies[name] ?? (name.startsWith("@/") || name.endsWith(".css") ? { default: empty } : require(name)), fetch);
  const show = symbol => act(async () => root.render(React.createElement(Detail, { symbol })));
  const find = selector => document.querySelector(selector);
  const choose = interval => act(async () => Array.from(document.querySelectorAll(".asset-intervals button")).find(button => button.textContent === interval).click());
  const answer = (path, data) => act(async () => {
    const record = requests.find(entry => !entry.sent && entry.url === "/api/market/assets/" + path);
    assert.ok(record, path);
    record.sent = true;
    record.resolve({ ok: true, json: async () => data });
  });
  const unavailable = () => {
    assert.equal(find(".asset-chart"), null);
    assert.equal(find('[aria-label="Share chart"]').disabled, true);
    assert.doesNotMatch(find(".asset-chart-foot").textContent, /\d+ candles|Last close \$/);
    assert.match(find(".asset-facts").textContent, /Awaiting candles/);
  };
  const available = (interval, close) => {
    assert.ok(find(".asset-chart"));
    assert.equal(find('[aria-label="Share chart"]').disabled, false);
    const footer = find(".asset-chart-foot").textContent;
    assert.ok(footer.includes("2 candles · " + interval));
    assert.ok(footer.includes("Last close $" + close));
    assert.doesNotMatch(find(".asset-facts").textContent, /Awaiting candles/);
  };
  await show("RAAPLUSDT");
  await answer("RAAPLUSDT", asset("RAAPLUSDT"));
  unavailable();
  await answer("RAAPLUSDT/candles?interval=1D", history("RAAPLUSDT", "1D", 165));
  available("1D", 165);
  await choose("1H");
  unavailable();
  await choose("1D");
  unavailable();
  assert.equal(requests.find(entry => entry.url.endsWith("=1H")).signal.aborted, true);
  await answer("RAAPLUSDT/candles?interval=1H", history("RAAPLUSDT", "1H", 166));
  unavailable();
  await answer("RAAPLUSDT/candles?interval=1D", history("RAAPLUSDT", "1D", 167));
  available("1D", 167);
  for (const [interval, wrong] of [["1H", { symbol: "RNVDAUSDT" }], ["1D", { interval: "4H" }], ["4H", { provider: "Elsewhere" }]]) {
    await choose(interval);
    await answer("RAAPLUSDT/candles?interval=" + interval, { ...history("RAAPLUSDT", interval, 168), ...wrong });
    unavailable();
    assert.match(find(".asset-chart-empty").textContent, /match/i);
  }
  assert.match(find(".stock-market-state summary").textContent, /Check exchange hours/);
  assert.equal(requests.some(record => record.url.endsWith("instrument-catalog") || record.url.endsWith("fundamentals")), false);
  await act(async () => find(".stock-market-state summary").click());
  const catalogRequest = requests.find(record => record.url === "/api/market/instrument-catalog");
  assert.ok(catalogRequest);
  assert.match(find(".stock-market-state summary").textContent, /Checking the exchange/);
  await choose("1H");
  await show("RNVDAUSDT");
  assert.equal(find(".asset-profile"), null);
  await answer("RNVDAUSDT", asset("RNVDAUSDT"));
  assert.equal(catalogRequest.signal.aborted, true);
  await answer("RAAPLUSDT/fundamentals", { status: "unavailable" });
  await act(async () => catalogRequest.resolve({ ok: true, json: async () => ({ status: "empty" }) }));
  assert.match(find(".stock-market-state summary").textContent, /Check exchange hours/);
  assert.doesNotMatch(find(".stock-market-state").textContent, /RAAPL|Nasdaq|Scheduled open|Scheduled closed/);
  await answer("RAAPLUSDT/candles?interval=1H", history("RAAPLUSDT", "1H", 169));
  unavailable();
  await answer("RNVDAUSDT/candles?interval=1D", history("RNVDAUSDT", "1D", 170));
  available("1D", 170);
  await show("RAMDUSDT");
  await answer("RAMDUSDT", asset("RAAPLUSDT"));
  assert.equal(find(".asset-profile"), null);
  assert.match(find('[role="alert"]').textContent, /match/i);
  await show("BTCUSDT");
  await answer("BTCUSDT", { asset: { ...asset("BTCUSDT").asset, kind: "crypto" } });
  assert.equal(find(".stock-market-state"), null);
  assert.equal(find(".stock-context-card"), null);
});
