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
  const source = await readFile(new URL("../app/markets/compare/options-at-expiry/" + file, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", "fetch", compiled)(load, exports, fetch);
  return exports;
}

test("guest scenarios require explicit assumptions and recompute after edits without sharing them", async t => {
  const dom = new JSDOM("<div id='app'></div>", { url: "https://example.test/markets/compare/options-at-expiry" });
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

  const engine = require("../lib/private-options-expiry.ts");
  const view = await component("expiry-scenario.tsx", name =>
    name.endsWith(".css") ? { default: {} } : name === "@/app/ui/language-provider" ? { localizeAfterHydration: {} }
      : name === "@/lib/private-options-expiry" ? engine : require(name),
  () => { throw Error("no provider requests"); });
  await act(async () => root.render(React.createElement(view.default)));
  const button = name => [...document.querySelectorAll("button")].find(node => node.textContent === name);
  const click = name => act(async () => button(name).click());
  const fill = (control, value) => act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), "value").set.call(control, value);
    control.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  const [strike, premium, fees] = document.querySelectorAll("input");
  const prices = document.querySelector("textarea");
  assert.equal(document.querySelector("form"), null);
  assert.ok([strike, premium, fees, prices].every(field => field.value === ""));
  await click("Call");
  await click("Writer · short");
  assert.match(document.body.textContent, /unlimited amount/i);
  await fill(strike, "100");
  await fill(premium, "4");
  await fill(prices, "110\n100\n99");
  await click("Calculate");
  assert.match(document.querySelector("[role=alert]").textContent, /total fees per share/i);
  assert.equal(document.querySelector("dl"), null);
  await fill(fees, "1");
  await click("Calculate");
  assert.match(document.querySelector("h2").textContent, /−\$7\.00 per share/);
  assert.match(document.querySelector("dl").textContent, /Unlimited loss/);
  const rows = [...document.querySelectorAll("[aria-label='Explore expiry scenarios'] button")];
  assert.equal(rows.length, 3);
  assert.equal(rows[2].getAttribute("aria-pressed"), "true");
  await act(async () => rows[0].click());
  assert.match(document.querySelector("h2").textContent, /\+\$3\.00 per share/);
  await click("Put");
  assert.equal(document.querySelector("dl"), null);
  assert.doesNotMatch(document.body.textContent, /unlimited amount/i);
  await click("Calculate");
  assert.match(document.querySelector("dl").textContent, /−\$97\.00/);
  await fill(fees, "0");
  assert.equal(document.querySelector("dl"), null);
  await click("Holder · long");
  await click("Calculate");
  assert.match(document.querySelector("h2").textContent, /−\$4\.00 per share/);
  await click("Clear");
  assert.ok([strike, premium, fees, prices].every(field => field.value === ""));
  assert.equal(document.querySelector("[aria-pressed=true]"), null);
  assert.equal(document.querySelector("dl"), null);
  assert.equal(window.location.search, "");
  assert.equal(window.localStorage.length, 0);
  assert.equal(window.sessionStorage.length, 0);
});
