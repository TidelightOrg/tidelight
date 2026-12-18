import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
const require = createRequire(import.meta.url);
const React = require("react");
const { JSDOM } = require("jsdom");
const ts = require("typescript");
const { act } = React;
const source = readFileSync(new URL("../app/ui/token-pulse.tsx", import.meta.url), "utf8");
test("Token Pulse announces progress and source-only completion in the same mounted status region", async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const keys = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"];
  const saved = keys.map((k) => Object.getOwnPropertyDescriptor(globalThis, k));
  const calls = [];
  const componentModule = { exports: {} };
  let root;
  const mockFetch = (url, opts) => new Promise((resolve) => calls.push({ url, token: JSON.parse(opts.body).token, resolve }));
  const payload = (token) => ({ token, collectedAt:"2026-12-18T00:00:00Z", coverage:{official:0,news:0,community:0}, sources:[],analysis:{overview:token,unavailable:true,sourceOnly:true,limitations:"offline"} });
  try {
    [dom.window, dom.window.document, true].forEach((v,i) => Object.defineProperty(globalThis, keys[i], { value:v, writable:true, configurable:true }));
    const { createRoot } = require("react-dom/client");
    const compiled = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
    const stubs = {"./language-provider":{useLanguage:()=>({language:"en"})},"next/link":({children})=>children,"@/app/ui/research-replay-share":()=>null,"./token-pulse.css":{}};
    runInNewContext(compiled,{module:componentModule,exports:componentModule.exports,fetch:mockFetch,require:(name)=>{
      if (Object.hasOwn(stubs,name)) return stubs[name];
      if (name === "react" || name === "react/jsx-runtime") return require(name);
      throw new Error("Unexpected import "+name);
    }});
    const container= document.querySelector("#root");
    root = createRoot(container);
    const edit=async(value)=>act(async()=>{
      const input=document.querySelector("input");
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(input,value);
      input.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
    });
    const submit=async()=>act(async()=>document.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));
    const reply=async(index,data,ok=true)=>act(async()=>calls[index].resolve({ok,json:async()=>data}));
    await act(async()=>root.render(React.createElement(componentModule.exports.default)));
    const status = container.querySelector('p[role="status"]');
    assert.ok(status);
    assert.equal(status.textContent, "");
    await edit("rNVDA");
    await submit();
    assert.equal(container.querySelector('p[role="status"]'), status);
    assert.equal(status.textContent, "Gathering sources.");
    await reply(0,payload("rNVDA"));
    assert.equal(container.querySelector('p[role="status"]'), status);
    assert.equal(status.textContent, "Sources ready. Source-only result.");
    assert.equal(container.querySelector(".tp-result").hasAttribute("aria-live"), false);
    await submit();
    await reply(1,{ ...payload("rNVDA"), sources: [{ title:"Example", channel:"Official", url:"https://example.com/item",publisher:"Example",publishedAt:null }], error:"Source fallback" }, false);
    assert.equal(status.textContent, "");
    assert.equal(container.querySelector('[role="alert"]').textContent, "Source fallback");
    assert.ok(container.querySelector(".tp-result"));
  } finally {
    if (root) await act(async()=>root.unmount());
    keys.forEach((k,i)=>saved[i] ? Object.defineProperty(globalThis,k,saved[i]) : Reflect.deleteProperty(globalThis,k));
    dom.window.close();
  }
});
