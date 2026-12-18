import { JSDOM } from "jsdom";
import {verifyStagingSnapshot,verifyStagingRoutes,verifyDocsPage} from "../scripts/check-packages-staging-parity.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const slugs=["","dashboard","sdk","mcp","python","react","cli"];
function page(slug) {
 const url="https://package.tidelight.app/"+slug;
 return `<!doctype html><html lang="en"><head><title>Packages</title>
  <link rel="canonical" href="${url}"><meta property="og:url" content="${url}">
  <meta name="robots" content="noindex,nofollow,noarchive"><script defer src="/static-pilot.js"></script>
  </head><body><main><h1>Packages ${slug}</h1><button disabled aria-label="中文 — Switch to Simplified Chinese">中文</button>
  <p id="registry-full-link"><a href="https://package.tidelight.app/api/developers/packages">Full registry metadata (JSON)</a></p>
  ${slug?"":'<a href="https://package.tidelight.app/#instrument-lookup">Open the interactive keyless demo on Tidelight</a>'}
  </main></body></html>`;
}
function withDom(markup,slug,cb) {
 const dom=new JSDOM(markup,{url:"https://packages-fixture.invalid/"+slug});
 try { cb(dom.window.document,dom.window); } finally {dom.window.close();}
}
for(const slug of slugs)test("static no-script Packages DOM: /"+slug,()=>withDom(page(slug),slug,doc=>verifyDocsPage(doc,slug)));
test("reject noncanonical demo, wrong metadata and arbitrary inline script",()=>{
 const p=page("");
 for(const x of [
  p.replace("/#instrument-lookup","/#wrong"),
  p.replace('id="registry-full-link"','id="wrong"'),
  p.replace("noindex,nofollow,noarchive","index"),
  p.replace("</head>",'<script>window.unexpected=true</script></head>'),
  p.replace("</main>",'<input name="example-venue" type="radio"></main>'),
 ])withDom(x,"",(d,w)=>{assert.equal(w.unexpected,undefined);assert.throws(()=>verifyDocsPage(d,""));});
});
test("reject cross-guide metadata mismatch",()=>withDom(page("cli"),"sdk",d=>assert.throws(()=>verifyDocsPage(d,"sdk"))));
const packageNames={sdk:"@tidelight/sdk",mcp:"@tidelight/mcp",react:"@tidelight/react",cli:"@tidelight/cli",python:"tidelight"};
const now=Date.parse('2026-12-18T12:00:00.000Z');
const value=(t)=>({checkedAt:new Date(t).toISOString(),maxAgeSeconds:2700,packages:Object.fromEntries(Object.entries(packageNames).map(([id,name])=>[id,{name,version:"0.1.4"}]))});
test('exact snapshot and TTL boundary',()=>{assert.equal(verifyStagingSnapshot(JSON.stringify(value(now-2700000)),now).stale,false);assert.equal(verifyStagingSnapshot(JSON.stringify(value(now-2700001)),now).stale,true);});
test('fail closed on aggregate substitution, future and oversized snapshots',()=>{for (const input of [value(now+1),{...value(now),packages:{sdk:{name:'@tidelight/sdk',version:'0.1.4'}}},{...value(now),maxAgeSeconds:300},{...value(now),invented:true},'X'.repeat(2049)])assert.throws(()=>verifyStagingSnapshot(typeof input==='string'?input:JSON.stringify(input),now));});
test('only snapshot path may invoke staging worker',()=>{verifyStagingRoutes({version:1,include:['/api/developers/packages.json'],exclude:[]});for(const r of [{version:1,include:['/api/*'],exclude:[]},{version:1,include:['/*'],exclude:['/']}])assert.throws(()=>verifyStagingRoutes(r));});

test("reject duplicate canonical and social URL elements",()=>{
 for (const tag of ['<link rel="canonical" href="https://package.tidelight.app/">','<link rel="alternate CaNoNiCaL" href="https://elsewhere.invalid/">','<meta property="og:url" content="https://package.tidelight.app/">']) {
  withDom(page("").replace("</head>",tag+"</head>"),"",doc=>assert.throws(()=>verifyDocsPage(doc,"")));
 }
});
test("reject duplicate members even when their final values match",()=>{
 const raw=JSON.stringify(value(now));
 for (const ambiguous of [raw.replace('"maxAgeSeconds":2700','"maxAgeSeconds":2700,"maxAgeSeconds":2700'),raw.replace('"version":"0.1.4"','"version":"0.1.4","version":"0.1.4"')]) {
  assert.notEqual(ambiguous,raw);
  assert.throws(()=>verifyStagingSnapshot(ambiguous,now),/wire format/);
 }
});
test("post-initialization marker must be enabled when requested",()=>withDom(page(""),"",(doc)=>{
 assert.throws(()=>verifyDocsPage(doc,"",{requireEnabledLocale:true}));
 const control=doc.querySelector("button");
 control.removeAttribute("disabled"); control.setAttribute("aria-disabled","true");
 assert.throws(()=>verifyDocsPage(doc,"",{requireEnabledLocale:true}));
 control.removeAttribute("aria-disabled");
 verifyDocsPage(doc,"",{requireEnabledLocale:true});
}));
