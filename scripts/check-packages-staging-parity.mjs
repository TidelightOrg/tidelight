import assert from "node:assert/strict";
const packageNames=Object.freeze({sdk:"@tidelight/sdk",mcp:"@tidelight/mcp",react:"@tidelight/react",cli:"@tidelight/cli",python:"tidelight"});
const stable=/^(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})$/u;
export function verifyStagingSnapshot(raw, now) {
  assert.equal(typeof raw,"string");
  assert.ok(Buffer.byteLength(raw,"utf8")<=2048);
  assert.ok(Number.isSafeInteger(now));
  const value=JSON.parse(raw);
  assert.equal(JSON.stringify(value),raw.trim(),"Unexpected snapshot wire format");
  assert.ok(value && typeof value==="object" && !Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(),["checkedAt","maxAgeSeconds","packages"]);
  assert.ok([1200,2700].includes(value.maxAgeSeconds));
  assert.equal(typeof value.checkedAt,"string");
  const observed=Date.parse(value.checkedAt);
  assert.ok(Number.isFinite(observed)&&new Date(observed).toISOString()===value.checkedAt&&observed<=now);
  assert.ok(value.packages && typeof value.packages==="object" && !Array.isArray(value.packages));
  assert.deepEqual(Object.keys(value.packages).sort(),Object.keys(packageNames).sort());
  for(const [id, name] of Object.entries(packageNames)) {
    const p=value.packages[id];
    assert.ok(p && typeof p==="object" && !Array.isArray(p));
    assert.deepEqual(Object.keys(p).sort(),["name","version"]);
    assert.equal(p.name,name);
    assert.equal(typeof p.version,"string");
    assert.match(p.version,stable);
  }
  return {checkedAt:value.checkedAt,stale:now-observed>value.maxAgeSeconds*1000};
}
export function verifyStagingRoutes(routes) {
  assert.deepEqual(routes,{version:1,include:["/api/developers/packages.json"],exclude:[]});
}
export function verifyDocsPage(document,slug,{requireEnabledLocale=false}={}) {
  assert.ok(["","dashboard","sdk","mcp","python","react","cli"].includes(slug));
  const canon=slug?"https://package.tidelight.app/"+slug:"https://package.tidelight.app/";
  const canonicals=document.querySelectorAll('link[rel~="canonical" i]');
  const social=document.querySelectorAll('meta[property="og:url"]');
  assert.equal(canonicals.length,1);
  assert.equal(social.length,1);
  assert.equal(new URL(canonicals[0].href).href,canon);
  assert.equal(new URL(social[0].content).href,canon);
  assert.match(document.querySelector('meta[name="robots"]').content,/\bnoindex\b/i);
  assert.equal(document.querySelectorAll('#registry-full-link a[href="https://package.tidelight.app/api/developers/packages"]').length,1);
  const locale=[...document.querySelectorAll('button[aria-label="中文 — Switch to Simplified Chinese"]')];
  assert.ok(locale.length>0);
  if(requireEnabledLocale) assert.ok(locale.some(control=>!control.matches(":disabled")&&control.getAttribute("aria-disabled")!=="true"));
  const scripts=[...document.querySelectorAll("script")];
  assert.equal(scripts.length,1);
  assert.equal(scripts[0].getAttribute("src"),"/static-pilot.js");
  assert.equal(scripts[0].textContent.trim(),"");
  assert.equal(document.querySelectorAll("iframe,object,embed,base").length,0);
  assert.equal(document.querySelectorAll('input[name="example-venue"],input[name="example-product"]').length,0);
  if(slug==="")assert.equal(document.querySelectorAll('a[href="https://package.tidelight.app/#instrument-lookup"]').length,1);
}
