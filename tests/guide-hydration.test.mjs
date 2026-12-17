import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const { act, createElement } = require("react");
const { renderToString } = require("react-dom/server");

async function load(file, dependencies) {
  const source = await readFile(new URL("../app/" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } });
  const exports = {};
  const resolve = name => name.endsWith(".css") ? { default: {} } : dependencies[name] ?? require(name);
  new Function("require", "exports", outputText)(resolve, exports);
  return exports;
}

test("a delayed Guide stays intact during shell translation and localizes after hydration", async t => {
  const dictionary = require("../app/i18n/zh-CN.json");
  const language = await load("ui/language-provider.tsx", { "@/app/i18n/zh-CN.json": { default: dictionary } });
  const paths = await load("guide/guide-paths.tsx", {
    "@/app/ui/language-provider": language,
    "@/app/ui/theme-provider": { useExperience: () => ({ mode: "mini" }) },
  });
  const guide = await load("guide/page.tsx", {
    "./guide-paths": paths,
    "next/link": { default: ({ children }) => createElement("a", null, children) },
  });
  const page = createElement(guide.default);
  const dom = new JSDOM(`<div id="shell"></div><main>${renderToString(page)}</main>`, { url: "https://example.test/guide" });
  const keys = ["window", "document", "MutationObserver", "Element", "Text", "Document", "HTMLInputElement", "NodeFilter"];
  for (const key of keys) globalThis[key] = dom.window[key];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  document.cookie = "tidelight-language=zh-CN";
  const { createRoot, hydrateRoot } = require("react-dom/client");
  const shell = createRoot(document.querySelector("#shell"));
  let route;
  t.after(async () => {
    await act(async () => { route?.unmount(); shell.unmount(); });
    dom.window.close();
    for (const key of [...keys, "IS_REACT_ACT_ENVIRONMENT"]) delete globalThis[key];
  });

  const main = document.querySelector("main");
  const heading = main.querySelector("h1");
  const original = heading.textContent;
  const label = "Understand what happened.";
  const timer = t.mock.method(window, "setTimeout", callback => { queueMicrotask(callback); return 0; });
  await act(async () => shell.render(createElement(language.LanguageProvider,
    { initialLanguage: "zh-CN" }, createElement("span", null, label))));
  timer.mock.restore();
  assert.equal(document.querySelector("#shell span").textContent, dictionary[label]);
  assert.equal(heading.textContent, original);

  const errors = [];
  await act(async () => { route = hydrateRoot(main, page, { onRecoverableError: error => errors.push(error) }); });
  assert.deepEqual(errors, []);
  assert.equal(main.querySelector("h1"), heading);
  assert.equal(heading.firstChild.nodeValue, dictionary[label]);
  assert.equal(main.querySelector("[data-localization-pending]"), null);
});

test("the Guide redocks clipped help buttons without discarding a saved desktop position", async t => {
  const actions = await load("ui/product-quick-actions.tsx", {
    "next/navigation": { usePathname: () => "/guide" },
    "@/app/ui/use-modal-keyboard": { useModalKeyboard: () => {} },
    "@/lib/dense-workspace-paths.mjs": { isDenseWorkspacePath: () => false },
  });
  const dom = new JSDOM("<main></main>", { url: "https://example.test/guide" });
  const key = "tidelight-quick-actions-position-v1";
  const saved = JSON.stringify({ left: 745, top: 590 });
  let measure;
  let observed;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver = class {
    constructor(callback) { measure = callback; }
    observe(node) { observed = node; }
    disconnect() { observed = null; }
  };
  window.localStorage.setItem(key, saved);
  window.matchMedia = () => ({ matches: false });
  const { createRoot } = require("react-dom/client");
  const root = createRoot(document.querySelector("main"));
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const k of ["window", "document", "ResizeObserver", "IS_REACT_ACT_ENVIRONMENT"]) delete globalThis[k];
  });
  await act(async () => root.render(createElement(actions.default)));
  const nav = document.querySelector("nav");
  assert.ok(observed === nav, "measure the actual toolbar");
  Object.defineProperties(nav, { offsetWidth: { value: 50 }, offsetHeight: { value: 94 } });
  Object.defineProperties(document.documentElement, {
    clientWidth: { get: () => window.innerWidth }, clientHeight: { get: () => window.innerHeight },
  });
  window.innerWidth = 801;
  window.innerHeight = 690;
  await act(async () => measure());
  assert.equal(nav.style.top, "590px");
  const resize = async (w, h) => {
    window.innerWidth = w;
    window.innerHeight = h;
    await act(async () => { window.dispatchEvent(new window.Event("resize")); });
  };
  await resize(801, 680);
  assert.equal(nav.style.top, "");
  await resize(801, 690);
  assert.equal(nav.style.left, "745px");
  await resize(790, 690);
  assert.equal(nav.style.left, "");
  assert.equal(window.localStorage.getItem(key), saved);
});
