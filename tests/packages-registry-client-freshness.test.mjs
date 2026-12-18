import test from "node:test";
import assert from "node:assert/strict";
import {createRegistrySnapshotClient} from "../app/developers/packages/registry-snapshot-client.ts";
const MINUTE=60_000;
const identities={sdk:["npm","@tidelight/sdk","https://www.npmjs.com/package/@tidelight/sdk"],mcp:["npm","@tidelight/mcp","https://www.npmjs.com/package/@tidelight/mcp"],react:["npm","@tidelight/react","https://www.npmjs.com/package/@tidelight/react"],cli:["npm","@tidelight/cli","https://www.npmjs.com/package/@tidelight/cli"],python:["pypi","tidelight","https://pypi.org/project/tidelight/"]};
function data(at,version="0.1.3"){
 const checkedAt=new Date(at).toISOString();
 return {checkedAt,packages:Object.fromEntries(Object.entries(identities).map(([id,[registry,name,url]])=>[id,{id,registry,name,url,version,status:"published",checkedAt}]))};
}
function rig(){
 let time=Date.parse("2026-12-18T13:00:00Z"), calls=0;
 let result=()=>Response.json(data(time));
 const client=createRegistrySnapshotClient(async (path,init)=>{calls++;assert.equal(path,"/api/developers/packages");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");return result();},()=>time);
 return {client,now:()=>time,advance:(by)=>{time+=by;},respond:(next)=>{result=next;},calls:()=>calls};
}
test("concurrent mounts share one request and a full snapshot respects 300 seconds",async()=>{
 const f=rig();let resolve;f.respond(()=>new Promise(r=>resolve=r));
 const a=f.client.load(),b=f.client.load();assert.equal(a,b);assert.equal(f.calls(),1);
 resolve(Response.json(data(f.now())));await Promise.all([a,b]);
 f.advance(5*MINUTE-1);await f.client.load();assert.equal(f.calls(),1);assert.equal(f.client.get("sdk").state,"current");
 f.advance(1);assert.equal(f.client.get("sdk").state,"stale");
 f.respond(()=>Response.json(data(f.now(),"0.1.4")));await f.client.load();assert.equal(f.calls(),2);assert.equal(f.client.get("sdk").release.version,"0.1.4");
});
test("HTTP 200 partial snapshot retries only on a later eligible mount",async()=>{
 const f=rig();f.respond(()=>{const p=data(f.now());p.packages.mcp.status="unavailable";return Response.json(p);});
 await f.client.load();assert.equal(f.client.get("mcp").state,"unknown");assert.equal(f.client.get("sdk").state,"current");
 f.advance(14_999);await f.client.load();assert.equal(f.calls(),1);
 f.advance(1);f.respond(()=>Response.json(data(f.now(),"0.1.4")));await f.client.load();assert.equal(f.calls(),2);assert.equal(f.client.get("mcp").state,"current");
});
test("outage keeps explicit stale metadata and obeys retry cooldown",async()=>{
 const f=rig();await f.client.load();f.advance(5*MINUTE);f.respond(()=>new Response(null,{status:503}));
 await f.client.load();assert.equal(f.client.get("sdk").state,"stale");assert.equal(f.client.get("sdk").release.version,"0.1.3");assert.equal(f.client.get("sdk").expiresAt,null);
 await f.client.load();assert.equal(f.calls(),2);
});
test("older data cannot revert version; later checked rollback is eligible",async()=>{
 const f=rig();const old=f.now();f.respond(()=>Response.json(data(f.now(),"0.1.4")));await f.client.load();f.advance(5*MINUTE);
 f.respond(()=>Response.json(data(old,"0.1.3")));await f.client.load();assert.equal(f.client.get("sdk").state,"stale");assert.equal(f.client.get("sdk").release.version,"0.1.4");
 f.advance(15_000);f.respond(()=>Response.json(data(f.now(),"0.1.3")));await f.client.load();assert.equal(f.client.get("sdk").state,"current");assert.equal(f.client.get("sdk").release.version,"0.1.3");
});
test("wrong identity, future clock and invalid pinned versions fail closed",async()=>{
 const f=rig();f.respond(()=>{const p=data(f.now());p.packages.mcp.name="@other/mcp";p.packages.cli.version="undefined";p.packages.react.checkedAt=new Date(f.now()+1000).toISOString();return Response.json(p);});
 await f.client.load();for(const k of ["mcp","cli","react"])assert.equal(f.client.get(k).state,"unknown");assert.equal(f.client.get("sdk").state,"current");
});
test("archival metadata rendered only when fixed registry archive matches",async()=>{
 const f=rig();f.respond(()=>{const p=data(f.now());p.packages.sdk.tarball="https://other.invalid/sdk.tgz";p.packages.sdk.integrity="not-sri";return Response.json(p);});
 await f.client.load();assert.equal(f.client.get("sdk").release.tarball,null);assert.equal(f.client.get("sdk").release.integrity,null);
});

test("later mount refresh updates already subscribed package cards and unmount cleans up",async()=>{
 const f=rig(), seen=[];
 f.respond(()=>{const p=data(f.now());p.packages.mcp.status="unavailable";return Response.json(p);});
 const unsubscribe=f.client.subscribe(()=>seen.push(f.client.get("sdk").release?.version));
 await f.client.load();assert.deepEqual(seen,["0.1.3"]);
 f.advance(15_000);
 f.respond(()=>Response.json(data(f.now(),"0.1.4")));
 await f.client.load();assert.deepEqual(seen,["0.1.3","0.1.4"]);
 unsubscribe();
 f.advance(5*MINUTE);
 f.respond(()=>Response.json(data(f.now(),"0.1.5")));
 await f.client.load();assert.equal(f.client.get("sdk").release.version,"0.1.5");
 assert.deepEqual(seen,["0.1.3","0.1.4"]);
 assert.equal(f.calls(),3);
});
