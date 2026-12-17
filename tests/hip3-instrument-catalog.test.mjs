import assert from "node:assert/strict";
import test from "node:test";
import { getHip3InstrumentSnapshot, HIP3_CATALOG_POLICY, HIP3_INFO_ENDPOINT } from "../lib/hip3-instrument-catalog.ts";
import { isMarketInstrumentDescriptorV1 } from "../lib/market-instrument-schema.ts";
import { applyMarketInstrumentSnapshot } from "../lib/market-instrument-registry.ts";

const now = Date.parse("2026-12-17T00:00:00Z");
const builder = { name: "sim", deployer: "0x" + "Aa".repeat(20), oracleUpdater: null };
const other = { name: "alt", deployer: "0x" + "bb".repeat(20), oracleUpdater: "0x" + "cc".repeat(20) };
const directory = [null, builder, other];
const row = { name: "sim:ABC", szDecimals: 3, maxLeverage: 12, marginTableId: 12, onlyIsolated: true, marginMode: "noCross" };
const alternate = { ...row, name: "alt:ABC", maxLeverage: 5 };
const delisted = { ...row, name: "sim:OLD", isDelisted: true };
const meta = (...universe) => ({ collateralToken: 0, universe });

async function read(responses, options = {}) {
  const calls = [];
  const fetcher = async (url, init) => {
    const next = responses[calls.length];
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (next instanceof Error) throw next;
    return next instanceof Response ? next : Response.json(next);
  };
  const catalog = await getHip3InstrumentSnapshot({ dex: "sim", now: () => now, fetcher, ...options });
  assert.equal(calls.length, responses.length);
  for (const { url, init } of calls) {
    assert.equal(url, HIP3_INFO_ENDPOINT);
    assert.equal(init.method, "POST");
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.deepEqual(init.headers, { Accept: "application/json", "Content-Type": "application/json" });
    assert.equal(init.signal, calls[0].init.signal);
  }
  return { ...catalog, bodies: calls.map(call => call.body) };
}

function apply(snapshot, entries = {}, nowMs = now) {
  return applyMarketInstrumentSnapshot(entries, snapshot, { ...HIP3_CATALOG_POLICY, nowMs });
}

test("HIP-3 resolves a DEX before its scoped catalog; optional exact annotation is evidence, not an asset mapping", async () => {
  let clock = now;
  const annotation = { category: "stocks", description: "A synthetic issuer in this test fixture.", displayName: "ABC" };
  const result = await read([directory, meta(row), annotation], { annotationCoin: row.name, now: () => clock++ });
  assert.deepEqual(result.bodies, [{ type: "perpDexs" }, { type: "meta", dex: "sim" }, { type: "perpAnnotation", coin: "sim:ABC" }]);
  assert.equal(result.commercialPermission, "review_required");
  assert.equal(result.snapshot.outcome, "complete");
  assert.equal(result.snapshot.observedAt, new Date(now + 1).toISOString());
  assert.equal(result.snapshot.providerTimestamp, null);
  assert.equal(result.builder.deployer, builder.deployer.toLowerCase());
  assert.equal(result.builder.oracleUpdater, null);
  const [{ instrument, sourceRecord }] = result.instruments;
  assert.equal(isMarketInstrumentDescriptorV1(instrument), true);
  assert.equal(instrument.nativeInstrumentId, "sim:ABC");
  assert.equal(instrument.venueId, builder.deployer.toLowerCase());
  assert.equal(instrument.venueProductId, "hip3:sim");
  assert.equal(instrument.contract.maxLeverage, "12");
  assert.equal(instrument.underlying, null);
  assert.equal(instrument.instrumentType, "unknown");
  assert.equal(instrument.quoteCurrency, null);
  assert.equal(instrument.settlementCurrency, null);
  assert.equal(instrument.venueStatus, null);
  assert.ok(instrument.riskFlags.includes("underlying_unverified"));
  assert.deepEqual(sourceRecord, { ...row, isDelisted: null, collateralToken: 0 });
  assert.deepEqual(instrument.evidence.map(item => item.observedAt), [new Date(now).toISOString(), result.snapshot.observedAt]);
  assert.ok(instrument.evidence.every(item => item.sourceUrl === HIP3_INFO_ENDPOINT && item.providerTimestamp === null && item.effectiveAt === null));
  assert.deepEqual(result.annotation, {
    status: "provider_claim", instrumentId: instrument.id, coin: "sim:ABC", category: annotation.category,
    description: annotation.description, sourceUrl: HIP3_INFO_ENDPOINT, observedAt: new Date(now + 2).toISOString(), providerTimestamp: null,
  });
});

test("identical suffixes and changed deployers cannot collapse to one registry identity", async () => {
  const first = await read([directory, meta(row)]);
  const second = await read([directory, meta(alternate)], { dex: "alt" });
  const moved = await read([[null, { ...builder, deployer: other.deployer }], meta(row)]);
  const ids = [first, second, moved].map(x => x.instruments[0].instrument.id);
  assert.equal(new Set(ids).size, 3);
  assert.notEqual(first.snapshot.sourceId, second.snapshot.sourceId);
  assert.equal(first.snapshot.sourceId, moved.snapshot.sourceId);
  const joined = apply(second.snapshot, apply(first.snapshot).entries);
  assert.equal(Object.keys(joined.entries).length, 2);
  const after = apply(moved.snapshot, joined.entries);
  assert.equal(after.entries[ids[0]].listingStatus, "missing");
  assert.deepEqual(after.entries[ids[1]], joined.entries[ids[1]]);
  assert.equal(after.entries[ids[2]].listingStatus, "unknown");
  assert.equal(after.changes.some(c => c.type === "delisted"), false);
});

test("only an explicit delisting can verify an inactive market; absence, false and stale observations cannot", async () => {
  const { snapshot } = await read([directory, meta(delisted, { ...row, isDelisted: false })]);
  const [current, old] = snapshot.instruments;
  const applied = apply(snapshot);
  assert.equal(applied.entries[current.id].verificationStatus, "unknown");
  assert.equal(applied.entries[old.id].listingStatus, "inactive");
  assert.equal(applied.entries[old.id].providerFreshness, "unknown");
  const next = await read([directory, meta(row)], { now: () => now + 10 });
  const absent = apply(next.snapshot, applied.entries, now + 10);
  assert.equal(absent.entries[old.id].listingStatus, "missing");
  assert.equal(absent.entries[old.id].lastVerifiedStatus, "inactive");
  const stale = apply(snapshot, {}, now + snapshot.staleAfterMs + 1);
  assert.equal(stale.audit.freshness, "stale");
  assert.equal(stale.audit.acceptedCount, 0);
});

test("one malformed duplicate excludes both copies, and foreign, malformed or ambiguous rows never trigger an annotation", async () => {
  const bad = [
    row, { ...row, maxLeverage: "12" }, alternate, { ...row, name: "ABC" }, null,
    { ...row, name: "sim:" }, { ...row, name: "sim:EX:TRA" }, { ...row, name: "sim:F", isDelisted: "false" },
    { ...row, name: "sim:G", szDecimals: -1 }, { ...row, name: "sim:H", marginTableId: 0.5 },
    { ...row, name: "sim:Ģ\u202e", maxLeverage: 7 }, { ...row, name: "sim:TEST", onlyIsolated: 0 },
  ];
  for (const set of [bad, bad.toReversed()]) {
    const partial = await read([directory, meta(...set, delisted)], { annotationCoin: row.name });
    assert.equal(partial.snapshot.outcome, "partial");
    assert.equal(partial.rejectedRowCount, bad.length);
    assert.deepEqual(partial.instruments.map(x => x.sourceRecord.name), [delisted.name]);
    assert.equal(partial.annotation.status, "not_in_catalog");
    const prior = await read([directory, meta(row)]);
    const after = apply(partial.snapshot, apply(prior.snapshot).entries);
    assert.equal(after.entries[prior.snapshot.instruments[0].id].reason, "partial_response");
  }
});

test("unknown DEX, missing main slot, duplicate DEX and malformed addresses fail before fetching a market", async () => {
  for (const payload of [null, [], [builder], [null, other], [null, builder, builder],
    [null, { ...builder, deployer: "0x12" }], [null, { ...builder, deployer: "0x" + "00".repeat(20) }],
    [null, { ...builder, oracleUpdater: "bad" }]]) {
    const result = await read([payload]);
    assert.equal(result.snapshot.outcome, "unavailable");
    assert.equal(result.instruments.length, 0);
    assert.equal(result.builder, null);
  }
});

test("HTTP throttles, malformed responses, timeouts and empty catalogs remain distinct", async () => {
  const rateLimited = () => new Response(null, { status: 429 });
  assert.equal((await read([rateLimited()])).snapshot.outcome, "rate_limited");
  assert.equal((await read([directory, rateLimited()])).snapshot.outcome, "rate_limited");
  for (const failed of [new Response("bad json"), new Response(null, { status: 503 }), new Error("timeout"), null,
    {}, { universe: [row] }, { ...meta(row), collateralToken: -1 }]) {
    const result = await read([directory, failed], { annotationCoin: row.name });
    assert.equal(result.snapshot.outcome, "unavailable");
    assert.equal(result.annotation.status, "unavailable");
    assert.equal(result.instruments.length, 0);
  }
  const empty = await read([directory, meta()]);
  assert.equal(empty.snapshot.outcome, "empty");
  assert.equal(empty.annotation.status, "not_requested");
  assert.equal((await read([directory, meta(alternate)])).snapshot.outcome, "partial");
});

test("optional coverage does not contaminate the catalog, reference or subsequent lookups", async () => {
  const base = await read([directory, meta(row)]);
  for (const [response, status] of [[null, "not_provided"], [new Response(null, { status: 429 }), "rate_limited"],
    [new Error("timeout"), "unavailable"], [{ category: "stocks", description: "" }, "unavailable"]]) {
    const result = await read([directory, meta(row), response], { annotationCoin: row.name });
    assert.deepEqual(result.snapshot, base.snapshot);
    assert.deepEqual(result.annotation, { status, coin: row.name });
  }
});

test("snapshot IDs are stable across fetch time and row order, but change with builder and contract facts", async () => {
  const a = await read([directory, meta(row, delisted)]);
  const b = await read([directory, meta(delisted, row)], { now: () => now + 10_000 });
  assert.equal(a.snapshot.snapshotId, b.snapshot.snapshotId);
  for (const [builders, payload] of [[[null, { ...builder, oracleUpdater: other.oracleUpdater }], meta(row, delisted)],
    [directory, meta({ ...row, maxLeverage: 10 }, delisted)], [directory, { ...meta(row, delisted), collateralToken: 2 }]]) {
    assert.notEqual(a.snapshot.snapshotId, (await read([builders, payload])).snapshot.snapshotId);
  }
});

test("bare, malformed, cross-DEX or out-of-bounds requests are refused before any network calls", async () => {
  let calls = 0;
  const fetcher = async () => { ++calls; throw new Error("unexpected call"); };
  for (const options of [{ dex: "" }, { dex: " xyz " }, { dex: "sim:ABC" }, { annotationCoin: "ABC" },
    { annotationCoin: "alt:ABC" }, { annotationCoin: "sim:ABC\n" }, { timeoutMs: 0 }, { timeoutMs: 60_001 }]) {
    await assert.rejects(() => getHip3InstrumentSnapshot({ dex: "sim", fetcher, ...options }), /HIP-3/);
  }
  assert.equal(calls, 0);
});

test("an optional annotation must be for the named market and cannot predate the returned metadata", async () => {
  const claim = { category: "stock", description: "A sample asset" };
  const mismatch = await read([directory, meta(row), { ...claim, coin: "alt:ABC" }], { annotationCoin: row.name });
  assert.equal(mismatch.annotation.status, "unavailable");
  const times = [now, now + 100, now + 90];
  const stale = await read([directory, meta(row), claim], { annotationCoin: row.name, now: () => times.shift() });
  assert.equal(stale.annotation.status, "unavailable");
  assert.equal(stale.snapshot.outcome, "complete");
  const inverse = [now, now - 1];
  const result = await read([directory, meta(row)], { now: () => inverse.shift() });
  assert.equal(result.snapshot.outcome, "unavailable");
  assert.equal(result.instruments.length, 0);
  const wrong = await read([directory, { ...meta(row), dex: "alt" }]);
  assert.equal(wrong.snapshot.outcome, "unavailable");
});

test("row limits apply before parsing and oversized streamed bodies are cancelled even without a reliable header", async () => {
  const manyBuilders = await read([[...directory, ...Array(1024).fill(null)]]);
  assert.equal(manyBuilders.snapshot.outcome, "unavailable");
  const oversizedRows = await read([directory, meta(...Array(10_001).fill(row))]);
  assert.equal(oversizedRows.snapshot.outcome, "unavailable");
  assert.equal(oversizedRows.snapshot.instruments.length, 0);

  for (const length of [undefined, "5", "5000000"]) {
    let cancelled = false;
    const bytes = new Uint8Array(1_048_576).fill(32);
    const stream = new ReadableStream({
      pull(controller) { controller.enqueue(bytes); },
      cancel() { cancelled = true; },
    });
    const headers = length ? { "Content-Length": length } : {};
    const result = await read([directory, new Response(stream, { headers })]);
    assert.equal(result.snapshot.outcome, "unavailable");
    assert.equal(result.instruments.length, 0);
    assert.ok(cancelled);
  }
  const huge = await read([directory, meta(row), { category: "stock", description: "Sample", extra: "x".repeat(16_384) }],
    { annotationCoin: row.name });
  assert.equal(huge.annotation.status, "unavailable");
  assert.equal(huge.snapshot.outcome, "complete");
});

test("failure envelopes and conflicting deployers cannot prove listings, delistings or an underlying reference", async () => {
  const directoryError = await read([[null, { ...builder, error: "unavailable" }]]);
  assert.equal(directoryError.snapshot.outcome, "unavailable");
  for (const problem of [{ status: "err" }, { error: "paused" }, { success: false }, { deployer: other.deployer }, { dex: "alt" }]) {
    const rejected = await read([directory, { ...meta(delisted), ...problem }]);
    assert.equal(rejected.snapshot.outcome, "unavailable");
    assert.equal(rejected.snapshot.instruments.length, 0);
    const partial = await read([directory, meta({ ...delisted, ...problem }, row)]);
    assert.equal(partial.snapshot.outcome, "partial");
    assert.equal(partial.instruments.length, 1);
    assert.equal(partial.instruments[0].instrument.nativeInstrumentId, row.name);
    const annotation = await read([directory, meta(row), { category: "stock", description: "Simulated", ...problem }],
      { annotationCoin: row.name });
    assert.equal(annotation.annotation.status, "unavailable");
  }
});
