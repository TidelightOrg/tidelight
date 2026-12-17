import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const { act, createElement: h, Suspense } = require("react");
const { renderToString } = require("react-dom/server");
const rootPath = fileURLToPath(new URL("..", import.meta.url));
const dictionary = require("../app/i18n/zh-CN.json");
const prefix = "app/markets/compare/";
const pending = "[data-localization-pending]";

function loadProject(islandPath, defer) {
  const modules = new Map();
  function load(path) {
    if (modules.has(path)) return modules.get(path);
    const source = readFileSync(path, "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
    } }).outputText;
    const exports = {};
    modules.set(path, exports);
    const loadDependency = name => {
      if (name.endsWith(".css")) return { default: {} };
      if (name === "next/link") return { default: ({ children, className, href }) => h("a", { className, href }, children) };
      if (name === "@/app/i18n/zh-CN.json") return { default: dictionary };
      if (!name.startsWith(".") && !name.startsWith("@/")) return require(name);
      const target = name.startsWith("@/") ? resolve(rootPath, name.slice(2)) : resolve(dirname(path), name);
      const file = ["", ".tsx", ".ts"].map(extension => target + extension).find(existsSync);
      assert.ok(file, name);
      const component = load(file);
      return file === islandPath ? { ...component, default: defer(component.default) } : component;
    };
    new Function("require", "exports", "fetch", compiled)(loadDependency, exports, () => {
      throw new Error("Compare must not fetch remotely");
    });
    return exports;
  }
  return relative => load(resolve(rootPath, relative));
}

async function check(t, { route, language, island, selector, english, chinese }) {
  let blocked = false;
  let release;
  const gate = new Promise(resolveGate => { release = resolveGate; });
  function Hold({ children }) {
    if (blocked) throw gate;
    return children;
  }
  const Boundary = ({ children }) => h(Suspense, { fallback: h("div") }, h(Hold, null, children));
  const load = loadProject(island ? resolve(rootPath, prefix, island) : null,
    Component => function DelayedIsland(props) { return h(Boundary, null, h(Component, props)); });
  const Page = load(prefix + route + "page.tsx").default;
  const { LanguageProvider } = load("app/ui/language-provider.tsx");
  const page = island ? h(Page) : h(Boundary, null, h(Page));
  const tree = h(LanguageProvider, { initialLanguage: language },
    h("p", { id: "shell-marker" }, "Market map"), h("main", null, page));
  const dom = new JSDOM('<div id="root">' + renderToString(tree) + "</div>", { url: "https://example.test/markets/compare/" + route });
  const keys = ["window", "document", "MutationObserver", "Element", "Text", "Document", "HTMLInputElement", "NodeFilter"];
  for (const key of keys) globalThis[key] = dom.window[key];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  document.cookie = "tidelight-language=" + language;
  const { hydrateRoot } = require("react-dom/client");
  let root;
  t.after(async () => {
    await act(async () => root?.unmount());
    dom.window.close();
    for (const key of [...keys, "IS_REACT_ACT_ENVIRONMENT"]) delete globalThis[key];
  });

  const header = document.querySelector("main h1");
  const inspected = document.querySelector(selector);
  const initial = inspected.textContent;
  const inspectedValue = inspected instanceof window.HTMLOptionElement ? inspected.value : null;
  const errors = [];
  const ticks = [];
  const timer = t.mock.method(window, "setTimeout", (callback, wait) => {
    assert.equal(wait, 250, "language provider localization tick");
    ticks.push(callback);
    return ticks.length;
  });
  blocked = true;
  await act(async () => { root = hydrateRoot(document.querySelector("#root"), tree, { onRecoverableError: error => errors.push(error) }); });
  assert.equal(ticks.length, 1);
  await act(async () => ticks.shift()());
  assert.equal(document.getElementById("shell-marker").textContent, language === "en" ? "Market map" : dictionary["Market map"]);
  const beforeRelease = inspected.textContent;
  const article = document.querySelector("main > article");
  if (island) {
    assert.ok(article && !article.matches(pending), "the surrounding route already hydrated");
    if (island === "token-premium.tsx") {
      assert.equal(header.textContent, language === "en" ? "Market comparisons" : "市场对比");
    }
  }
  blocked = false;
  await act(async () => release());
  assert.deepEqual(errors.map(error => error.message.split("\n")[0]), [], "must not replace SSR DOM during hydration");
  assert.equal(beforeRelease, initial, "shell localization must not change a dehydrated route or calculator");
  assert.equal(document.querySelectorAll("main").length, 1);
  assert.equal(document.querySelector("main h1"), header);
  assert.equal(document.querySelector("main > article").getAttribute("aria-labelledby"), header.id);
  assert.equal(document.querySelector(selector), inspected);
  assert.equal(document.querySelector(pending), null, "localization must not remain blocked after hydration");
  assert.equal(inspected.textContent, language === "en" ? english : chinese);
  if (inspectedValue !== null) assert.equal(inspected.value, inspectedValue, "currency labels must not change values");

  const switched = language === "en" ? "zh-CN" : "en";
  await act(async () => {
    document.cookie = "tidelight-language=" + switched;
    window.dispatchEvent(new window.Event("tidelight:language-change"));
  });
  assert.equal(ticks.length, 1);
  await act(async () => ticks.shift()());
  timer.mock.restore();
  assert.equal(document.querySelector(selector), inspected);
  assert.equal(inspected.textContent, switched === "en" ? english : chinese, "language changes still work after releasing the guard");
  if (inspectedValue !== null) assert.equal(inspected.value, inspectedValue);
}

const routes = [
  { route: "", selector: "#comparison-title", english: "Market comparisons", chinese: "市场对比" },
  { route: "workbench/", selector: "#market-workbench-title", english: "Market workbench", chinese: "市场对比工作台" },
  { route: "options-at-expiry/", selector: "#options-expiry-title", english: "Options at expiry", chinese: "期权到期损益" },
  { route: "concentration/", selector: 'main option[value="USD"]', english: "USD", chinese: "美元" },
  { route: "daily-reset/", selector: "#daily-reset-title", english: "How daily ETF resets work", chinese: "ETF 为何每日重置？" },
];
const islands = [
  { route: "", island: "token-premium.tsx", selector: 'main option[value="USD"]', english: "USD", chinese: "美元" },
  { route: "workbench/", island: "workbench/private-workbench.tsx", selector: "main [role=group] button:nth-child(3)", english: "Depth", chinese: "深度" },
  { route: "options-at-expiry/", island: "options-at-expiry/expiry-scenario.tsx", selector: "main button:last-child:not([aria-pressed])", english: "Clear", chinese: "清除" },
  { route: "concentration/", island: "concentration/concentration-tool.tsx", selector: 'main option[value="USD"]', english: "USD", chinese: "美元" },
  { route: "daily-reset/", island: "daily-reset/reset-lab.tsx", selector: "#daily-reset-title", english: "How daily ETF resets work", chinese: "ETF 为何每日重置？" },
];

for (const probe of [...routes, ...islands]) {
  for (const language of ["zh-CN", "en"]) {
    const label = probe.island ?? (probe.route || "Compare hub");
    test(label + " hydrates intact and settles in " + language, async t => check(t, { ...probe, language }));
  }
}
