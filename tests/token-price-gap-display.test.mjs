import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";
import { tokenPriceGapReadout } from "../lib/token-price-gap.ts";
import { compareWorksheet, exampleWorksheet } from "../lib/private-market-workbench.ts";

const inputs = { sharePrice: "100", sharesPerToken: "1", tokenCurrency: "USD", shareCurrency: "USD" };
const read = (tokenPrice, overrides = {}) => tokenPriceGapReadout({ ...inputs, tokenPrice, ...overrides });

test("calculator and private worksheet agree at exact, half-step and near-boundary percentages", () => {
  const sheet = exampleWorksheet("premium");
  sheet.parameters.ratio = "1";
  for (const [price, percentage, summary] of [
    ["100", "0.00", "At parity"], ["100.01", "0.01", "0.01% premium"], ["99.99", "0.01", "0.01% discount"],
    ["100.009999999999", "<0.01", "<0.01% premium"], ["99.990000000001", "<0.01", "<0.01% discount"],
    ["100.015", "0.02", "0.02% premium"], ["99.985", "0.02", "0.02% discount"],
    ["0.01", "99.99", "99.99% discount"], ["0.009999999999", ">99.99", ">99.99% discount"],
    ["110", "10.00", "10% premium"], ["110.10", "10.10", "10.1% premium"],
    ["200", "100.00", "100% premium"],
  ]) {
    assert.equal(read(price).percentage, percentage, price);
    sheet.left.price = price;
    assert.equal(compareWorksheet(sheet, Date.UTC(2026, 11, 17)).summary, summary, price);
  }
  for (const price of ["100.0000000000001", "100.", " 100"]) {
    sheet.left.price = price;
    assert.equal(compareWorksheet(sheet, Date.UTC(2026, 11, 17)).status, "incomplete");
  }
});

test("visible amounts keep every decimal in the adjusted reference, even when doubles coincide", () => {
  const tick = "0." + "0".repeat(17) + "1";
  const premium = read("100.000000000000000001");
  assert.equal(premium.direction, "premium");
  assert.equal(premium.tokenPrice, "100.000000000000000001");
  assert.equal(premium.referencePerToken, "100");
  assert.equal(premium.absoluteDifference, tick);
  assert.equal(premium.percentage, "<0.01");
  const discount = read("1", { sharePrice: "1.000000000000000001", sharesPerToken: "1.000000000000000001" });
  assert.equal(discount.direction, "discount");
  assert.equal(discount.referencePerToken, "1.000000000000000002000000000000000001");
  assert.equal(discount.absoluteDifference, "0.000000000000000002000000000000000001");
  const large = read("1", { sharePrice: tick, sharesPerToken: tick });
  assert.equal(large.percentage, "9".repeat(36) + "00.00");
  assert.equal(large.referencePerToken, "0." + "0".repeat(35) + "1");
  assert.deepEqual(read("0"), { status: "unavailable", reason: "invalid_amount" });
  assert.deepEqual(read("100", { tokenCurrency: "USDT" }), { status: "unavailable", reason: "currency_mismatch" });
});

test("the displayed result and its worked steps update and clear together", async t => {
  const require = createRequire(import.meta.url);
  const ts = require("typescript");
  const React = require("react");
  const { act } = React;
  const dom = new JSDOM("<div id='app'></div>", { url: "https://example.test/markets/compare" });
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
  const source = await readFile(new URL("../app/markets/compare/token-premium.tsx", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  let language = "en";
  const load = name => {
    if (name.endsWith(".css")) return { default: {} };
    if (name === "@/app/ui/language-provider") return { useLanguage: () => ({ language }) };
    if (name === "@/lib/token-price-gap") return require("../lib/token-price-gap.ts");
    return require(name);
  };
  new Function("require", "exports", "fetch", compiled)(load, exports, () => { throw Error("No feed"); });
  const render = () => act(async () => root.render(React.createElement(exports.default)));
  const edit = (id, value) => act(async () => {
    const field = document.getElementById(id);
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(field, value);
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  const result = () => document.querySelector("[role=status] strong").textContent;
  const working = () => [...document.querySelectorAll("details dd")].map(cell => cell.textContent);
  await render();
  assert.deepEqual(working(), []);
  await edit("sharePrice", "200");
  await edit("sharesPerToken", ".5");
  await edit("tokenPrice", "99.99");
  assert.equal(result(), "Discount 0.01%");
  assert.deepEqual(working(), ["200 × 0.5 = 100 USD", "99.99 − 100 = −0.01 USD"]);
  await edit("tokenPrice", "100.000000000000000001");
  assert.equal(result(), "Premium <0.01%");
  assert.equal(working()[1], "100.000000000000000001 − 100 = 0.000000000000000001 USD");
  await edit("tokenPrice", "1111");
  assert.equal(result(), "Premium 1,011.00%");
  language = "zh-CN";
  await render();
  assert.equal(result(), "溢价 1,011.00%");
  assert.match(document.querySelector("details").textContent, /每枚代币的价差/);
  const currency = document.querySelector("select");
  await act(async () => {
    currency.value = "USDC";
    currency.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  assert.deepEqual(working(), []);
  assert.equal(result(), "—");
  await act(async () => document.querySelector("button").click());
  assert.deepEqual(working(), []);
  assert.equal(document.querySelector("[role=alert]"), null);
  assert.equal(window.localStorage.length, 0);
  assert.equal(window.sessionStorage.length, 0);
});
