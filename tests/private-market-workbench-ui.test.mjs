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
  const source = await readFile(new URL("../app/markets/compare/workbench/" + file, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", "fetch", compiled)(load, exports, fetch);
  return exports;
}

test("guest workbench keeps data in memory, clears stale output, and rejects late local imports", async t => {
  const dom = new JSDOM("<div id='app'></div>", { url: "https://example.test/markets/compare/workbench" });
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

  const engine = require("../lib/private-market-workbench.ts");
  const view = await component("private-workbench.tsx", name =>
    name.endsWith(".css") ? { default: {} } : name === "@/app/ui/language-provider" ? { localizeAfterHydration: {} }
      : name === "@/lib/private-market-workbench" ? engine : require(name),
  () => { throw Error("no remote source allowed"); });
  await act(async () => root.render(React.createElement(view.default)));
  const button = title => [...document.querySelectorAll("button")].find(node => node.textContent === title);
  const click = title => act(async () => button(title).click());
  const result = () => document.querySelector("h2")?.textContent;
  const file = document.querySelector("input[type=file]");
  const open = (text, size = 600) => act(async () => {
    Object.defineProperty(file, "files", { value: [{ size, text }], configurable: true });
    file.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  assert.equal(document.querySelector("form"), null);
  await click("Compare");
  assert.match(document.querySelector("[role=alert]").textContent, /source label/i);
  assert.equal(button("Download JSON"), undefined);
  await click("Try example");
  assert.equal(result(), "2.5% premium");
  assert.match(document.body.textContent, /Example worksheet/);
  const price = [...document.querySelectorAll("input")].find(node => node.value === "51.25");
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(price, "50");
    price.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  assert.equal(result(), undefined);
  assert.equal(button("Download JSON"), undefined);
  await click("Compare");
  assert.equal(result(), "At parity");
  await click("Funding");
  assert.equal(result(), undefined);
  const funding = { worksheet: { ...engine.exampleWorksheet("funding"), origin: "manual" }, result: { summary: "fake" } };
  let finish;
  await open(() => new Promise(resolve => { finish = resolve; }));
  await click("Depth");
  await act(async () => finish(JSON.stringify(funding)));
  assert.equal(button("Depth").getAttribute("aria-pressed"), "true");
  assert.equal(result(), undefined);
  await click("Try example");
  assert.equal(result(), "80% vs 40%");
  assert.equal(document.querySelectorAll("textarea").length, 4);
  let read = false;
  await open(() => { read = true; }, engine.MAX_DOCUMENT_BYTES + 1);
  assert.equal(read, false);
  assert.equal(result(), undefined);
  await open(async () => JSON.stringify(funding));
  assert.equal(result(), "+3 bp");
  assert.equal(button("Funding").getAttribute("aria-pressed"), "true");
  assert.match(document.body.textContent, /not independently verified/i);
  let download;
  window.HTMLAnchorElement.prototype.click = function () { download = this.download; };
  await click("Download JSON");
  assert.equal(download, "tidelight-funding.json");
  await open(async () => JSON.stringify(funding));
  assert.match(document.querySelector("[role=alert]").textContent, /Clear your Funding/);
  await click("Clear Funding");
  await open(async () => JSON.stringify({ worksheet: { ...funding.worksheet, right: { ...funding.worksheet.right, currency: "USD" } } }));
  assert.match(document.querySelector("[role=alert]").textContent, /File not imported/);
  assert.equal(result(), undefined);
  await click("Premium");
  await click("Compare");
  assert.equal(result(), "At parity");
  assert.equal(window.location.search, "");
  assert.equal(window.localStorage.length, 0);
  assert.equal(window.sessionStorage.length, 0);
});

test("the original calculator and quote-availability evidence stay accessible alongside the new comparisons", async () => {
  const page = await readFile(new URL("../app/markets/compare/page.tsx", import.meta.url), "utf8");
  assert.match(page, /href="\/markets\/compare\/workbench"/);
  assert.match(page, /href="\/markets\/compare\/daily-reset"/);
  assert.match(page, /<TokenPremium \/>/);
  assert.match(page, /DIA ETF quote comparison/);
});
