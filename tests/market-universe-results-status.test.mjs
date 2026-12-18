import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
const req = createRequire(import.meta.url);
const { JSDOM } = req("jsdom");
const React = req("react");
const ts = req("typescript");

async function exercise({ beforeMount = () => {} } = {}) {
const dom=new JSDOM('<!doctype html><div id="test"></div>',{url:'https://test.invalid/markets'});
const saved = new Map(["window", "document", "fetch", "IS_REACT_ACT_ENVIRONMENT"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
const restore = () => { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } };
let root;
let watch;
try {
 global.window=dom.window;global.document=dom.window.document;global.IS_REACT_ACT_ENVIRONMENT=true;
beforeMount();
const {createRoot}=req('react-dom/client');
const ext={
 'next/link':props=>React.createElement('a',props),
 '@/lib/bitget-reality-timetable':{realityTimetable:()=>({label:'Synthetic timetable'})},
 '@/lib/instrument-identity':{describeInstrumentFreshness:()=>({status:'unverified'})},
 '@/lib/bitget-spot-quote-evidence':{countFreshBitgetRealityQuotes:()=>0},
 '@/lib/issuer-logo':{issuerLogoUrl:()=>undefined},
 '@/app/ui/issuer-logo':()=>null
};
function compile(f){
 const js=ts.transpileModule(readFileSync(new URL(f, import.meta.url), "utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const m={exports:{}};new Function('module','exports','require',js)(m,m.exports,i=>Object.hasOwn(ext,i)?ext[i]:req(i));return m.exports;
}
ext['@/lib/market-universe-search']=compile("../lib/market-universe-search.ts");
function fixture(rx){
 const row=(symbol,name,kind='rtoken')=>({symbol,name,baseCoin:symbol,underlyingTicker:kind==='rtoken'?'NVDA':null,kind,providerTimestamp:null,lastPrice:rx,change24h:null,low24h:null,high24h:null,turnover24h:null,weekendTradable:false,tradingSessions:[]});
 const assets=[...Array.from({length:7},(_,i)=>row('R'+i+'USDT','NVDA company '+i)),row('OTHERUSDT','Other','crypto')];
 return new Response(JSON.stringify({assets,provider:'Synthetic read-only fixture',receivedAt:Date.now(),coverage:{total:8,rTokens:7,crypto:1,rwa:0},staleAfterMs:30_000}),{headers:{'content-type':'application/json'}});
}
const tasks=new Map();window.setInterval=(cb,t)=>{tasks.set(t,cb);return t};window.clearInterval=t=>tasks.delete(t);
let resolveFirst;const sent=[];global.fetch=async (url,opts)=>{assert.equal(url,'/api/market/universe');sent.push(url);if(sent.length===1)return new Promise(r=>resolveFirst=r);return fixture(sent.length)};
const target=document.getElementById('test');root=createRoot(target);const C=compile("../app/ui/market-universe.tsx").default;
const set=(input,v)=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(input,v);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));};
 await React.act(async()=>root.render(React.createElement(C)));
 const status=target.querySelector('p.sr-only[role="status"][aria-atomic="true"]');assert(status);assert.equal(status.textContent,'');
 await React.act(async()=>resolveFirst(fixture(1)));
 assert.equal(target.querySelector('p.sr-only[role="status"]'),status);assert.equal(status.textContent,'');
 const input=target.querySelector('input');input.focus();
 await React.act(async()=>set(input,'NVDA'));
 assert.equal(status.textContent,'Showing 6 of 7 matching assets.');assert.equal(document.activeElement,input);
 let changes=[];watch=new window.MutationObserver(m=>changes.push(...m));watch.observe(status,{childList:true,characterData:true,subtree:true});
 await React.act(async()=>tasks.get(15000)());
 assert.equal(sent.length,2);assert.equal(status.textContent,'Showing 6 of 7 matching assets.');assert.equal(changes.concat(watch.takeRecords()).length,0);watch.disconnect();
 await React.act(async()=>set(input,'NO_MATCH'));assert.equal(status.textContent,'No matching assets.');assert.match(target.textContent,/No Bitget spot assets match/);assert.equal(document.activeElement,input);
 await React.act(async()=>set(input,'OTHERUSDT'));assert.equal(status.textContent,'Showing 1 of 1 matching asset.');
 await React.act(async()=>set(input,'  '));assert.equal(status.textContent,'');
 const filter=[...target.querySelectorAll('button')].find(b=>b.textContent==='rTokens');await React.act(async()=>filter.click());assert.equal(status.textContent,'Showing 6 of 7 matching assets.');
 const more=target.querySelector('.universe-more');await React.act(async()=>more.click());assert.equal(status.textContent,'Showing 7 of 7 matching assets.');
 assert.equal(target.querySelector('p.sr-only[role="status"]'),status);
 } finally {
   try {
     watch?.disconnect();
     if (root) await React.act(async () => root.unmount());
   } finally {
     try { dom.window.close(); } finally { restore(); }
   }
 }
}

test("Market Map search reports result changes without moving focus or repeating an unchanged count", () => exercise());

test("Market Map fixture restores globals if setup fails before mount", async () => {
  const keys = ["window", "document", "fetch", "IS_REACT_ACT_ENVIRONMENT"];
  const descriptors = () => keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  const before = descriptors();
  const marker = new Error("synthetic setup failure");
  await assert.rejects(exercise({ beforeMount: () => { throw marker; } }), error => error === marker);
  assert.deepEqual(descriptors(), before);
});
