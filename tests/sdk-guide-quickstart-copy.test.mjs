import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const read = name => readFileSync(`app/developers/packages/${name}.tsx`, "utf8");
const candidate = read("package-detail");
const require = createRequire(process.cwd() + "/package.json");

const A=require("node:assert/strict");
const req=require, TS=req("typescript"), R=req("react"), {JSDOM}=req("jsdom");
const dom=new JSDOM('<div id="root"></div>'); Object.assign(global,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true});
const {createRoot}=req("react-dom/client"), stub=new Proxy({packageSections:[],useLanguage:()=>({translate:s=>s})},{get:(o,k)=>o[k]??function Stub(){return null}});
function load(s){const m={exports:{}};const js=TS.transpileModule(s,{compilerOptions:{jsx:4,module:1,target:9}}).outputText;new Function("require","module","exports",js)(n=>n.startsWith("react")?req(n):stub,m,m.exports);return m.exports}
async function run(s,reject,returnFirst){
  const root=createRoot(document.getElementById("root"));
  try {
    let finish, text;
    Object.defineProperty(global.navigator,"clipboard",{configurable:true,value:{writeText:value=>{text=value;return new Promise((resolve,rejecter)=>finish=reject?rejecter:resolve)}}});
    await R.act(()=>root.render(R.createElement(load(s).PackageDetail)));
    const all=()=>[...document.querySelectorAll(".tic-package-snippet-head button")], copy=()=>all().find(b=>b.getAttribute("aria-live")==="polite");
    A.equal(all()[0].textContent,"TypeScript example");
    A.equal(copy().className, "tic-package-copy");
    await R.act(()=>copy().click()); A.match(text,/import.*@tidelight\/sdk/);
    await R.act(()=>all()[1].click());
    if(returnFirst) await R.act(()=>all()[0].click());
    await R.act(async()=>finish());
    A.equal(copy().textContent,"Copy");
    {
      await R.act(()=>copy().click());
      A.match(text,returnFirst?/import.*@tidelight\/sdk/:/startCompanyResearch/);
      await R.act(async()=>finish());
      A.equal(copy().textContent,reject?"Copy unavailable":"Copied");
    }
  } finally {await R.act(()=>root.unmount());}
}
test("SDK quickstart ignores clipboard results from an earlier tab instance", async () => {
  try {
    for (const reject of [false, true]) {
      for (const returnFirst of [false, true]) await run(candidate, reject, returnFirst);
    }
  } finally {
    dom.window.close();
  }
});
