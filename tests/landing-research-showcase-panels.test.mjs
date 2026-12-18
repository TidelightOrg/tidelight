import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { JSDOM } from "jsdom";
import ts from "typescript";
import React from "react";

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../app/ui/landing-research-showcase.tsx", import.meta.url), "utf8");
test("landing showcase panels expose their associated content and preserve arrow navigation", async () => {
  const dom = new JSDOM("<div id='root'></div>");
  const previous = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  let root;
  try {
    Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
    const { createRoot } = require("react-dom/client");
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const componentModule = { exports: {} };
    runInNewContext(output, { module: componentModule, exports: componentModule.exports, document, require(name) {
      if (name === "react" || name === "react/jsx-runtime") return require(name);
      if (name === "next/link") return function FixtureLink({ children, ...props }) { return React.createElement("a", props, children); };
      if (name.endsWith(".module.css")) return new Proxy({}, { get: (_, key) => key === "__esModule" ? false : key });
      throw new Error("Unexpected fixture import: " + name);
    } });
    root = createRoot(document.querySelector("#root"));
    await React.act(async () => root.render(React.createElement(componentModule.exports.default)));
    const tabLists = document.querySelectorAll('[role="tablist"]');
    async function checkArrow(tabList) {
      const [first, second] = tabList.querySelectorAll('[role="tab"]');
      first.focus();
      await React.act(async () => first.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })));
      assert.equal(document.activeElement, second);
      assert.equal(first.tabIndex, -1);
      assert.equal(second.tabIndex, 0);
      assert.equal(second.getAttribute("aria-selected"), "true");
      const panel = document.getElementById(second.getAttribute("aria-controls"));
      assert.equal(panel.getAttribute("aria-labelledby"), second.id);
      return panel;
    }
    const research = await checkArrow(tabLists[0]);
    const integration = await checkArrow(tabLists[1]);
    assert.deepEqual([research.tabIndex, integration.querySelectorAll("code").length, Boolean(integration.querySelector("pre")), Boolean(integration.querySelector("a"))], [0, 2, true, true]);
  } finally {
    if (root) await React.act(async () => root.unmount());
    dom.window.close();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});
