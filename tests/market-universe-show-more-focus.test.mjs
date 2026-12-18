import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
const req = createRequire(import.meta.url);
const { JSDOM } = req("jsdom");
const React = req("react");
const ts = req("typescript");

async function exercise({ focusButton = true, assetCount = 8 } = {}) {
const dom=new JSDOM('<!doctype html><div id="test"></div>',{url:'https://test.invalid/markets'});
const saved = new Map(["window", "document", "fetch", "IS_REACT_ACT_ENVIRONMENT"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
const restore = () => { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } };
let root;
try {
 global.window=dom.window;global.document=dom.window.document;global.IS_REACT_ACT_ENVIRONMENT=true;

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
 const assets=[...Array.from({length:assetCount-1},(_,i)=>row('R'+i+'USDT','NVDA company '+i)),row('OTHERUSDT','Other','crypto')];
 return new Response(JSON.stringify({assets,provider:'Synthetic read-only fixture',receivedAt:Date.now(),coverage:{total:assetCount,rTokens:assetCount-1,crypto:1,rwa:0},staleAfterMs:30_000}),{headers:{'content-type':'application/json'}});
}
const tasks=new Map();window.setInterval=(cb,t)=>{tasks.set(t,cb);return t};window.clearInterval=t=>tasks.delete(t);
let resolveFirst;const sent=[];global.fetch=async (url,opts)=>{assert.equal(url,'/api/market/universe');sent.push(url);if(sent.length===1)return new Promise(r=>resolveFirst=r);return fixture(sent.length)};
const target=document.getElementById('test');root=createRoot(target);const C=compile("../app/ui/market-universe.tsx").default;
const set=(input,v)=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(input,v);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));};
 await React.act(async()=>root.render(React.createElement(C)));
 await React.act(async()=>resolveFirst(fixture(1)));
 assert.equal(target.querySelectorAll(".universe-card-link").length,6);
 const input=target.querySelector("input");
 const firstButton=target.querySelector(".universe-more");
 (focusButton?firstButton:input).focus();
 await React.act(async()=>firstButton.click());
 const cards=target.querySelectorAll(".universe-card-link");
 assert.equal(cards.length,Math.min(12,assetCount));
 assert.equal(document.activeElement,focusButton?cards[6]:input);
 if (assetCount<=12) assert.equal(target.querySelector(".universe-more"),null);
 else {
   const lastButton=target.querySelector(".universe-more");
   lastButton.focus();
   await React.act(async()=>lastButton.click());
   const final=target.querySelectorAll(".universe-card-link");
   assert.equal(document.activeElement,final[12]);
   assert.equal(target.querySelector(".universe-more"),null);
 }
 } finally {
   try {
     if (root) await React.act(async () => root.unmount());
   } finally {
     try { dom.window.close(); } finally { restore(); }
   }
 }
}


test("Market Map focuses the first revealed result when the focused Show more is removed",()=>exercise());
test("Market Map focuses each next group on intermediate and final expansion",()=>exercise({ assetCount: 14 }));
test("Market Map does not steal search focus on unfocused expansion",()=>exercise({ focusButton: false }));
