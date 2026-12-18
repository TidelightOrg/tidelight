import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import ts from "typescript";

const require = createRequire(import.meta.url);

test("the watchlist promises only the final number of companies remaining", async (t) => {
  const dom = new JSDOM("<main></main>");
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const original = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  t.after(() => {
    dom.window.close();
    for (const [key, descriptor] of Object.entries(original)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const React = require("react");
  const { createRoot } = require("react-dom/client");
  function FixtureLink({ children, ...props }) {
    return React.createElement("a", props, children);
  }
  function FixtureEmpty() { return null; }
  const mocks = {
    react: React,
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/link": FixtureLink,
    "./watchlist-preview": { __esModule: true, default: FixtureEmpty, WatchFolder: FixtureEmpty },
    "./watchlist-board.module.css": {},
    "@/app/actions": {
      addWatchlistItem: () => assert.fail("unexpected account action"),
      removeWatchlistItem: () => assert.fail("unexpected account action"),
    },
    "@/app/ui/issuer-logo": FixtureEmpty,
    "@/lib/issuer-logo": { issuerLogoUrl: () => null },
  };
  const source = readFileSync(new URL("../app/ui/watchlist-board.tsx", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } });
  const fixtureModule = { exports: {} };
  runInNewContext(outputText, { module: fixtureModule, exports: fixtureModule.exports, require(id) {
    assert.ok(Object.hasOwn(mocks, id), "unexpected dependency: " + id);
    return mocks[id];
  } });
  const root = createRoot(document.querySelector("main"));
  const rows = () => document.querySelectorAll("article").length;
  const more = () => document.querySelector('[aria-controls="watchlist-card-grid"]');
  const items = Array.from({ length: 13 }, (_, i) => ({ symbol: "PAIR" + i, company_name: "Mock " + i }));
  try {
    await React.act(async () => root.render(React.createElement(fixtureModule.exports.default, { items, signedIn: true })));
    assert.equal(rows(), 6);
    assert.equal(more().firstChild.textContent, "Show 6 more companies");
    await React.act(async () => more().click());
    assert.equal(rows(), 12);
    assert.equal(more().firstChild.textContent, "Show 1 more company");
    await React.act(async () => more().click());
    assert.equal(rows(), 13);
    assert.equal(more().firstChild.textContent, "Show the first 6");
    await React.act(async () => more().click());
    assert.equal(rows(), 6);
  } finally {
    await React.act(async () => root.unmount());
  }
});
