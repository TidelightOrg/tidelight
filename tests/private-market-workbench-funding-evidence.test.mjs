import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { compareWorksheet, exampleWorksheet } from "../lib/private-market-workbench.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const { renderToStaticMarkup } = require("react-dom/server");
const { createElement } = require("react");
const source = readFileSync(new URL("../app/markets/compare/workbench/private-workbench.tsx", import.meta.url), "utf8");
const resultSource = source.slice(source.indexOf("function Result("), source.indexOf("function hasInput("));
const js = ts.transpileModule(resultSource + "\nmodule.exports = Result;", {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
}).outputText;
const moduleState = { exports: {} };
runInNewContext(js, { module: moduleState, exports: moduleState.exports, require, styles: {} });

test("funding evidence separates entered rates and payer conventions from normalized results", () => {
  const sheet = exampleWorksheet("funding");
  sheet.left.ratePct = "+0.010";
  sheet.left.positivePayer = "Long";
  sheet.right.ratePct = "+0.020";
  sheet.right.positivePayer = "Short";
  const now = Date.parse("2025-05-05T17:00:00Z");
  const result = compareWorksheet(sheet, now);
  assert.equal(result.status, "calculated");
  assert.deepEqual(result.readings.map(({ value }) => value), ["1", "-2"]);
  const html = renderToStaticMarkup(createElement(moduleState.exports, { result, sheet })).replaceAll("<!-- -->", "");
  assert.match(html, /Entered rate: \+0\.010% · Positive rate paid by longs · Every 4 hours/);
  assert.match(html, /Entered rate: \+0\.020% · Positive rate paid by shorts · Every 4 hours/);
  assert.match(html, /Settlement 2025-05-05 16:00:00 UTC/);
  assert.match(html, /This is not an annual rate or a forecast/);
  sheet.right.intervalHours = "";
  assert.equal(compareWorksheet(sheet, now).status, "incomplete");
  const premium = exampleWorksheet("premium");
  const premiumResult = compareWorksheet(premium, now);
  assert.equal(premiumResult.status, "calculated");
  assert.doesNotMatch(renderToStaticMarkup(createElement(moduleState.exports, { result: premiumResult, sheet: premium })), /Entered rate:/);
});
