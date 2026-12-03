import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const typescript = require("typescript");
const translations = JSON.parse(await readFile(new URL("../app/i18n/zh-CN.json", import.meta.url), "utf8"));
const source = await readFile(new URL("../app/ui/research-source-list.tsx", import.meta.url), "utf8");
const compiled = typescript.transpileModule(source, {
  compilerOptions: { module: typescript.ModuleKind.CommonJS, jsx: typescript.JsxEmit.ReactJSX, target: typescript.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
let language = "en";
const styles = new Proxy({}, { get: (_, key) => key });
const load = name => {
  if (name === "react") return React;
  if (name === "@/app/ui/language-provider") return { useLanguage: () => ({ language, translate: text => language === "zh-CN" ? translations[text] ?? text : text }) };
  if (name === "./research-source-list.module.css") return { __esModule: true, default: styles };
  return require(name);
};
const renderedModule = { exports: {} };
new Function("require", "module", "exports", compiled)(load, renderedModule, renderedModule.exports);
const ResearchSourceList = renderedModule.exports.default;

function render(sources) {
  return renderToStaticMarkup(React.createElement(ResearchSourceList, { sources }));
}

test("source inspection exposes bounded provider excerpts with a verification limit", () => {
  language = "en";
  const html = render([{ title: "Quarterly results", url: "https://example.com/results", publisher: "Example News", publishedAt: null, snippet: "<script>run()</script> Revenue grew & outlook improved." }]);
  assert.match(html, /<details class="excerpt"><summary>Provider excerpt<\/summary>/);
  assert.match(html, /&lt;script&gt;run\(\)&lt;\/script&gt; Revenue grew &amp; outlook improved\./);
  assert.match(html, /Provider text is not independently checked against the publisher page or quote-matched\./);
  assert.doesNotMatch(html, /<script>/);

  const longExcerpt = render([{ title: "Quarterly results", url: "https://example.com/results", publisher: "Example News", publishedAt: null, snippet: "x".repeat(700) }]);
  assert.match(longExcerpt, new RegExp(`<p class="excerptText">x{600}…</p>`));
});

test("source inspection keeps records without an excerpt compact", () => {
  language = "en";
  const html = render([{ title: "Filing", url: "https://example.com/filing", publisher: "SEC", publishedAt: null }]);
  assert.match(html, /Filing/);
  assert.doesNotMatch(html, /class="excerpt"/);
});

test("provider excerpt disclosure is localized in Simplified Chinese", () => {
  language = "zh-CN";
  const html = render([{ title: "公告", url: "https://example.com/news", publisher: "Example", publishedAt: null, snippet: "业绩更新摘要" }]);
  assert.match(html, /提供方摘录/);
  assert.match(html, /提供方文本未经独立核对发布者页面或逐字引文匹配。/);
});

test("source review metadata keeps timing and relevance limits visible", () => {
  language = "en";
  const html = render([{ title: "Quarterly results", url: "https://example.com/results", publisher: "Example News", publishedAt: "2026-10-30T12:00:00.000Z", snippet: "Reported results.", review: { snapshotAt: "2026-10-31T20:00:00.000Z", temporalStatus: "dated_by_snapshot", scope: ["NVDA · NVIDIA"], publisherPage: "not_checked" } }]);
  assert.match(html, /Research snapshot/);
  assert.match(html, /Publication timing/);
  assert.match(html, /Dated before snapshot/);
  assert.match(html, /NVDA · NVIDIA · query scope; relevance not independently reviewed/);
  assert.match(html, /Publisher page/);
  assert.match(html, /Publisher page not checked/);
  assert.match(html, /Quote match/);
  assert.match(html, /Period fit/);

  language = "zh-CN";
  const localized = render([{ title: "季度业绩", url: "https://example.com/results", publisher: "发行方", publishedAt: null, review: { snapshotAt: "2026-10-31T20:00:00.000Z", temporalStatus: "date_only_before_snapshot", scope: ["NVDA · NVIDIA"], publisherPage: "not_checked" } }]);
  assert.match(localized, /研究快照/);
  assert.match(localized, /仅知发布日期早于快照/);
  assert.match(localized, /查询范围；相关性未经独立审核/);
  assert.match(localized, /未检查原始发布页面/);
  language = "en";
});
