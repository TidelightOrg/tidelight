import assert from "node:assert/strict";
import test from "node:test";
import { searchBitgetCatalog } from "../lib/bitget-catalog-search.ts";

function row(nativeInstrumentId, symbol, fullName, baseCoin, riskFlags = []) {
  return {
    instrument: { nativeInstrumentId, underlying: symbol ? { symbol } : null, riskFlags },
    sourceRecord: { fullName, baseCoin },
  };
}

const rows = [
  row("RAMDLUSDT", "AMDL", "GraniteShares 2x Long AMD Daily ETF", "rAMDL", ["leveraged"]),
  row("RAMDUSDT", "AMD", "Advanced Micro Devices", "rAMD", ["tokenized"]),
  row("RCPTUSDT", "CPT", "Camden Property Trust", "rCPT"),
  row("RDOXUSDT", "DOX", "Amdocs Limited", "rDOX"),
  row("AMDUSDT", "AMD", "Advanced Micro Devices", "AMD", ["leveraged"]),
  row("AMDLUSDT", "AMDL", "GraniteShares 2x Long AMD Daily ETF", "AMDL", ["leveraged"]),
  row("DAMDUSDT", "DAMD", "2X Short AMD ETF", "DAMD", ["inverse"]),
  row("XYZUSDT", null, null, "XYZ", ["underlying_unverified"]),
];
const ids = list => list.map(item => item.instrument.nativeInstrumentId);

test("AMD ticker matches precede leveraged ETFs, inverse products and incidental company-name matches", () => {
  const before = structuredClone(rows);
  assert.deepEqual(ids(searchBitgetCatalog(rows, "  aMd  ")), [
    "RAMDUSDT", "AMDUSDT", "RAMDLUSDT", "AMDLUSDT", "DAMDUSDT", "RDOXUSDT", "RCPTUSDT",
  ]);
  assert.deepEqual(rows, before);
  assert.deepEqual(ids(searchBitgetCatalog(rows, "AMDL")), ["RAMDLUSDT", "AMDLUSDT"]);
  assert.deepEqual(ids(searchBitgetCatalog(rows, "DAMD")), ["DAMDUSDT"]);
});

test("exact native IDs outrank partial product matches and work without an underlying", () => {
  assert.deepEqual(ids(searchBitgetCatalog(rows, "AMDUSDT")), ["AMDUSDT", "RAMDUSDT", "DAMDUSDT"]);
  assert.deepEqual(ids(searchBitgetCatalog(rows, "rAMD")), ["RAMDUSDT", "RAMDLUSDT"]);
  assert.deepEqual(ids(searchBitgetCatalog(rows, "xyz")), ["XYZUSDT"]);
  assert.deepEqual(ids(searchBitgetCatalog(rows, "missing")), []);
});

test("search preserves all catalog matches, source objects, null fields and unfiltered provider order", () => {
  const copy = Object.freeze([...rows]);
  for (const needle of ["", "  ", "AMD", "USDT", "advanced micro", "AMD AMD", "Daily ETF", "limited", "xyz", "RDOXUSDT DOX"]) {
    const previous = copy.filter(({ instrument, sourceRecord }) =>
      [instrument.nativeInstrumentId, instrument.underlying?.symbol, sourceRecord.fullName, sourceRecord.baseCoin]
        .filter(Boolean).join(" ").toLowerCase().includes(needle.trim().toLowerCase()));
    const result = searchBitgetCatalog(copy, needle);
    assert.deepEqual(ids(result).sort(), ids(previous).sort(), needle);
    assert.ok(result.every(item => copy.includes(item)));
  }
  assert.deepEqual(searchBitgetCatalog(copy, "   "), rows);
  assert.deepEqual(ids(searchBitgetCatalog(rows, "advanced micro")), ["RAMDUSDT", "AMDUSDT"]);
});

test("an explicit desk A–Z or Z–A sort wins and cannot add products from outside the selected surface", () => {
  const perps = Object.freeze(rows.slice(4));
  assert.deepEqual(ids(searchBitgetCatalog(perps, "amd", "ascending")), ["AMDLUSDT", "AMDUSDT", "DAMDUSDT"]);
  assert.deepEqual(ids(searchBitgetCatalog(perps, "amd", "descending")), ["DAMDUSDT", "AMDUSDT", "AMDLUSDT"]);
  assert.deepEqual(ids(searchBitgetCatalog(perps, "")), ["AMDUSDT", "AMDLUSDT", "DAMDUSDT", "XYZUSDT"]);
  assert.deepEqual(ids(searchBitgetCatalog(perps, "amd")), ["AMDUSDT", "AMDLUSDT", "DAMDUSDT"]);
});
