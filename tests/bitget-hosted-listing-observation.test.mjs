import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { runBitgetHostedListingObservation as run } from "../lib/bitget-hosted-listing-observation.mjs";
import { syntheticInstrument } from "./fixtures/market-instrument-registry.mjs";

const start = Date.parse("2026-12-18T00:00:00.000Z");
const at = minute => new Date(start + minute * 60_000).toISOString();
function row(category, venueStatus, minute, nativeInstrumentId = "FIXTUREUSDT") {
  const clock = at(minute);
  return { instrument: syntheticInstrument({ providerId: "bitget", venueId: "bitget", venueProductId: category,
    nativeInstrumentId, venueStatus, evidence: [{ kind: "catalog", publisher: "Bitget",
      sourceUrl: `https://api.bitget.com/api/v3/market/instruments?category=${category}&symbol=${nativeInstrumentId}`,
      recordId: category + ":" + nativeInstrumentId, observedAt: clock, providerTimestamp: clock, effectiveAt: null }],
  }) };
}
function catalog(instruments) {
  return { instruments, integrity: { SPOT: "clear", "USDT-FUTURES": "clear" },
    sourceStatus: { spot: "available", usdtFutures: "available", reality: "unavailable" } };
}
function storage(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE state (slot INTEGER PRIMARY KEY CHECK(slot=1), revision INTEGER NOT NULL, value TEXT NOT NULL)");
  const read = db.prepare("SELECT revision, value FROM state WHERE slot=1");
  const insert = db.prepare("INSERT INTO state VALUES(1,1,?) ON CONFLICT(slot) DO NOTHING");
  const update = db.prepare("UPDATE state SET revision=revision+1,value=? WHERE slot=1 AND revision=?");
  return {
    read() {
      const row = read.get();
      return row ? { revision: String(row.revision), value: JSON.parse(row.value) } : null;
    },
    compareAndSwap(expected, value) {
      const json = JSON.stringify(value);
      return (expected === null ? insert.run(json) : update.run(json, Number(expected))).changes === 1;
    },
  };
}
function scan(store, rows, minute) {
  return run({ enabled: true, store, loadCatalog: () => catalog(rows), now: () => Date.parse(at(minute)) });
}

test("default, false and truthy strings touch no dependency", async () => {
  const mustNotTouch = new Proxy({}, { get() { assert.fail("unexpected dependency read"); } });
  for (const enabled of [undefined, false, "true"]) {
    assert.deepEqual(await run({ enabled, store: mustNotTouch, loadCatalog: () => assert.fail() }), { status: "disabled" });
  }
});

test("baselines products independently and reports only committed post-baseline observations", async t => {
  const store = storage(t);
  const a = await scan(store, [row("SPOT", "online", 1)], 1);
  assert.equal(a.status, "committed");
  assert.deepEqual(a.report.baselinedNow, ["SPOT"]);
  assert.equal(a.report.changeCount, 0);
  const b = await scan(store, [row("SPOT", "offline", 2), row("USDT-FUTURES", "listed", 2)], 2);
  assert.equal(b.status, "committed");
  assert.deepEqual(b.report.baselinedNow, ["USDT-FUTURES"]);
  assert.equal(b.report.changeCount, 1);
  assert.equal(b.report.changes[0].status, "offline_or_maintenance");
  assert.equal(b.report.changes[0].delistingStatus, "unverified");
  assert.equal(b.report.confirmedDelistings, 0);
  assert.deepEqual(store.read().value.report, b.report);
  const c = await scan(store, [row("USDT-FUTURES", "online", 3)], 3);
  assert.equal(c.status, "committed");
  assert.deepEqual(c.report.baselinedNow, []);
  assert.deepEqual(c.report.changes.map(change => [change.category, change.kind]), [["USDT-FUTURES", "venue_status_changed"]]);
});

test("unknown status does not qualify a product baseline", async t => {
  const store = storage(t);
  const a = await scan(store, [row("SPOT", null, 1)], 1);
  assert.equal(a.status, "no_evidence");
  assert.equal(a.sources.SPOT, "invalid_evidence");
  assert.equal(store.read(), null);
  const b = await scan(store, [row("SPOT", "online", 1)], 1);
  assert.equal(b.status, "committed");
  assert.deepEqual(b.report.baselinedNow, ["SPOT"]);
  assert.equal(b.report.changeCount, 0);
});

test("replay, stale data, empty data, and malformed state cannot overwrite a baseline", async t => {
  const store = storage(t);
  await scan(store, [row("SPOT", "online", 2)], 2);
  const prior = store.read();
  for (const [rows, minute] of [[[row("SPOT", "offline", 2)], 2], [[row("SPOT", "offline", 3)], 40], [[], 3]]) {
    assert.equal((await scan(store, rows, minute)).status, "no_evidence");
    assert.deepEqual(store.read(), prior);
  }
  const malformed = { read: () => ({ revision: "", value: {} }), compareAndSwap: () => assert.fail() };
  assert.equal((await run({ enabled: true, store: malformed, loadCatalog: () => assert.fail() })).status, "invalid_state");
});

test("baseline markers require a backed known status in the same product before reading the feed", async t => {
  const store = storage(t);
  await scan(store, [row("SPOT", null, 1), row("USDT-FUTURES", "online", 1)], 1);
  const futureOnly = store.read();
  const falselyBaselined = structuredClone(futureOnly);
  falselyBaselined.value.baselined.SPOT = true;
  const missingMarker = structuredClone(futureOnly);
  delete missingMarker.value.baselined["USDT-FUTURES"];
  const unknownStatus = structuredClone(futureOnly);
  Object.values(unknownStatus.value.observation.lastGoodEntries)[0].instrument.venueStatus = null;
  for (const entry of [falselyBaselined, missingMarker, unknownStatus]) {
    let catalogCalls = 0, casCalls = 0;
    const result = await run({ enabled: true, store: { read: () => entry, compareAndSwap() { ++casCalls; } },
      loadCatalog() { ++catalogCalls; return catalog([row("SPOT", "online", 2)]); },
      now: () => Date.parse(at(2)) });
    assert.deepEqual(result, { status: "invalid_state" });
    assert.equal(catalogCalls, 0);
    assert.equal(casCalls, 0);
  }
  const next = await scan(store, [row("SPOT", "online", 2), row("USDT-FUTURES", "offline", 2)], 2);
  assert.equal(next.status, "committed");
  assert.deepEqual(next.report.baselinedNow, ["SPOT"]);
  assert.deepEqual(next.report.changes.map(change => change.category), ["USDT-FUTURES"]);
});

test("rejects spoofed provenance even when identity, scope, and status are otherwise valid", async t => {
  const store = storage(t);
  await scan(store, [row("SPOT", "online", 1), row("USDT-FUTURES", "online", 1)], 1);
  const tamper = [
    entry => { entry.instrument.venueStatus = "offline"; entry.instrument.evidence[0].sourceUrl = "https://example.test/not-bitget"; },
    entry => { entry.instrument.evidence[0].recordId = "SPOT:WRONGUSDT"; },
    entry => { entry.instrument.evidence[0].publisher = "Not Bitget"; },
    entry => { entry.instrument.evidence[0].observedAt = at(0); },
    entry => { entry.providerTimestamp = at(0); },
    entry => { entry.sourceUrl = "https://example.test/registry"; },
    entry => { entry.snapshotId = "bitget-catalog:SPOT:" + at(0); },
    entry => { entry.instrument.evidence.push({ ...entry.instrument.evidence[0] }); },
  ];
  for (const mutate of tamper) {
    const corrupt = store.read();
    const spot = Object.values(corrupt.value.observation.lastGoodEntries).find(entry => entry.instrument.venueProductId === "SPOT");
    mutate(spot);
    let catalogCalls = 0, casCalls = 0;
    const result = await run({ enabled: true, store: { read: () => corrupt, compareAndSwap() { ++casCalls; } },
      loadCatalog() { ++catalogCalls; return catalog([row("SPOT", "online", 2), row("USDT-FUTURES", "online", 2)]); },
      now: () => Date.parse(at(2)) });
    assert.deepEqual(result, { status: "invalid_state" });
    assert.equal(catalogCalls, 0);
    assert.equal(casCalls, 0);
  }
  const unchanged = await scan(store, [row("SPOT", "online", 2), row("USDT-FUTURES", "online", 2)], 2);
  assert.equal(unchanged.status, "committed");
  assert.equal(unchanged.report.changeCount, 0);
});

test("concurrent attempts against one revision yield a single committed baseline", async t => {
  const store = storage(t);
  let arrived = 0, open;
  const gate = new Promise(resolve => { open = resolve; });
  const launch = minute => run({ enabled: true, store, now: () => Date.parse(at(minute)), loadCatalog: async () => {
    if (++arrived === 2) open();
    await gate;
    return catalog([row("SPOT", "online", minute)]);
  } });
  const statuses = (await Promise.all([launch(2), launch(3)])).map(result => result.status).sort();
  assert.deepEqual(statuses, ["committed", "not_committed"]);
  assert.equal(store.read().revision, "1");
});

test("ambiguous write outcome does not return or replay candidate observations", async t => {
  const store = storage(t);
  await scan(store, [row("SPOT", "online", 1)], 1);
  const uncertain = { ...store, compareAndSwap(revision, value) {
    assert.equal(store.compareAndSwap(revision, value), true);
    throw new Error("transport interrupted after commit");
  } };
  assert.deepEqual(await scan(uncertain, [row("SPOT", "offline", 2)], 2), { status: "commit_unknown" });
  assert.equal(store.read().value.report.changeCount, 1);
  assert.equal((await scan(store, [row("SPOT", "offline", 2)], 2)).status, "no_evidence");
});

test("absence never generates an inferred transition", async t => {
  const store = storage(t);
  await scan(store, [row("SPOT", "online", 1)], 1);
  const r = await scan(store, [row("SPOT", "online", 2, "OTHERUSDT")], 2);
  assert.deepEqual(r.report.changes.map(change => [change.nativeSymbol, change.kind]), [["OTHERUSDT", "first_seen"]]);
  assert.equal(r.report.confirmedDelistings, 0);
});
