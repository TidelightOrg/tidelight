import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_DOCUMENT_BYTES, blankWorksheet, compareWorksheet, exampleWorksheet, exportWorksheet, modes, readWorksheet,
} from "../lib/private-market-workbench.ts";

const now = Date.parse("2025-05-05T16:00:00Z");
const compare = sheet => compareWorksheet(sheet, now);
const refused = sheet => {
  assert.equal(compare(sheet).status, "incomplete");
  assert.equal(exportWorksheet(sheet, now), null);
};
const replace = (sheet, value) => ({ ...sheet, right: { ...sheet.right, ...value } });

test("a private worksheet has no default prices or fabricated data permission", () => {
  for (const mode of modes) {
    const blank = blankWorksheet(mode);
    assert.equal(blank.origin, "manual");
    assert.deepEqual(Object.values(blank.left).filter(Boolean), []);
    refused(blank);
    const sheet = exampleWorksheet(mode);
    const document = JSON.parse(exportWorksheet(sheet, now));
    assert.equal(document.worksheet.origin, "illustration");
    assert.match(document.note, /Not verified/);
    assert.deepEqual(readWorksheet(JSON.stringify(document)), sheet);
    assert.equal(readWorksheet(JSON.stringify({ worksheet: { ...sheet, permission: "approved" } })), null);
    assert.equal(readWorksheet(JSON.stringify({ worksheet: replace(sheet, { isVerified: "yes" }) })), null);
    assert.equal(readWorksheet(JSON.stringify({ worksheet: { ...sheet, origin: "provider" } })), null);
    assert.equal(compareWorksheet(sheet, Infinity).status, "incomplete");
    assert.equal(compareWorksheet(sheet, now - 3_600_001).status, "incomplete");
  }
});

test("import bounds bytes, schema, and text; exported results are regenerated, never trusted", () => {
  const sheet = exampleWorksheet("funding");
  const safe = JSON.stringify({ worksheet: sheet, result: { summary: "doubled" }, note: "verified" });
  const exported = JSON.parse(exportWorksheet(readWorksheet(safe), now));
  assert.equal(exported.result.summary, "+3 bp");
  assert.notEqual(exported.note, "verified");
  for (const bad of ["", "{", "null", "[]", "{}", " ".repeat(MAX_DOCUMENT_BYTES) + safe,
    JSON.stringify({ worksheet: sheet, note: "あ".repeat(8500) }), JSON.stringify({ worksheet: sheet, account: 1 }),
    JSON.stringify({ worksheet: replace(sheet, { source: "a".repeat(65) }) }),
    JSON.stringify({ worksheet: replace(sheet, { ratePct: 0.03 }) }),
    JSON.stringify({ worksheet: { ...sheet, left: null } })]) {
    assert.equal(readWorksheet(bad), null);
  }
});

test("a shared identity, currency and comparable timestamps are mandatory, including on saved snapshots", () => {
  for (const mode of modes) {
    const sheet = exampleWorksheet(mode);
    for (const change of [
      { assetId: "ABC" }, { assetId: sheet.right.assetId.toLowerCase() }, { instrument: "" },
      { currency: "USDC" }, { source: "https://example.test" }, { source: "Bad\nname" },
      { observedAt: "2025-02-30T15:00" }, { observedAt: "2025-05-05T15:00-02:00" },
      { observedAt: "2025-05-05T15:01:01" }, { observedAt: "2025-05-05T16:01:00" },
    ]) refused(replace(sheet, change));
    if (mode !== "premium") refused(replace(sheet, { source: "example  a" }));
    if (mode !== "funding") refused(replace(sheet, { session: "Overnight" }));
    const near = replace(sheet, { observedAt: "2025-05-05T15:00:05" });
    assert.equal(compare(near).skewSeconds, 5);
    const boundary = replace(sheet, { observedAt: "2025-05-05T15:01" });
    if (mode === "depth") refused(boundary);
    else assert.equal(compare(boundary).skewSeconds, 60);
  }
});

test("last-to-last premiums use documented units and exact multiplication at the reference", () => {
  const sheet = exampleWorksheet("premium");
  assert.equal(compare(sheet).summary, "2.5% premium");
  assert.equal(compare(sheet).readings[1].value, "50");
  sheet.left.price = "50";
  assert.equal(compare(sheet).summary, "At parity");
  sheet.left.price = "49.999999999999";
  assert.equal(compare(sheet).summary, "<0.01% discount");
  sheet.right.price = "0.000000000001";
  sheet.parameters.ratio = "0.000000000001";
  assert.equal(compare(sheet).readings[1].value, "0.000000000000000000000001");
  for (const price of ["1e3", "0", "-1", "", "12.1234567890123", "NaN"]) refused(replace(sheet, { price }));
  sheet.parameters.ratio = "";
  refused(sheet);
});

test("funding compares the long side after sign normalization only for matching periodic terms", () => {
  const sheet = exampleWorksheet("funding");
  const result = compare(sheet);
  assert.equal(result.summary, "+3 bp");
  assert.deepEqual(result.readings.map(row => [row.value, row.detail]), [["2", "Longs pay"], ["-1", "Longs receive"]]);
  assert.equal(compare(replace(sheet, { positivePayer: "Short" })).summary, "+1 bp");
  assert.equal(compare(replace(sheet, { ratePct: "0.02" })).summary, "0 bp");
  assert.equal(compare(replace(sheet, { ratePct: "0.020000000001" })).summary, "-0.0000000001 bp");
  for (const change of [
    { basis: "Inverse" }, { basis: "Dividend" }, { positivePayer: "" }, { intervalHours: "1" },
    { settlementAt: "2025-05-05T16:00:01" }, { ratePct: "0.1%" }, { ratePct: "100" }, { ratePct: "-100" },
  ]) refused(replace(sheet, change));
  sheet.left.settlementAt = sheet.right.settlementAt = "2025-05-05T15:00";
  refused(sheet);
  sheet.left.settlementAt = sheet.right.settlementAt = "2025-05-05T19:00:01";
  refused(sheet);
});

test("two-sided coverage counts only levels inside the inclusive midpoint band and never rounds up", () => {
  const sheet = exampleWorksheet("depth");
  assert.equal(compare(sheet).summary, "80% vs 40%");
  assert.equal(compare(sheet).readings[1].detail, "4 bid · 14 ask units");
  sheet.right.bids = "99.5 3\n99.499999999999 999";
  sheet.right.asks = "100.5 5";
  sheet.parameters.quantity = "7";
  assert.equal(compare(sheet).summary, "100% vs 42.85%");
  sheet.parameters.bandBps = "49";
  assert.equal(compare(sheet).summary, "100% vs 0%");
  for (const change of [
    { observedAt: "2025-05-05T15:00:06" }, { asks: "99.5 9" }, { asks: "99 10" },
    { bids: "99 1\n99 2" }, { bids: "99 1\n99.1 3" }, { asks: "101 1\n100 1" },
    { bids: "9 1 2" }, { bids: "" }, { bids: "9 -1" }, { asks: "1 2\n".repeat(41) },
  ]) refused(replace(sheet, change));
  for (const bandBps of ["0", "1001", "3.5"]) refused({ ...sheet, parameters: { ...sheet.parameters, bandBps } });
});

test("one-basis-point thresholds and explicit funding signs are exact", () => {
  const premium = exampleWorksheet("premium");
  premium.parameters.ratio = "1";
  premium.left.price = "100.01";
  assert.equal(compare(premium).summary, "0.01% premium");
  premium.left.price = "99.99";
  assert.equal(compare(premium).summary, "0.01% discount");
  premium.left.price = "99.990000000001";
  assert.equal(compare(premium).summary, "<0.01% discount");
  const funding = exampleWorksheet("funding");
  assert.equal(compare(replace(funding, { ratePct: "+0.01" })).summary, "+1 bp");
  refused(replace(funding, { ratePct: "+-0.01" }));
  for (const mode of modes) {
    const sheet = exampleWorksheet(mode);
    sheet.left.assetId = sheet.right.assetId = "BTC";
    refused(sheet);
  }
});

test("valid depth exports remain importable even with unusual pasted whitespace", () => {
  const sheet = exampleWorksheet("depth");
  for (const leg of [sheet.left, sheet.right]) {
    leg.bids = "　".repeat(2495) + "99 3";
    leg.asks = "　".repeat(2495) + "101 2";
  }
  const text = exportWorksheet(sheet, now);
  assert.ok(text && new TextEncoder().encode(text).byteLength <= MAX_DOCUMENT_BYTES);
  assert.deepEqual(compare(readWorksheet(text)), compare(sheet));
});
