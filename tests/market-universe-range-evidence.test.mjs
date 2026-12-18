import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const React = require("react");
const ts = require("typescript");

test("Market Map does not invent a marker for missing or inconsistent price ranges", async () => {
  const dom = new JSDOM('<div id="test"></div>');
  const keys = ["window", "document", "fetch", "IS_REACT_ACT_ENVIRONMENT"];
  const previous = keys.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
  let root;
  try {
    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const { createRoot } = require("react-dom/client");
    const bounds = [[null, 20, 15], [10, null, 15], [10, 10, 10], [10, 20, 21], [10, 20, 12.5], [10, 20, 20]];
    const assets = bounds.map(([low24h, high24h, lastPrice], i) => ({
      symbol: `A${i}USDT`, name: `Asset ${i}`, kind: "crypto", providerTimestamp: null,
      lastPrice, low24h, high24h, change24h: null, turnover24h: null,
    }));
    globalThis.fetch = async (url) => {
      assert.equal(url, "/api/market/universe");
      return new Response(JSON.stringify({ assets, coverage: { total: 6, rTokens: 0, crypto: 6 }, staleAfterMs: 30_000 }));
    };
    const stubs = {
      "next/link": function Link(props) { return React.createElement("a", props); },
      "@/lib/bitget-reality-timetable": { realityTimetable: () => ({ label: "Fixture timetable" }) },
      "@/lib/instrument-identity": { describeInstrumentFreshness: () => ({ status: "unverified" }) },
      "@/lib/bitget-spot-quote-evidence": { countFreshBitgetRealityQuotes: () => 0 },
      "@/lib/issuer-logo": { issuerLogoUrl: () => undefined },
      "@/app/ui/issuer-logo": function IssuerLogo() { return null; },
      "@/lib/market-universe-search": { searchMarketUniverse: (rows) => rows },
    };
    const compiled = ts.transpileModule(readFileSync(new URL("../app/ui/market-universe.tsx", import.meta.url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    }).outputText;
    const compiledModule = { exports: {} };
    new Function("module", "exports", "require", compiled)(
      compiledModule, compiledModule.exports, (id) => Object.hasOwn(stubs, id) ? stubs[id] : require(id),
    );
    const target = document.getElementById("test");
    root = createRoot(target);
    await React.act(async () => root.render(React.createElement(compiledModule.exports.default)));
    assert.deepEqual(Array.from(target.querySelectorAll(".range-line"), (el) => el.querySelector("i")?.style.left ?? null),
      [null, null, null, null, "25%", "100%"]);
    assert.match(target.querySelector(".universe-range").textContent, /24H LOW.*24H HIGH.*20\.00/);
  } finally {
    try {
      if (root) await React.act(async () => root.unmount());
    } finally {
      dom.window.close();
      keys.forEach((key, i) => previous[i] ? Object.defineProperty(globalThis, key, previous[i]) : delete globalThis[key]);
    }
  }
});
