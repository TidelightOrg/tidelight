import assert from "node:assert/strict";
import test from "node:test";
import { getBitgetCatalogObservation, getBitgetInstrumentCatalog, resetBitgetInstrumentCatalogCache } from "../lib/bitget-instrument-catalog.ts";
import { applyBitgetCatalogObservation } from "../lib/bitget-listing-observations.ts";
import { syntheticInstrument } from "./fixtures/market-instrument-registry.mjs";

const start = Date.parse("2026-12-17T00:00:00.000Z");
const time = minutes => new Date(start + minutes * 60_000).toISOString();
const record = (symbol, category, rowStatus, localMinute, providerMinute = localMinute) => ({
  instrument: syntheticInstrument({
    providerId: "bitget", venueId: "bitget", venueProductId: category, nativeInstrumentId: symbol, venueStatus: rowStatus,
    evidence: [{ kind: "catalog", publisher: "Bitget", sourceUrl: `https://api.bitget.com/api/v3/market/instruments?category=${category}&symbol=${symbol}`,
      recordId: `${category}:${symbol}`, observedAt: time(localMinute), providerTimestamp: time(providerMinute), effectiveAt: null }],
  }),
});
function catalog(records, spot = "available", usdtFutures = "available") {
  return { observedAt: time(9), providerTimestamp: time(9), sourceStatus: { spot, usdtFutures, reality: "stale" }, instruments: records, integrity: { SPOT: "clear", "USDT-FUTURES": "clear" } };
}
function apply(previous, records, minute, spot, futures) {
  return applyBitgetCatalogObservation(previous, catalog(records, spot, futures), Date.parse(time(minute)));
}

test("scheduled listing, trading open and offline can be observed without asserting a delisting", () => {
  const symbol = "RNVDAUSDT", category = "SPOT";
  const once = apply(null, [record(symbol, category, "listed", 0)], 0);
  const live = apply(once.state, [record(symbol, category, "online", 2)], 2);
  const offline = apply(live.state, [record(symbol, category, "offline", 4)], 4);
  const back = apply(offline.state, [record(symbol, category, "online", 6)], 6);
  assert.deepEqual([once.events[0].status, live.events[0].status, offline.events[0].status, back.events[0].status],
    ["listed_not_open", "online", "offline_or_maintenance", "online"]);
  assert.deepEqual([once.events[0].kind, live.events[0].kind, offline.events[0].kind, back.events[0].kind],
    ["first_seen", "venue_status_changed", "venue_status_changed", "venue_status_changed"]);
  assert.ok([once, live, offline, back].every(item => item.events.every(event => event.delistingStatus === "unverified")));
  const key = offline.events[0].instrumentId;
  assert.notEqual(offline.state.lastGoodEntries[key].listingStatus, "inactive");
  assert.equal(offline.state.lastGoodEntries[key].lastVerifiedStatus, "active");
});

test("the same native symbol's spot and perpetual statuses use separate source clocks", () => {
  const rows = [record("EXAMPLEUSDT", "SPOT", "online", 2, 1), record("EXAMPLEUSDT", "USDT-FUTURES", "limit_open", 5, 4)];
  rows[0].instrument.evidence.push({ kind: "reference", publisher: "Bitget", sourceUrl: "https://api.bitget.com/api/v3/reality/market/stock-info",
    recordId: "other-clock", observedAt: time(8), providerTimestamp: time(7), effectiveAt: null });
  const result = apply(null, rows, 5);
  assert.equal(result.events.length, 2);
  assert.notEqual(result.events[0].instrumentId, result.events[1].instrumentId);
  assert.equal(result.events.find(x => x.category === "SPOT").providerTimestamp, time(1));
  assert.equal(result.events.find(x => x.category === "USDT-FUTURES").providerTimestamp, time(4));
  assert.equal(result.events.find(x => x.category === "USDT-FUTURES").status, "opening_restricted");
});

test("mismatched category evidence, mixed scan clocks, and noncanonical time cannot become current evidence", () => {
  const mislabeled = record("RNVDAUSDT", "SPOT", "online", 1);
  mislabeled.instrument.evidence[0].sourceUrl = mislabeled.instrument.evidence[0].sourceUrl.replace("category=SPOT", "category=USDT-FUTURES");
  const rolledOver = record("RNVDAUSDT", "SPOT", "online", 1);
  rolledOver.instrument.evidence[0].providerTimestamp = "2026-02-30T00:00:00.000Z";
  const outcomes = [[mislabeled], [rolledOver], [record("RNVDAUSDT", "SPOT", "online", 1), record("RAAPLUSDT", "SPOT", "online", 2)]]
    .map(rows => apply(null, rows, 3));
  for (const outcome of outcomes) {
    assert.equal(outcome.sources.SPOT, "invalid_evidence");
    assert.equal(outcome.events.length, 0);
  }
});

test("missing rows, stale feed and replayed clocks do not create new evidence", () => {
  const once = apply(null, [record("RNVDAUSDT", "SPOT", "online", 2)], 2);
  const absent = apply(once.state, [record("RAAPLUSDT", "SPOT", "online", 4)], 4);
  assert.equal(absent.events.some(x => x.nativeSymbol === "RNVDAUSDT"), false);
  assert.deepEqual(absent.state.lastGoodEntries[once.events[0].instrumentId], once.state.lastGoodEntries[once.events[0].instrumentId]);
  const rateLimited = apply(absent.state, [record("RNVDAUSDT", "SPOT", "offline", 5)], 5, "rate_limited");
  assert.equal(rateLimited.sources.SPOT, "rate_limited");
  assert.equal(rateLimited.events.length, 0);
  const replay = apply(absent.state, [record("UNDISCOVEREDUSDT", "SPOT", "offline", 7, 4)], 7);
  assert.equal(replay.sources.SPOT, "out_of_order");
  assert.equal(replay.events.length, 0);
  const old = apply(once.state, [record("RNVDAUSDT", "SPOT", "offline", 5)], 36);
  assert.equal(old.sources.SPOT, "stale");
  assert.equal(old.events.length, 0);
});

test("contradictory current same-identity statuses are quarantined by the shared registry", () => {
  const previous = apply(null, [record("RNVDAUSDT", "SPOT", "online", 1)], 1);
  const conflicted = apply(previous.state, [record("RNVDAUSDT", "SPOT", "offline", 2), record("RNVDAUSDT", "SPOT", "online", 2)], 2);
  assert.equal(conflicted.events.length, 0);
  assert.equal(conflicted.sources.SPOT, "identity_conflict");
});

test("an unrecognized status cannot erase the prior backed status or generate a false recovery", () => {
  const initial = apply(null, [record("RNVDAUSDT", "SPOT", "online", 0)], 0);
  const missingStatus = apply(initial.state, [record("RNVDAUSDT", "SPOT", null, 1)], 1);
  assert.equal(missingStatus.events.length, 0);
  const same = apply(missingStatus.state, [record("RNVDAUSDT", "SPOT", "online", 2)], 2);
  assert.equal(same.events.length, 0);
  const changed = apply(missingStatus.state, [record("RNVDAUSDT", "SPOT", "offline", 2)], 2);
  assert.equal(changed.events[0].previousStatus, "online");
  assert.equal(changed.events[0].status, "offline_or_maintenance");
});

test("provider skew tolerance does not allow a future local observation", () => {
  const invalid = apply(null, [record("RNVDAUSDT", "SPOT", "online", 3, 3)], 0);
  assert.equal(invalid.sources.SPOT, "invalid_evidence");
  assert.equal(invalid.events.length, 0);
  const providerSkew = apply(null, [record("RNVDAUSDT", "SPOT", "online", 0, 1)], 0);
  assert.equal(providerSkew.sources.SPOT, "available");
  assert.equal(providerSkew.events.length, 1);
});

test("upstream hidden Bitget conflicts and category mismatch quarantine only the affected product clock", async () => {
  resetBitgetInstrumentCatalogCache();
  const raw = (category, symbol, status = "online") => ({
    category, symbol, baseCoin: symbol.slice(0, -4), quoteCoin: "USDT",
    instrumentType: "stock", symbolType: "stock", marketRegion: "US", isReality: "no", type: "perpetual", status,
  });
  let conflict = true, mixed = false, stamp = Date.parse(time(2));
  const fetcher = async url => {
    let rows;
    if (url.includes("category=SPOT")) {
      rows = [raw("SPOT", "AAAUSDT"), raw("SPOT", "BBBUSDT")];
      if (conflict) rows.push(raw("SPOT", "AAAUSDT", "offline"));
      if (mixed) rows.push(raw("USDT-FUTURES", "FUTURE_IN_SPOTUSDT"));
    } else if (url.includes("category=USDT-FUTURES")) {
      rows = [raw("USDT-FUTURES", "NVDAUSDT")];
    } else {
      rows = [{ symbol: "OTHERUSDT", code: "OTHER" }, { symbol: "OTHERUSDT", code: "CONFLICT" }];
    }
    return Response.json({ code: "00000", requestTime: stamp, data: rows });
  };
  const options = { fetcher, now: () => stamp, forceRefresh: true };
  const existing = await getBitgetInstrumentCatalog(options);
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(existing)), "integrity"), false);
  assert.equal(existing.sourceStatus.spot, "available");
  assert.equal(existing.instruments.some(row => row.instrument.nativeInstrumentId === "AAAUSDT"), false);
  const wrongBoundary = applyBitgetCatalogObservation(null, existing, stamp);
  assert.equal(wrongBoundary.sources.SPOT, "invalid_evidence");
  assert.equal(wrongBoundary.sources["USDT-FUTURES"], "invalid_evidence");
  assert.equal(wrongBoundary.events.length, 0);
  const one = applyBitgetCatalogObservation(null, await getBitgetCatalogObservation(options), stamp);
  assert.equal(one.sources.SPOT, "identity_conflict");
  assert.equal(one.sources["USDT-FUTURES"], "available");
  assert.equal(one.state.clocks.SPOT, undefined);
  assert.deepEqual(one.events.map(event => event.nativeSymbol), ["NVDAUSDT"]);

  conflict = false;
  const fixed = applyBitgetCatalogObservation(one.state, await getBitgetCatalogObservation(options), stamp);
  assert.equal(fixed.sources.SPOT, "available");
  assert.deepEqual(fixed.events.map(event => event.nativeSymbol), ["AAAUSDT", "BBBUSDT"]);

  stamp = Date.parse(time(4));
  mixed = true;
  const misdirected = applyBitgetCatalogObservation(fixed.state, await getBitgetCatalogObservation(options), stamp);
  assert.equal(misdirected.sources.SPOT, "invalid_evidence");
  assert.equal(misdirected.sources["USDT-FUTURES"], "available");
  assert.deepEqual(misdirected.state.clocks.SPOT, fixed.state.clocks.SPOT);
  resetBitgetInstrumentCatalogCache();
});

test("delayed evaluation cannot expand provider skew or poison the spot watermark", () => {
  const baseline = apply(null, [record("RNVDAUSDT", "SPOT", "listed", 0)], 0);
  const affected = apply(baseline.state, [
    record("RNVDAUSDT", "SPOT", "offline", 1, 7),
    record("NVDAUSDT", "USDT-FUTURES", "online", 2),
  ], 12);
  assert.equal(affected.sources.SPOT, "invalid_evidence");
  assert.equal(affected.sources["USDT-FUTURES"], "available");
  assert.deepEqual(affected.state.clocks.SPOT, baseline.state.clocks.SPOT);
  assert.equal(affected.events.some(event => event.category === "SPOT"), false);
  const recovery = apply(affected.state, [record("RNVDAUSDT", "SPOT", "online", 3, 8)], 12);
  assert.equal(recovery.events[0]?.status, "online");
  assert.equal(recovery.events[0]?.previousStatus, "listed_not_open");
});

test("an unrecognized-only scan does not commit a clock ahead of supported status evidence", () => {
  const known = record("RNVDAUSDT", "SPOT", "online", 1);
  const base = apply(null, [known], 1);
  const unknown = record("RNVDAUSDT", "SPOT", "unrecognized_state", 4);
  const rejected = apply(base.state, [unknown, record("EXAMPLEUSDT", "USDT-FUTURES", "online", 4)], 4);
  assert.equal(rejected.sources.SPOT, "invalid_evidence");
  assert.deepEqual(rejected.state.clocks.SPOT, base.state.clocks.SPOT);
  assert.equal(rejected.sources["USDT-FUTURES"], "available");
  const corrected = apply(rejected.state, [record("RNVDAUSDT", "SPOT", "offline", 4)], 4);
  assert.equal(corrected.sources.SPOT, "available");
  assert.equal(corrected.events[0]?.status, "offline_or_maintenance");
  const mixed = apply(corrected.state, [record("RNVDAUSDT", "SPOT", "online", 5), record("EXAMPLEUSDT", "SPOT", "unrecognized_state", 5)], 5);
  assert.equal(mixed.sources.SPOT, "available");
  assert.deepEqual(mixed.events.map(event => event.nativeSymbol), ["RNVDAUSDT"]);
});
