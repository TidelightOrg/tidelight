import test from "node:test";
import assert from "node:assert/strict";
import {
  getOkxInstrumentSnapshot,
  OKX_ABSENCE_MEANS_INACTIVE,
  OKX_ACTIVE_LISTING_STATUSES,
  OKX_INACTIVE_LISTING_STATUSES,
  OKX_PUBLIC_INSTRUMENTS_ENDPOINT,
  parseOkxInstrumentPayload,
} from "../lib/okx-instrument-catalog.ts";
import { applyMarketInstrumentSnapshot } from "../lib/market-instrument-registry.ts";
import { isMarketInstrumentDescriptorV1 } from "../lib/market-instrument-schema.ts";
import {
  syntheticOkxEnvelope,
  syntheticOkxSpotRow,
  syntheticOkxSwapRow,
} from "./fixtures/okx-instruments.mjs";

const now = Date.parse("2026-12-14T12:00:00.000Z");
const registryPolicy = {
  nowMs: now,
  activeStatuses: OKX_ACTIVE_LISTING_STATUSES,
  inactiveStatuses: OKX_INACTIVE_LISTING_STATUSES,
  absenceMeansInactive: OKX_ABSENCE_MEANS_INACTIVE,
};

function apply(previousEntries, snapshot, observedAt = snapshot.observedAt) {
  return applyMarketInstrumentSnapshot(previousEntries, snapshot, { ...registryPolicy, nowMs: Date.parse(observedAt) });
}

test("OKX public instruments map to the shared descriptor with exact product identity and unknown underlying", () => {
  const spot = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([syntheticOkxSpotRow]),
    productType: "SPOT",
    observedAtMs: now,
  });
  const [entry] = spot.instruments;
  assert.equal(spot.status, "available");
  assert.equal(spot.snapshot.providerTimestamp, null);
  assert.deepEqual(spot.snapshot.coverage, { providerId: "okx", venueId: "okx", venueProductId: "SPOT" });
  assert.equal(entry.instrument.providerId, "okx");
  assert.equal(entry.instrument.venueId, "okx");
  assert.equal(entry.instrument.venueProductId, "SPOT");
  assert.equal(entry.instrument.nativeInstrumentId, "ZXQ-USD");
  assert.equal(entry.instrument.instrumentType, "unknown");
  assert.equal(entry.instrument.underlying, null);
  assert.equal(entry.instrument.quoteCurrency, "USD");
  assert.equal(entry.instrument.baseUnit, "ZXQ");
  assert.equal(entry.instrument.priceUnit, "USD");
  assert.equal(entry.instrument.venueStatus, "live");
  assert.equal(entry.instrument.evidence[0].providerTimestamp, null);
  assert.equal(entry.instrument.evidence[0].observedAt, spot.observedAt);
  assert.equal(entry.sourceRecord.rawProviderRecord.unknownProviderField.retained, true);
  assert.equal(isMarketInstrumentDescriptorV1(entry.instrument), true);

  const swap = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([syntheticOkxSwapRow]),
    productType: "SWAP",
    observedAtMs: now,
  });
  assert.notEqual(swap.instruments[0].instrument.id, entry.instrument.id);
  assert.equal(swap.instruments[0].instrument.venueProductId, "SWAP");
  assert.equal(swap.instruments[0].instrument.instrumentType, "unknown");
  assert.equal(swap.instruments[0].instrument.underlying, null);
  assert.equal(swap.instruments[0].sourceRecord.ctType, "linear");
  assert.equal(swap.instruments[0].sourceRecord.ctVal, "1");
});

test("only OKX live rows are verified active; unknown statuses remain unknown", () => {
  const live = parseOkxInstrumentPayload({ payload: syntheticOkxEnvelope([syntheticOkxSpotRow]), productType: "SPOT", observedAtMs: now });
  const active = apply({}, live.snapshot);
  const liveId = live.instruments[0].instrument.id;
  assert.equal(active.entries[liveId].listingStatus, "active");
  assert.equal(active.entries[liveId].verificationStatus, "verified");

  const suspended = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([{ ...syntheticOkxSpotRow, state: "suspend" }]),
    productType: "SPOT",
    observedAtMs: now,
  });
  const unknown = apply({}, suspended.snapshot);
  assert.equal(unknown.entries[liveId].listingStatus, "unknown");
  assert.equal(unknown.entries[liveId].verificationStatus, "unknown");
  assert.equal(unknown.entries[liveId].reason, "unrecognized_venue_status");
});

test("a live catalog row verifies venue listing only, not product or account eligibility", () => {
  const catalog = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([syntheticOkxSwapRow]),
    productType: "SWAP",
    observedAtMs: now,
  });
  const result = apply({}, catalog.snapshot);
  const entry = result.entries[catalog.instruments[0].instrument.id];

  assert.equal(entry.instrument.nativeInstrumentId, syntheticOkxSwapRow.instId);
  assert.equal(entry.instrument.venueStatus, "live");
  assert.equal(entry.listingStatus, "active");
  assert.equal(entry.verificationStatus, "verified");
  assert.equal(entry.instrument.instrumentType, "unknown");
  assert.equal(entry.instrument.underlying, null);
  assert.equal("accountEligibility" in entry, false);
  assert.equal("regionEligibility" in entry, false);
});

test("OKX complete snapshot absence is missing, while empty, partial and failed reads cannot delist", () => {
  const otherSpotRow = { ...syntheticOkxSpotRow, instId: "OTHER-USD", baseCcy: "OTHER" };
  const first = parseOkxInstrumentPayload({ payload: syntheticOkxEnvelope([syntheticOkxSpotRow, otherSpotRow]), productType: "SPOT", observedAtMs: now });
  const active = apply({}, first.snapshot).entries;
  const empty = parseOkxInstrumentPayload({ payload: syntheticOkxEnvelope([]), productType: "SPOT", observedAtMs: now + 1000 });
  assert.equal(empty.snapshot.outcome, "empty");
  assert.equal(apply(active, empty.snapshot, new Date(now + 1000).toISOString()).entries[first.instruments[0].instrument.id].listingStatus, "unknown");

  const completeMissing = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([otherSpotRow]),
    productType: "SPOT",
    observedAtMs: now + 1500,
  });
  const missingResult = apply(active, completeMissing.snapshot, new Date(now + 1500).toISOString());
  assert.equal(missingResult.entries[first.instruments[0].instrument.id].listingStatus, "missing");
  assert.equal(missingResult.entries[first.instruments[0].instrument.id].lastVerifiedStatus, "active");
  assert.equal(missingResult.changes.some(change => change.type === "delisted"), false);

  const partial = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([syntheticOkxSpotRow, { instId: "BROKEN", instType: "SWAP" }]),
    productType: "SPOT",
    observedAtMs: now + 2000,
  });
  assert.equal(partial.status, "partial");
  assert.equal(partial.rejectedRowCount, 1);
  const partialResult = apply(active, partial.snapshot, new Date(now + 2000).toISOString());
  assert.equal(partialResult.entries[first.instruments[0].instrument.id].listingStatus, "active");
  assert.equal(partialResult.entries[first.instruments[1].instrument.id].listingStatus, "unknown");
  assert.equal(partialResult.entries[first.instruments[1].instrument.id].lastVerifiedStatus, "active");
  assert.equal(partialResult.changes.some(change => change.type === "delisted"), false);

  const failure = parseOkxInstrumentPayload({
    payload: { code: "50013", msg: "busy", data: [] },
    productType: "SPOT",
    observedAtMs: now + 3000,
  });
  assert.equal(failure.snapshot.outcome, "unavailable");
  const unavailable = apply(active, failure.snapshot, new Date(now + 3000).toISOString());
  assert.equal(unavailable.entries[first.instruments[0].instrument.id].listingStatus, "unknown");
  assert.equal(unavailable.entries[first.instruments[0].instrument.id].lastVerifiedStatus, "active");
  assert.equal(unavailable.changes.some(change => change.type === "delisted"), false);
});

test("duplicate identities merge only with matching currency; conflicts stay unknown and products stay separate", () => {
  const duplicate = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([syntheticOkxSpotRow, { ...syntheticOkxSpotRow, extraEvidence: "same identity" }]),
    productType: "SPOT",
    observedAtMs: now,
  });
  const deduped = apply({}, duplicate.snapshot);
  assert.equal(deduped.audit.duplicateCount, 1);
  assert.equal(deduped.audit.conflictCount, 0);
  assert.ok(deduped.changes.some(change => change.type === "duplicate_identity_merged"));

  const mismatch = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([
      syntheticOkxSpotRow,
      { ...syntheticOkxSpotRow, quoteCcy: "USDT" },
    ]),
    productType: "SPOT",
    observedAtMs: now,
  });
  const conflicted = apply({}, mismatch.snapshot);
  assert.equal(conflicted.audit.conflictCount, 1);
  assert.equal(conflicted.entries[duplicate.instruments[0].instrument.id], undefined);
  assert.ok(conflicted.changes.some(change => change.type === "identity_conflict" && change.reason === "quote currency mismatch"));

  const otherProduct = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([{ ...syntheticOkxSpotRow, instType: "SWAP" }]),
    productType: "SWAP",
    observedAtMs: now,
  });
  assert.notEqual(duplicate.instruments[0].instrument.id, otherProduct.instruments[0].instrument.id);
});

test("OKX snapshot IDs are content-based, independent of row order", () => {
  const a = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([syntheticOkxSpotRow, { ...syntheticOkxSpotRow, instId: "OTHER-USD", baseCcy: "OTHER" }]),
    productType: "SPOT",
    observedAtMs: now,
  });
  const b = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([{ ...syntheticOkxSpotRow, instId: "OTHER-USD", baseCcy: "OTHER" }, syntheticOkxSpotRow]),
    productType: "SPOT",
    observedAtMs: now + 60_000,
  });
  assert.equal(a.snapshot.snapshotId, b.snapshot.snapshotId);
});

test("OKX public adapter fails closed for rate limits, outages, bad JSON and malformed rows", async () => {
  const base = { productType: "SPOT", now: () => now };
  const rateLimited = await getOkxInstrumentSnapshot({ ...base, fetcher: async () => new Response("{}", { status: 429 }) });
  assert.equal(rateLimited.snapshot.outcome, "rate_limited");
  const apiRateLimited = await getOkxInstrumentSnapshot({ ...base, fetcher: async () => Response.json({ code: "50011", data: [] }) });
  assert.equal(apiRateLimited.snapshot.outcome, "rate_limited");
  const outage = await getOkxInstrumentSnapshot({ ...base, fetcher: async () => new Response("", { status: 503 }) });
  assert.equal(outage.snapshot.outcome, "unavailable");
  const badJson = await getOkxInstrumentSnapshot({ ...base, fetcher: async () => new Response("not json") });
  assert.equal(badJson.snapshot.outcome, "unavailable");
  const network = await getOkxInstrumentSnapshot({ ...base, fetcher: async () => { throw new Error("network unavailable"); } });
  assert.equal(network.snapshot.outcome, "unavailable");

  const malformed = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([{ ...syntheticOkxSpotRow, state: null }]),
    productType: "SPOT",
    observedAtMs: now,
  });
  assert.equal(malformed.snapshot.outcome, "partial");
  assert.equal(malformed.instruments.length, 0);
});

test("malformed native identities are rejected without discarding valid catalog rows", () => {
  const malformedIdentity = parseOkxInstrumentPayload({
    payload: syntheticOkxEnvelope([
      syntheticOkxSpotRow,
      { ...syntheticOkxSpotRow, instId: `BROKEN-${String.fromCharCode(0xd800)}` },
    ]),
    productType: "SPOT",
    observedAtMs: now,
  });
  assert.equal(malformedIdentity.status, "partial");
  assert.equal(malformedIdentity.snapshot.outcome, "partial");
  assert.equal(malformedIdentity.rejectedRowCount, 1);
  assert.equal(malformedIdentity.instruments.length, 1);
  assert.equal(malformedIdentity.instruments[0].instrument.nativeInstrumentId, syntheticOkxSpotRow.instId);
});

test("OKX adapter makes a no-store public request to the documented official endpoint", async () => {
  let request;
  await getOkxInstrumentSnapshot({
    productType: "SPOT",
    now: () => now,
    fetcher: async (url, options) => {
      request = { url: String(url), options };
      return Response.json(syntheticOkxEnvelope([syntheticOkxSpotRow]));
    },
  });
  const url = new URL(request.url);
  assert.equal(url.origin + url.pathname, OKX_PUBLIC_INSTRUMENTS_ENDPOINT);
  assert.equal(url.searchParams.get("instType"), "SPOT");
  assert.equal(request.options.cache, "no-store");
  assert.equal(request.options.headers.Accept, "application/json");
});
