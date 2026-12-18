import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const React = require("react");
const { JSDOM } = require("jsdom");
const ts = require("typescript");
const source = readFileSync(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

test("Research Mini and Pro put focus back in the question after clearing it", async (context) => {
  for (const mode of ["mini", "pro"]) {
    await context.test(mode, () => {
      const dom = new JSDOM('<div id="root"></div>', { url: "https://example.invalid/flow" });
      const newGlobals = {
        window: dom.window,
        document: dom.window.document,
        HTMLElement: dom.window.HTMLElement,
        IS_REACT_ACT_ENVIRONMENT: true,
      };
      const descriptors = Object.keys(newGlobals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
      let clearCount = 0;
      let root;
      try {
        for (const [name, value] of Object.entries(newGlobals)) {
          Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
        }
        const { createRoot } = require("react-dom/client");
        const noRender = { __esModule: true, default: () => null };
        const modules = {
          react: React,
          "react/jsx-runtime": require("react/jsx-runtime"),
          "next/navigation": { usePathname: () => "/flow", useRouter: () => ({}) },
          "next/link": noRender,
          "./research-beacon": noRender,
          "./research-desk.css": {},
          "@/app/actions": {},
          "@/app/ui/brief-return-provider": { useBriefReturn: () => ({ flow: { clear: () => clearCount++ } }) },
          "@/app/ui/theme-provider": { useExperience: () => ({ mode }) },
          "@/app/ui/language-provider": { useLanguage: () => ({ translate: (value) => value, language: "en" }) },
          "@/app/ui/use-modal-keyboard": { useModalKeyboard: () => {} },
          "@/app/ui/tidelight-animated-mark": noRender,
          "@/app/ui/research-replay-share": noRender,
          "@/lib/source-starters": { getResearchSourceStarters: () => [] },
          "@/lib/research-entry": { initialResearchCompany: () => "NVDA", researchCompanies: { NVDA: "NVIDIA" } },
          "@/lib/research-source-focus": {},
          "@/lib/public-source-policy": {},
          "@/lib/research-simple-copy": {},
          "@/lib/research-draft": {},
        };
        const cjsModule = { exports: {} };
        runInNewContext(compiled, {
          module: cjsModule, exports: cjsModule.exports,
          ...newGlobals, URLSearchParams,
          require(name) { assert.ok(Object.hasOwn(modules, name), name); return modules[name]; },
        });
        root = createRoot(dom.window.document.getElementById("root"));
        React.act(() => root.render(React.createElement(cjsModule.exports.default, {
          qwenAvailable: false, initialQuestion: "What changed for NVIDIA?",
        })));
        const area = dom.window.document.querySelector("#research-question");
        const clear = dom.window.document.querySelector(".research-clear");
        assert.equal(area.value, "What changed for NVIDIA?");
        clear.focus();
        assert.equal(dom.window.document.activeElement, clear);
        React.act(() => clear.click());
        assert.equal(area.value, "");
        assert.equal(clearCount, 1);
        assert.equal(dom.window.document.querySelector(".research-clear"), null);
        assert.ok(dom.window.document.activeElement === area, `Expected textarea focus; got ${dom.window.document.activeElement?.tagName}`);
      } finally {
        try {
          if (root) React.act(() => root.unmount());
        } finally {
          for (const [name, descriptor] of descriptors) {
            if (descriptor) Object.defineProperty(globalThis, name, descriptor);
            else Reflect.deleteProperty(globalThis, name);
          }
          dom.window.close();
        }
      }
    });
  }
});
