import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const source = await readFile(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(`${source}\nexport { PaperExecutionEstimate, FundingStat };`, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
const renderedModule = { exports: {} };
const load = name => name === "@/lib/execution-feasibility" ? require("../lib/execution-feasibility.ts") : name.startsWith("@/") || name === "next/navigation" ? {} : require(name);
new Function("require", "module", "exports", compiled)(load, renderedModule, renderedModule.exports);
const { PaperExecutionEstimate, FundingStat } = renderedModule.exports;
const book = { asks: [{ price: 101, size: 2 }], bids: [{ price: 99, size: 2 }], timestamp: 20_000, receivedAt: 20_000, processingMs: 0 };
const clocks = { providerTimestamp: 20_000, receivedAt: 20_000 };
const props = { action: "open_long", quantity: 1, direction: null, symbol: "NVDAUSDT", market: { market: { symbol: "NVDAUSDT" }, funding: { ...clocks, rate: 0.001, nextUpdate: 30_000 }, orderbook: book }, clientRequestStartedAt: 50_000, now: 51_000, chinese: false };
const render = overrides => renderToStaticMarkup(React.createElement(PaperExecutionEstimate, { ...props, ...overrides }));
const withBook = overrides => ({ ...props.market, orderbook: { ...book, ...overrides } });

test("funding uses only a fresh valid book with the sweep's age and skew limits", () => {
  assert.match(render({}), /Would pay \$0\.10 · 0\.1000%/);
  for (const timestamp of [null, 5_999, 25_001]) {
    assert.match(render({ market: withBook({ timestamp }) }), /Unavailable · fresh funding rate required/);
  }
  assert.match(render({ market: withBook({ timestamp: 6_000 }) }), /Would pay \$0\.10/);
  assert.match(render({ market: withBook({ timestamp: 25_000 }) }), /Would pay \$0\.10/);
  assert.match(render({ market: withBook({ bids: [{ price: 102, size: 1 }] }) }), /Unavailable · fresh funding rate required/);
});

test("funding uses the update clock and client rate age without promising a settlement", () => {
  assert.doesNotMatch(render({}), /settlement/i);
  assert.match(render({}), /Funding at current rate/);
  assert.match(render({ market: { ...props.market, funding: { ...clocks, rate: 0.001, nextUpdate: 21_000 } } }), /Unavailable · fresh funding rate required/);
  assert.match(render({ market: { ...props.market, funding: null } }), /Unavailable · fresh funding rate required/);
  assert.match(render({ now: 65_001, market: withBook({ timestamp: 35_000, receivedAt: 35_000, processingMs: 16_000 }) }), /Unavailable · fresh funding rate required/);
  assert.match(render({ action: "open_short", chinese: true }), /预计收取 \$0\.10 · 0\.1000%/);
  assert.match(render({ market: { ...props.market, funding: { ...clocks, rate: 0, nextUpdate: 30_000 } } }), /About \$0\.00 · 0\.0000%/);
});

const stat = (funding, overrides = {}) => renderToStaticMarkup(React.createElement(FundingStat, { funding, now: 21_000, chinese: false, ...overrides }));
const rate = { ...clocks, rate: -0.0001, nextUpdate: 21_000 + 25_565_000, intervalHours: 8 };

test("desk shows an hours/minutes/seconds funding update countdown and only verified cadence", () => {
  assert.match(stat(rate), /FUNDING \/ NEXT UPDATE.*-0\.0100%.*07:06:05 · 8h/);
  assert.match(stat({ ...rate, rate: 0, intervalHours: 4, nextUpdate: 81_000 }), /0\.0000%.*00:01:00 · 4h/);
  for (const intervalHours of [null, undefined, false, -4, 0, 4.5, 25]) {
    assert.match(stat({ ...rate, intervalHours }), /07:06:05<\/small>/);
  }
  assert.match(stat(rate, { chinese: true }), /资金费率 \/ 下次更新.*07:06:05 · 8小时/);
});

test("desk drops expired updates and stale snapshots instead of freezing a funding rate", () => {
  for (const overrides of [{ now: null }, { now: 19_999 }, { now: 35_001 }, { now: NaN }]) {
    assert.match(stat(rate, overrides), /<b>—<\/b>/);
  }
  for (const funding of [null, { ...rate, nextUpdate: 21_000 }, { ...rate, rate: NaN }, { ...rate, nextUpdate: Infinity }]) {
    assert.match(stat(funding), /<b>—<\/b>/);
  }
});

test("provider age survives delivery and is checked separately from server receipt and the order book", () => {
  for (const times of [{ providerTimestamp: 5_100 }, { providerTimestamp: 25_001 }, { providerTimestamp: undefined }, { receivedAt: undefined }]) {
    assert.match(stat({ ...rate, ...times }), /<b>—<\/b>/);
    const market = { ...props.market, funding: { ...props.market.funding, ...times } };
    assert.match(render({ market }), /Unavailable · fresh funding rate required/);
  }
  assert.match(stat({ ...rate, providerTimestamp: 6_000 }), /07:06:05/);
  assert.match(stat({ ...rate, providerTimestamp: 25_000 }), /07:06:05/);
  assert.match(render({ now: 65_001, market: { ...withBook({ timestamp: 35_000, receivedAt: 35_000, processingMs: 16_000 }), funding: { ...props.market.funding, providerTimestamp: 35_000, receivedAt: 35_000, nextUpdate: 45_000 } } }), /Unavailable · fresh funding rate required/);
});
