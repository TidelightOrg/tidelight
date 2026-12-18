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
test("Token Pulse maps the displayed result and discards prior exposure across failures and unmount", async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const keys = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"];
  const saved = keys.map((k) => Object.getOwnPropertyDescriptor(globalThis, k));
  const calls = [];
  const componentModule = { exports: {} };
  let root;
  const mockFetch = (url, opts) => new Promise((resolve) => calls.push({ url, token: JSON.parse(opts.body).token, resolve }));
  const payload = (token) => ({ token, collectedAt:"2026-12-18T00:00:00Z", coverage:{official:0,news:0,community:0}, sources:[],analysis:{overview:token,unavailable:true,sourceOnly:true,limitations:"offline"} });
  const item = (symbol) => ({ symbol,name:symbol,instrument:"fixture",issuer:symbol,underlying:symbol,sector:"test",catalysts:[],risks:[] });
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
    const text=()=>container.textContent;
    const exposure=()=>Array.from(container.querySelectorAll("button")).find(b=>b.textContent.startsWith("Map exposure"));
    const edit=async(value)=>act(async()=>{
      const input=document.querySelector("input");
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(input,value);
      input.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
    });
    const submit=async()=>act(async()=>document.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));
    const reply=async(index,data,ok=true)=>act(async()=>calls[index].resolve({ok,json:async()=>data}));
    await act(async()=>root.render(React.createElement(componentModule.exports.default)));
    await edit("rNVDA"); await submit(); await reply(0,payload("rNVDA"));
    await edit("rAMD"); await act(async()=>exposure().click());
    assert.deepEqual(calls.map(({url,token})=>[url,token]),[["/api/research/token-pulse","rNVDA"],["/api/research/exposure","rNVDA"]]);
    await submit(); await reply(2,{error:"new research failed"},false);
    await reply(1,{error:"old exposure failed"},false);
    assert.match(text(),/new research failed/);
    assert.doesNotMatch(text(),/old exposure failed/);
    await edit("rTSLA"); await submit(); await reply(3,payload("rTSLA"));
    await act(async()=>exposure().click());
    await edit("rMETA"); await submit(); await reply(5,payload("rMETA"));
    await act(async()=>exposure().click());
    await reply(4,{matches:[item("STALE-MATCH")]});
    assert.doesNotMatch(text(),/STALE-MATCH/);
    assert.match(text(),/Mapping/);
    await reply(6,{matches:[item("CURRENT-MATCH")]});
    assert.match(text(),/CURRENT-MATCH/);
    await act(async()=>exposure().click());
    await act(async()=>root.unmount()); root=null;
    await reply(7,{matches:[item("AFTER-UNMOUNT")]});
    assert.equal(text(),"");
  } finally {
    if (root) await act(async()=>root.unmount());
    dom.window.close();
    keys.forEach((key,i)=>saved[i] ? Object.defineProperty(globalThis,key,saved[i]) : delete globalThis[key]);
  }
});
