import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import React, { act } from "react";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const { window } = new JSDOM('<main id="app"></main>', { url: "https://fixture.test/research", pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
let requests = 0;
globalThis.fetch = () => { requests++; assert.fail("Unexpected request"); };
const { createRoot } = require("react-dom/client");
const root = createRoot(document.querySelector("#app"));
let push;
let mode = "pro";
const mocks = {
  "next/navigation": { useRouter: () => ({ push }), usePathname: () => window.location.pathname },
  "next/link": ({ href, children, onNavigate, className }) => React.createElement("a", { className, href, onClick: onNavigate }, children),
  "next/image": () => null,
  "@/app/ui/theme-provider": { useExperience: () => ({ mode }) },
  "@/app/ui/language-provider": { useLanguage: () => ({ translate: text => text, language: "en" }) },
  "@/lib/supabase/auth-user": { getServerUser: async () => null },
  "@/app/actions": {}, "@/lib/supabase/admin": {}, "@/app/ui/research-source-excerpts": {}, "@/lib/decision-capsule-client": { getSavedDecisionCapsules: async () => [] },
  "@/app/ui/tidelight-animated-mark": () => null, "@/app/ui/research-replay-share": () => null,
  "@/app/ui/research-source-list": () => null, "@/app/ui/decision-capsule-history": () => null,
};
function load(name) {
  if (name in mocks) return mocks[name];
  if (name.endsWith(".css")) return {};
  if (name === "@/app/ui/use-modal-keyboard" || name.startsWith("@/lib/")) return require("../" + name.slice(2) + ".ts");
  if (!name.startsWith("@/app/")) return require(name);
  const source = readFileSync(new URL("../" + name.slice(2) + ".tsx", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)(load, exports);
  mocks[name] = exports;
  return exports;
}

const { BriefReturnProvider } = load("@/app/ui/brief-return-provider");
const research = load("@/app/research/page").default;
const flow = load("@/app/flow/page").default;
const find = selector => document.querySelector(selector);
const waitFrame = () => act(async () => new Promise(resolve => window.requestAnimationFrame(() => resolve())));
function render(path, page) {
  window.history.pushState(null, "", path);
  root.render(React.createElement(React.StrictMode, null, React.createElement(BriefReturnProvider, { ownerId: null }, page)));
}
async function visit(path, component, params = {}) {
  const page = await component({ searchParams: Promise.resolve(params) });
  await act(async () => render(path, page));
  await waitFrame();
}
async function type(selector, value) {
  const field = find(selector);
  await act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, value);
    field.dispatchEvent(new window.Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
}
const click = selector => act(async () => find(selector).click());
const destination = await flow({ searchParams: Promise.resolve({}) });
function navigate(href) {
  assert.equal(href, "/flow");
  render(href, destination);
}
push = navigate;
await visit("/flow", flow);
assert.equal(find("#flow-question").value, "");
await visit("/research?symbol=RAAPLUSDT", research, { symbol: "RAAPLUSDT" });
const question = "What changed? " + "新".repeat(430);
await type("#research-question", question);
assert.equal(find(".full-research-cta").getAttribute("href"), "/flow");
await click(".full-research-cta");
await waitFrame();
assert.equal(window.location.href, "https://fixture.test/flow");
assert.equal(find("#flow-question").value, question + " for AAPL (Apple)");
assert.equal(window.sessionStorage.length + window.localStorage.length, 0);
await type("#flow-question", "");
await visit("/research", research);
await visit("/flow", flow);
assert.equal(find("#flow-question").value, "");

push = () => {};
await visit("/research", research);
await type("#research-question", "Canceled question");
await click(".full-research-cta");
await visit("/flow", flow);
assert.equal(find("#flow-question").value, "");
push = navigate;
await visit("/research", research);
await type("#research-question", "Deleted question");
await click(".research-clear");
await click(".full-research-cta");
await waitFrame();
assert.equal(find("#flow-question").value, "");
mode = "mini";
await visit("/research", research);
await type("select", "TSLA");
mode = "pro";
await visit("/research", research);
await type("#research-question", "交付量有变化吗？");
await click(".full-research-cta");
await waitFrame();
assert.equal(find("#flow-question").value, "交付量有变化吗？ for TSLA (Tesla)");

await visit("/research", research);
await type("#research-question", "Compare the two companies");
await click(".full-research-cta");
await waitFrame();
assert.equal(find("#flow-question").value, "Compare the two companies");
assert.equal(requests, 0);
await act(() => root.unmount());
window.close();
console.log("Research → Flow route fixture passed");
