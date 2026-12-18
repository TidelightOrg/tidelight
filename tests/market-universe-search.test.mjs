import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {searchMarketUniverse} from "../lib/market-universe-search.ts";

function registerTests(rank, component) {
 const row = (symbol, name, baseCoin = symbol, underlyingTicker = null, kind = "rtoken") => ({symbol,name,baseCoin,underlyingTicker,kind});
 const noisy = Array.from({length:7},(_,i)=>row("FUND"+i,"NVDA theme"));
 const target = row("RNVDAUSDT","NVIDIA","RNVDA","NVDA");
 const base = row("Z","Unrelated name","NVDA");
 const exact = row("NVDA","Exact crypto token","OTHER",null,"crypto");
 const records = [...noisy,target,base,exact];
 test("an exact company match is on the first six Market Map cards",()=>assert.deepEqual(rank(records,"  nVdA  ","rtoken").slice(0,6),[target,base,...noisy.slice(0,4)]));
 test("exact symbol leads exact base and underlying and partial ties stay stable",()=>assert.deepEqual(rank(records,"NVDA","all"),[exact,target,base,...noisy]));
 test("blank search keeps original order and class filter remains independent",()=>{assert.deepEqual(rank(records,"   ","all"),records);assert.deepEqual(rank(records,"NVDA","crypto"),[exact]);assert.deepEqual(rank(records,"NOT A MATCH","all"),[]);});
 test("component ranks before slicing and uses that order in its cards on all widths",()=>{assert.match(component,/searchMarketUniverse\(payload\?\.assets \?\? \[\], query, filter\)/);assert.match(component,/useState\(6\)/);assert.match(component,/filteredAssets\.slice\(0, visibleCount\)\.map/);});
}

registerTests(searchMarketUniverse,readFileSync(new URL("../app/ui/market-universe.tsx",import.meta.url),"utf8"));

test("normalizes whitespace in pasted market names without changing exact-match ranking", () => {
  const rows = [
    { kind: "crypto", symbol: "OTHERUSDT", baseCoin: "OTHER", name: "NVIDIA Corporation tracker", underlyingTicker: null },
    { kind: "rtoken", symbol: "RNVDAUSDT", baseCoin: "RNVDA", name: "NVIDIA\u00a0 Corporation", underlyingTicker: "NVDA" },
  ];
  assert.deepEqual(searchMarketUniverse(rows, " NVIDIA\u202f\u00a0  Corporation ", "rtoken"), [rows[1]]);
  assert.deepEqual(searchMarketUniverse(rows, " nvidia corporation ", "all"), rows);
  assert.deepEqual(searchMarketUniverse(rows, " RNVDAUSDT ", "all"), [rows[1]]);
});
