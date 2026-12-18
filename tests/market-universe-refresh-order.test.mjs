import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
const req = createRequire(import.meta.url);
const { JSDOM } = req("jsdom");
const React = req("react");
const ts = req("typescript");

test("Market Map ignores older refresh results after a newer success or failure", async () => {
const dom = new JSDOM('<!doctype html><div id="test"></div>', {url:'https://test.invalid/markets'});
const saved = new Map(["window","document","fetch","IS_REACT_ACT_ENVIRONMENT"].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
let root;
try {
 global.window=dom.window;global.document=dom.window.document;global.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=req('react-dom/client');
const ext={
 'next/link':function FixtureLink(props) { return React.createElement('a', props); },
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
const tasks=new Map();window.setInterval=(cb,t)=>{tasks.set(t,cb);return t};window.clearInterval=t=>tasks.delete(t);
const requests=[];
global.fetch=(url,options)=>{assert.equal(url,'/api/market/universe');assert.equal(options.cache,'no-store');return new Promise((resolve,reject)=>requests.push({resolve,reject}));};
const target=document.getElementById('test');root=createRoot(target);const C=compile("../app/ui/market-universe.tsx").default;
function data(label, providerTimestamp) {
 const assets=[{symbol:'TESTUSDT',name:label,baseCoin:'TEST',kind:'crypto',providerTimestamp,lastPrice:11,change24h:null,low24h:null,high24h:null,turnover24h:null,tradingSessions:[]}];
 return new Response(JSON.stringify({assets,receivedAt:Date.now(),coverage:{total:1,rTokens:0,crypto:1,rwa:0},staleAfterMs:30000}));
}
 await React.act(async()=>root.render(React.createElement(C)));
 const start=()=>React.act(async()=>tasks.get(15000)());
 const success=(i,label,clock)=>React.act(async()=>requests[i].resolve(data(label,clock)));
 const failure=(i,message)=>React.act(async()=>requests[i].reject(new Error(message)));
 const card=()=>target.querySelector('.universe-card-link')?.textContent;
 await start();
 await success(1,'Newer response',1000);
 await success(0,'Older delayed response',2000);
 assert.match(card(),/Newer response/);
 await start();
 await start();
 await failure(3,'Newest failed');
 await success(2,'Older delayed recovery',3000);
 assert.match(card(),/Newer response/);
 assert.match(target.querySelector('.universe-stale').textContent,/Newest failed/);
 await start();
 await start();
 await success(4,'Interim recovery',500);
 assert.match(card(),/Interim recovery/);
 assert.equal(target.querySelector('.universe-stale'),null);
 await success(5,'Final recovery',400);
 assert.match(card(),/Final recovery/);
 await start();
 await start();
 await success(7,'Latest good',300);
 await failure(6,'Older delayed failure');
 assert.match(card(),/Latest good/);
 assert.equal(target.querySelector('.universe-stale'),null);
} finally {
        try { if (root) await React.act(async()=>root.unmount()); }
        finally { try { dom.window.close(); } finally { for (const [key,descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]; } } }
}
});
