import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
const req = createRequire(import.meta.url);
const { JSDOM } = req("jsdom");
const React = req("react");
const ts = req("typescript");

test("Replay Lab shows the exact UTC effective time without changing minute-only context", async () => {
  const dom = new JSDOM('<!doctype html><div id="test"></div>');
  const saved = new Map(["window", "document", "IS_REACT_ACT_ENVIRONMENT"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let root;
  try {
    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const { createRoot } = req("react-dom/client");
    function compile(path, mocks = {}) {
      const js = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
      }).outputText;
      const cjs = { exports: {} };
      new Function("module", "exports", "require", js)(cjs, cjs.exports, key => Object.hasOwn(mocks, key) ? mocks[key] : req(key));
      return cjs.exports;
    }
    const history = compile("../lib/corporate-action-history.ts");
    const replay = compile("../lib/corporate-action-replay.ts", { "./corporate-action-history.ts": history });
    const example = structuredClone(replay.EXAMPLE_CORPORATE_ACTION_REPLAY);
    const shift = 30_123;
    for (const candle of example.candles) candle.timestamp += shift;
    example.events[0].effectiveAtMs += shift;
    const styles = { chartDates: "chart-dates" };
    const Workbench = compile("../app/markets/corporate-actions/replay/replay-workbench.tsx", {
      "@/lib/corporate-action-replay": { ...replay, EXAMPLE_CORPORATE_ACTION_REPLAY: example },
      "./replay.module.css": styles,
    }).default;
    const result = replay.runCorporateActionReplay(example);
    assert.equal(result.events[0].outcome, "applied");
    const host = dom.window.document.getElementById("test");
    root = createRoot(host);
    await React.act(async () => root.render(React.createElement(Workbench)));
    const exampleButton = [...host.querySelectorAll("button")].find(button => button.textContent === "Try an example");
    await React.act(async () => exampleButton.click());
    const times = [...host.querySelectorAll('section[aria-labelledby="replay-evidence-heading"] time')];
    assert.equal(times.length, 2);
    assert.equal(times[1].getAttribute("datetime"), "2025-01-06T15:30:30.123Z");
    assert.match(times[1].textContent, /15:30:30\.123 UTC$/);
    assert.match(times[0].textContent, /18:00 UTC$/);
    assert.doesNotMatch(times[0].textContent, /18:00:00/);
    const chartDates = [...host.querySelectorAll(".chart-dates span")].map(node => node.textContent);
    assert.equal(chartDates.length, 2);
    for (const label of chartDates) assert.match(label, /\d{2}:\d{2} UTC$/);
  } finally {
    try { if (root) await React.act(async () => root.unmount()); }
    finally {
      try { dom.window.close(); }
      finally {
        for (const [key, descriptor] of saved) {
          if (descriptor) Object.defineProperty(globalThis, key, descriptor);
          else delete globalThis[key];
        }
      }
    }
  }
});
