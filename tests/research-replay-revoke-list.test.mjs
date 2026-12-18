import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
const {JSDOM}=require('jsdom'), ts=require('typescript'), assert=require('node:assert/strict');
const dom=new JSDOM('<div id="mount"></div>',{url:'https://example.invalid'});
const originalGlobals = new Map(["window", "document", "IS_REACT_ACT_ENVIRONMENT"].map(key => [key, Object.getOwnPropertyDescriptor(global, key)]));
test.after(() => {
  dom.window.close();
  for (const [key, prior] of originalGlobals) {
    if (prior) Object.defineProperty(global, key, prior);
    else Reflect.deleteProperty(global, key);
  }
});
global.window=dom.window; global.document=dom.window.document; global.IS_REACT_ACT_ENVIRONMENT=true;
const React=require('react'), ReactDOM=require('react-dom'), {createRoot}=require('react-dom/client'), {act}=React;
const source = readFileSync(new URL("../app/ui/research-replay-share.tsx", import.meta.url), "utf8");
function response(data,ok=true){return {ok,json:async()=>data}}
function deferred(){let resolve;const p=new Promise(r=>resolve=r);return {p,resolve}}
const row=(token)=>({url:'/replay/'+token,question:token,revoked:false,expired:false,createdAt:'2026-12-18T00:00:00Z',expiresAt:'2027-01-18T00:00:00Z'});
async function run(src,kind){const out=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={}; const customRequire=name=>name==='react'?React:name==='react-dom'?ReactDOM:name==='react/jsx-runtime'?(()=>{const j=require(name);const adapt=f=>(tag,p,...rest)=>{if(tag==='style'&&p?.jsx){const {jsx,...props}=p;return f(tag,props,...rest)}return f(tag,p,...rest)};return {...j,jsx:adapt(j.jsx),jsxs:adapt(j.jsxs)}})():name==='@/app/ui/use-modal-keyboard'?{useModalKeyboard:()=>{}}:(()=>{throw Error(name)})();const del=deferred(), get=deferred();const requests=[];
const fake=async(url,opts)=>{requests.push([url,opts.method||'GET']);if(opts.method==='POST')return response({url:'/replay/a'});if(opts.method==='DELETE')return del.p;return requests.filter(x=>x[1]==='GET').length===1?response({replays:[row('a'),row('b')]}):get.p};
new Function('exports','require','fetch',out)(exports,customRequire,fake);
const node=createRoot(document.querySelector('#mount'));const click=async t=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent===t||x.getAttribute('aria-label')===t);assert(b,t);await act(async()=>b.click())};try{
await act(async()=>node.render(React.createElement(exports.default,{researchRunId:'mock'})));await click('Shared replays');await click('Create public link');await click('Revoke link');assert.deepEqual(requests.at(-1),['/api/research/replays/a','DELETE']);
if(kind==='reject'){await act(async()=>del.resolve(response({error:'mock rejection'},false)));assert.match(document.body.textContent,/mock rejection/);assert(document.querySelector('a[href="/replay/a"]'));return true;}
if(kind==='late'||kind==='before'){await click('Close');await click('Shared replays');if(kind==='before')await act(async()=>get.resolve(response({replays:[row('a'),row('c')]})));}
await act(async()=>del.resolve(response({})));
if(kind==='late')await act(async()=>get.resolve(response({replays:[row('a'),row('c')]})));
await click('Publish replay ↗');assert.equal(Boolean(document.querySelector('a[href="/replay/a"]')),false);assert(document.querySelector('a[href="/replay/'+(kind==='single'?'b':'c')+'"]'));return true;
} finally{await act(async()=>node.unmount());}}

test("revoking the current replay updates loaded and late shared-list rows", async (t) => {
  for (const scenario of ["single", "before", "late", "reject"]) {
    await t.test(scenario, async () => { await run(source, scenario); });
  }
});
