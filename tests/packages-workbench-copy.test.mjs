import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { JSDOM } from "jsdom";
import React from "react";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = (filename) => readFileSync(new URL("../app/developers/packages/"+filename,import.meta.url),"utf8");

test("late Workbench copy feedback belongs to its original snippet", async () => {
  const dom = new JSDOM('<div id="root"></div>',{url:"https://fixture.invalid"});
  const prior = Object.fromEntries(["window","document","IS_REACT_ACT_ENVIRONMENT"].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  Object.defineProperties(globalThis,{
    window:{value:dom.window,configurable:true}, document:{value:dom.window.document,configurable:true},
    IS_REACT_ACT_ENVIRONMENT:{value:true,configurable:true},
  });
  const {createRoot}=require("react-dom/client");
  const root=createRoot(dom.window.document.querySelector("#root"));
  const calls=[];
  const clipboard={writeText(code){return new Promise((resolve,reject)=>calls.push({code,resolve,reject}));}};
  let blank=false;
  const modules={
    react:React,
    "react/jsx-runtime":require("react/jsx-runtime"),
    "next/link":props=>React.createElement("a",props),
    "@/app/ui/language-provider":{useLanguage:()=>({translate:value=>value})},
    "./syntax-code":{SyntaxCode:props=>React.createElement("span",null,props.code)},
    "./package-language-mark":{PackageLanguageMark:()=>null},
    "./registry-facts":{RegistryFacts:()=>null,useRegistryPackage:()=>({entry:{registry:"npm",status:"published",version:"0.1.3",install:blank?"":"npm install exact",url:"https://registry.invalid"},checking:false})},
    "./catalog.generated":{packageCatalog:[]},
  };
  function load(filename) {
    const cjsModule={exports:{}};
    const compiled=ts.transpileModule(source(filename),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
    runInNewContext(compiled,{module:cjsModule,exports:cjsModule.exports,window:dom.window,navigator:{clipboard},require(name){assert.ok(Object.hasOwn(modules,name),name);return modules[name];}});
    return cjsModule.exports;
  }
  try {
    const copy=()=>dom.window.document.querySelector(".tic-package-copy");
    const tab=text=>[...dom.window.document.querySelectorAll("button")].find(el=>el.textContent.trim()===text);
    const click=element=>React.act(async()=>{assert.ok(element);element.click();});
    modules["./copyable-code"]=load("copyable-code.tsx");
    const {PackageWorkbench}=load("package-workbench.tsx");
    await React.act(async()=>root.render(React.createElement(PackageWorkbench)));
    await click(copy());
    assert.equal(calls[0].code,"npm install exact");
    await click(tab("Example"));
    await React.act(async()=>calls[0].resolve());
    assert.equal(copy().textContent,"Copy code");
    assert.equal(copy().getAttribute("aria-label"),"Copy code");
    await click(copy());
    assert.match(calls[1].code,/TidelightClient/);
    await React.act(async()=>calls[1].resolve());
    assert.equal(copy().getAttribute("aria-label"),"Code copied");
    await click(copy());
    await click(tab("Receipt"));
    await React.act(async()=>calls[2].resolve());
    assert.equal(copy().getAttribute("aria-label"),"Copy code");
    await click(copy());
    assert.match(calls[3].code,/job_example/);
    await React.act(async()=>calls[3].reject(new Error("fixture denied")));
    assert.equal(copy().getAttribute("aria-label"),"Copy unavailable");
    blank=true;
    await click(tab("Install"));
    assert.equal(copy(),null);
    assert.equal(calls.length,4);
    await React.act(async()=>root.render(React.createElement(modules["./copyable-code"].CopyCodeButton,{code:"x",packageName:"@tidelight/sdk"})));
    const standard=dom.window.document.querySelector("button");
    assert.equal(standard.className,"tic-code-copy");
    assert.equal(standard.getAttribute("aria-label"),"Copy install command · @tidelight/sdk");
  } finally {
    await React.act(async()=>root.unmount());
    dom.window.close();
    for(const [key,descriptor] of Object.entries(prior)) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
