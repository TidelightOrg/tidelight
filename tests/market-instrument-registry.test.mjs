import test from "node:test";
import assert from "node:assert/strict";
import {
  applyMarketInstrumentSnapshot,
  dedupeMarketInstrumentDescriptors,
} from "../lib/market-instrument-registry.ts";
import {
  marketInstrumentRegistryFixtures as fixtures,
  syntheticInstrument,
  syntheticSnapshot,
} from "./fixtures/market-instrument-registry.mjs";

const initialNow = Date.parse("2026-12-14T12:00:00.000Z");
const options = { nowMs: initialNow, activeStatuses: ["online"], inactiveStatuses: ["offline", "delisted"] };
const instrumentId = syntheticInstrument().id;

function apply(previous, snapshot, overrides = {}) {
  return applyMarketInstrumentSnapshot(previous, snapshot, { ...options, nowMs: Date.parse(snapshot.observedAt), ...overrides });
}

test("complete snapshot absence is recorded as missing and a fresh online row reappears", () => {
  const first = apply({}, fixtures.missingThenReappearing.initial);
  assert.equal(first.entries[instrumentId].listingStatus, "active");
  assert.equal(first.entries[instrumentId].verificationStatus, "verified");
  assert.equal(first.entries[instrumentId].providerFreshness, "unknown");
  assert.equal(first.entries[instrumentId].instrument.baseUnit, null);
  assert.equal(first.entries[instrumentId].instrument.priceUnit, null);

  const missing = apply(first.entries, fixtures.missingThenReappearing.missing);
  assert.equal(missing.entries[instrumentId].listingStatus, "missing");
  assert.equal(missing.entries[instrumentId].verificationStatus, "verified");
  assert.equal(missing.entries[instrumentId].lastVerifiedStatus, "active");
  assert.equal(missing.entries[instrumentId].reason, "absent_from_complete_snapshot");
  assert.equal(missing.changes.some(item => item.type === "delisted"), false);

  const reappeared = apply(missing.entries, fixtures.missingThenReappearing.reappeared);
  assert.equal(reappeared.entries[instrumentId].listingStatus, "active");
  assert.ok(reappeared.changes.some(item => item.type === "reappeared" && item.instrumentId === instrumentId));
});

test("partial, stale, rate-limited, and unavailable snapshots never confirm absence as inactive", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  for (const [key, snapshot] of Object.entries(fixtures.incomplete)) {
    const result = apply(active, snapshot);
    const entry = result.entries[instrumentId];
    assert.equal(entry.listingStatus, "unknown", key);
    assert.equal(entry.verificationStatus, "unknown", key);
    assert.equal(entry.lastVerifiedStatus, "active", key);
    assert.notEqual(entry.listingStatus, "inactive", key);
    assert.equal(result.changes.some(item => item.type === "delisted"), false, key);
  }
  assert.equal(apply(active, fixtures.incomplete.empty).entries[instrumentId].reason, "empty_snapshot");
  assert.equal(apply(active, fixtures.incomplete.partial).entries[instrumentId].reason, "partial_response");
  assert.equal(apply(active, fixtures.incomplete.stale).entries[instrumentId].freshness, "stale");
  assert.equal(apply(active, fixtures.incomplete.rateLimited).entries[instrumentId].reason, "rate_limited");
  assert.equal(apply(active, fixtures.incomplete.unavailable).entries[instrumentId].reason, "provider_unavailable");
});

test("a fresh row in a partial snapshot is verifiable while omitted identities stay unknown", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  const snapshot = syntheticSnapshot({
    snapshotId: "partial-with-one-row",
    outcome: "partial",
    instruments: [syntheticInstrument()],
  });
  const result = apply(active, snapshot);
  assert.equal(result.entries[instrumentId].listingStatus, "active");
  assert.equal(result.entries[instrumentId].verificationStatus, "verified");
  assert.equal(result.entries[fixtures.missingThenReappearing.initial.instruments[1].id].listingStatus, "unknown");
  assert.equal(result.entries[fixtures.missingThenReappearing.initial.instruments[1].id].reason, "partial_response");
});

test("an explicit inactive provider status creates an auditable delisting transition", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  const inactiveSnapshot = syntheticSnapshot({
    snapshotId: "explicit-offline",
    observedAt: "2026-12-14T12:05:00.000Z",
    providerTimestamp: "2026-12-14T12:05:00.000Z",
    instruments: [syntheticInstrument({ venueStatus: "offline" })],
  });
  const result = apply(active, inactiveSnapshot);
  assert.equal(result.entries[instrumentId].listingStatus, "inactive");
  assert.equal(result.entries[instrumentId].lastVerifiedStatus, "inactive");
  assert.ok(result.changes.some(item => item.type === "delisted" && item.fromStatus === "active" && item.toStatus === "inactive"));
  const activeAgain = apply(result.entries, syntheticSnapshot({
    snapshotId: "active-again",
    observedAt: "2026-12-14T12:10:00.000Z",
    providerTimestamp: "2026-12-14T12:10:00.000Z",
  }));
  assert.ok(activeAgain.changes.some(item => item.type === "reappeared" && item.instrumentId === instrumentId));
});

test("complete-snapshot absence only means inactive when the provider policy opts in", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  const inferred = apply(active, fixtures.missingThenReappearing.missing, { absenceMeansInactive: true });
  assert.equal(inferred.entries[instrumentId].listingStatus, "inactive");
  assert.equal(inferred.entries[instrumentId].verificationStatus, "verified");
  assert.ok(inferred.changes.some(item => item.type === "delisted" && item.reason === "absent_from_complete_snapshot"));
});

test("duplicate product identities merge provenance once and retain an audit event", () => {
  const deduped = dedupeMarketInstrumentDescriptors(fixtures.duplicateIdentity);
  assert.equal(deduped.instruments.length, 1);
  assert.deepEqual(deduped.duplicates, [{ instrumentId, count: 2 }]);
  assert.equal(deduped.conflicts.length, 0);
  assert.equal(deduped.instruments[0].evidence.length, 2);

  const snapshot = syntheticSnapshot({ instruments: fixtures.duplicateIdentity });
  const result = apply({}, snapshot);
  assert.equal(Object.keys(result.entries).length, 1);
  assert.equal(result.audit.duplicateCount, 1);
  assert.ok(result.changes.some(item => item.type === "duplicate_identity_merged"));
  const repeated = apply(result.entries, snapshot);
  assert.equal(
    repeated.changes.find(item => item.type === "duplicate_identity_merged").id,
    result.changes.find(item => item.type === "duplicate_identity_merged").id,
  );
});

test("venue product and exact native symbol namespace identities without collapsing products", () => {
  const [spot, perpetual] = fixtures.productMismatch;
  assert.notEqual(spot.id, perpetual.id);
  const result = apply({}, syntheticSnapshot({ instruments: fixtures.productMismatch }));
  assert.equal(Object.keys(result.entries).length, 2);
  assert.equal(result.audit.conflictCount, 0);
  assert.equal(result.entries[spot.id].instrument.quoteCurrency, "USD");
  assert.equal(result.entries[perpetual.id].instrument.quoteCurrency, "USDT");

  const upper = syntheticInstrument({ nativeInstrumentId: "NVDA" });
  const lower = syntheticInstrument({ nativeInstrumentId: "nvda" });
  assert.notEqual(upper.id, lower.id);
});

test("currency conflicts for one identity fail closed without erasing its last verified state", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  const snapshot = syntheticSnapshot({ snapshotId: "currency-conflict", instruments: fixtures.currencyMismatch });
  const result = apply(active, snapshot);
  assert.equal(result.audit.conflictCount, 1);
  assert.equal(result.entries[instrumentId].listingStatus, "unknown");
  assert.equal(result.entries[instrumentId].reason, "identity_conflict");
  assert.equal(result.entries[instrumentId].lastVerifiedStatus, "active");
  assert.ok(result.changes.some(item => item.type === "identity_conflict" && item.reason === "quote currency mismatch"));
});

test("invalid rows prevent a complete snapshot from proving absence", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  const snapshot = syntheticSnapshot({ snapshotId: "invalid-row", instruments: [{}] });
  const result = apply(active, snapshot);
  assert.equal(result.audit.invalidCount, 1);
  assert.equal(result.entries[instrumentId].listingStatus, "unknown");
  assert.equal(result.entries[instrumentId].reason, "invalid_instrument_records");
  assert.equal(result.entries[instrumentId].lastVerifiedStatus, "active");
});

test("source and observation clocks stay separate when provider timestamps are absent", () => {
  const result = apply({}, syntheticSnapshot({ providerTimestamp: null }));
  const entry = result.entries[instrumentId];
  assert.equal(entry.observedAt, "2026-12-14T12:00:00.000Z");
  assert.equal(entry.providerTimestamp, null);
  assert.equal(entry.freshness, "fresh");
  assert.equal(entry.providerFreshness, "unknown");
});

test("invalid calendar dates do not verify registry rows", () => {
  const snapshot = syntheticSnapshot({ observedAt: "2026-02-31T12:00:00.000Z" });
  const result = apply({}, snapshot);
  assert.equal(result.audit.freshness, "unknown");
  assert.equal(result.audit.invalidCount, 1);
  assert.equal(Object.keys(result.entries).length, 0);
  assert.equal(result.changes[0].type, "invalid_snapshot");
});

test("invalid snapshots clear current verification while preserving the last verified state", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  const invalid = syntheticSnapshot({ snapshotId: "invalid-observation-date", observedAt: "2026-02-31T12:00:00.000Z" });
  const result = apply(active, invalid);
  const entry = result.entries[instrumentId];
  assert.equal(entry.listingStatus, "unknown");
  assert.equal(entry.verificationStatus, "unknown");
  assert.equal(entry.freshness, "unknown");
  assert.equal(entry.lastVerifiedStatus, "active");
  assert.equal(entry.lastVerifiedAt, fixtures.missingThenReappearing.initial.observedAt);
  assert.ok(result.changes.some(item => item.type === "verification_lost" && item.reason === "invalid_snapshot"));
});

test("future-dated snapshots cannot poison ordering clocks for later valid updates", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  const futureSnapshot = syntheticSnapshot({
    snapshotId: "future-observation",
    observedAt: "2027-12-14T12:01:00.000Z",
    providerTimestamp: "2027-12-14T12:01:00.000Z",
    instruments: [syntheticInstrument({ venueStatus: "offline" })],
  });
  const future = applyMarketInstrumentSnapshot(active, futureSnapshot, {
    ...options,
    nowMs: Date.parse("2026-12-14T12:01:00.000Z"),
  });
  assert.equal(future.entries[instrumentId].listingStatus, "unknown");
  assert.equal(future.entries[instrumentId].reason, "invalid_snapshot_time");
  assert.equal(future.entries[instrumentId].observedAt, fixtures.missingThenReappearing.initial.observedAt);
  assert.equal(future.entries[instrumentId].providerTimestamp, null);

  const validInactive = syntheticSnapshot({
    snapshotId: "valid-inactive-after-future",
    observedAt: "2026-12-14T12:02:00.000Z",
    providerTimestamp: "2026-12-14T12:02:00.000Z",
    instruments: [syntheticInstrument({ venueStatus: "offline" })],
  });
  const recovered = applyMarketInstrumentSnapshot(future.entries, validInactive, {
    ...options,
    nowMs: Date.parse(validInactive.observedAt),
  });
  assert.equal(recovered.entries[instrumentId].listingStatus, "inactive");
  assert.ok(recovered.changes.some(item => item.type === "delisted" && item.instrumentId === instrumentId));
  assert.equal(recovered.changes.some(item => item.type === "out_of_order_snapshot_ignored"), false);
});

test("future provider timestamps cannot poison ordering clocks with a valid observation time", () => {
  const active = apply({}, fixtures.missingThenReappearing.initial).entries;
  const futureProviderSnapshot = syntheticSnapshot({
    snapshotId: "future-provider-timestamp",
    observedAt: "2026-12-14T12:01:00.000Z",
    providerTimestamp: "2027-12-14T12:01:00.000Z",
    instruments: [syntheticInstrument({ venueStatus: "offline" })],
  });
  const future = applyMarketInstrumentSnapshot(active, futureProviderSnapshot, {
    ...options,
    nowMs: Date.parse("2026-12-14T12:01:00.000Z"),
  });
  assert.equal(future.entries[instrumentId].listingStatus, "unknown");
  assert.equal(future.entries[instrumentId].reason, "invalid_provider_timestamp");
  assert.equal(future.entries[instrumentId].observedAt, fixtures.missingThenReappearing.initial.observedAt);
  assert.equal(future.entries[instrumentId].providerTimestamp, null);

  const validInactive = syntheticSnapshot({
    snapshotId: "valid-inactive-after-future-provider",
    observedAt: "2026-12-14T12:02:00.000Z",
    providerTimestamp: "2026-12-14T12:02:00.000Z",
    instruments: [syntheticInstrument({ venueStatus: "offline" })],
  });
  const recovered = applyMarketInstrumentSnapshot(future.entries, validInactive, {
    ...options,
    nowMs: Date.parse(validInactive.observedAt),
  });
  assert.equal(recovered.entries[instrumentId].listingStatus, "inactive");
  assert.ok(recovered.changes.some(item => item.type === "delisted" && item.instrumentId === instrumentId));
  assert.equal(recovered.changes.some(item => item.type === "out_of_order_snapshot_ignored"), false);
});

test("snapshot omissions and outages stay within the source and declared product coverage", () => {
  const spot = syntheticInstrument({ venueProductId: "SPOT", nativeInstrumentId: "SAME-SYMBOL" });
  const perpetual = syntheticInstrument({ venueProductId: "PERPETUAL", nativeInstrumentId: "SAME-SYMBOL" });
  const spotSnapshot = syntheticSnapshot({
    snapshotId: "okx-spot",
    sourceId: "okx-public-instruments",
    coverage: { providerId: "example", venueId: "example-venue", venueProductId: "SPOT" },
    instruments: [spot],
  });
  const spotEntries = apply({}, spotSnapshot).entries;
  const perpetualSnapshot = syntheticSnapshot({
    snapshotId: "okx-perpetual",
    sourceId: "okx-public-instruments",
    observedAt: "2026-12-14T12:01:00.000Z",
    coverage: { providerId: "example", venueId: "example-venue", venueProductId: "PERPETUAL" },
    instruments: [perpetual],
  });
  const afterPerpetual = apply(spotEntries, perpetualSnapshot).entries;
  assert.equal(afterPerpetual[spot.id].listingStatus, "active");
  assert.equal(afterPerpetual[perpetual.id].listingStatus, "active");

  const providerBInstrument = syntheticInstrument({ providerId: "provider-b", nativeInstrumentId: "B-USD" });
  const providerBSnapshot = syntheticSnapshot({
    snapshotId: "provider-b-complete",
    sourceId: "provider-b-instruments",
    observedAt: "2026-12-14T12:02:00.000Z",
    coverage: { providerId: "provider-b", venueId: "example-venue" },
    instruments: [providerBInstrument],
  });
  const bothProviders = apply(afterPerpetual, providerBSnapshot).entries;
  const providerBOutage = syntheticSnapshot({
    snapshotId: "provider-b-outage",
    sourceId: "provider-b-instruments",
    observedAt: "2026-12-14T12:03:00.000Z",
    outcome: "unavailable",
    coverage: { providerId: "provider-b", venueId: "example-venue" },
    instruments: [],
  });
  const afterOutage = apply(bothProviders, providerBOutage).entries;
  assert.equal(afterOutage[spot.id].listingStatus, "active");
  assert.equal(afterOutage[perpetual.id].listingStatus, "active");
  assert.equal(afterOutage[providerBInstrument.id].listingStatus, "unknown");
});

test("older snapshots cannot replace newer verified listing state", () => {
  const activeSnapshot = fixtures.missingThenReappearing.initial;
  const active = apply({}, activeSnapshot).entries;
  const inactiveSnapshot = syntheticSnapshot({
    snapshotId: "newer-offline",
    observedAt: "2026-12-14T12:15:00.000Z",
    providerTimestamp: "2026-12-14T12:15:00.000Z",
    instruments: [syntheticInstrument({ venueStatus: "offline" })],
  });
  const inactive = apply(active, inactiveSnapshot);
  const delayedActive = applyMarketInstrumentSnapshot(inactive.entries, activeSnapshot, {
    ...options,
    nowMs: Date.parse("2026-12-14T12:20:00.000Z"),
  });
  const entry = delayedActive.entries[instrumentId];
  assert.equal(entry.listingStatus, "inactive");
  assert.equal(entry.lastVerifiedAt, inactiveSnapshot.observedAt);
  assert.equal(delayedActive.changes.some(item => item.type === "reappeared"), false);
  assert.ok(delayedActive.changes.some(item => item.type === "out_of_order_snapshot_ignored"));

  const providerTimedActive = apply({}, syntheticSnapshot({
    snapshotId: "provider-clock-12-00",
    providerTimestamp: "2026-12-14T12:00:00.000Z",
  })).entries;
  const providerTimedInactive = apply(providerTimedActive, syntheticSnapshot({
    snapshotId: "provider-clock-12-15",
    observedAt: "2026-12-14T12:15:00.000Z",
    providerTimestamp: "2026-12-14T12:15:00.000Z",
    instruments: [syntheticInstrument({ venueStatus: "offline" })],
  }));
  const delayedProviderActive = applyMarketInstrumentSnapshot(providerTimedInactive.entries, syntheticSnapshot({
    snapshotId: "provider-clock-regressed",
    observedAt: "2026-12-14T12:20:00.000Z",
    providerTimestamp: "2026-12-14T12:10:00.000Z",
  }), { ...options, nowMs: Date.parse("2026-12-14T12:20:00.000Z") });
  assert.equal(delayedProviderActive.entries[instrumentId].listingStatus, "inactive");
  assert.ok(delayedProviderActive.changes.some(item => item.type === "out_of_order_snapshot_ignored"));
});

test("duplicate merges preserve a known instrument type and reject conflicts regardless of row order", () => {
  const unknown = syntheticInstrument({ instrumentType: "unknown" });
  const stockToken = syntheticInstrument({ instrumentType: "stock_token" });
  const cryptoSpot = syntheticInstrument({ instrumentType: "crypto_spot" });
  const permutations = [
    [unknown, stockToken, cryptoSpot],
    [unknown, cryptoSpot, stockToken],
    [stockToken, unknown, cryptoSpot],
    [stockToken, cryptoSpot, unknown],
    [cryptoSpot, unknown, stockToken],
    [cryptoSpot, stockToken, unknown],
  ];
  for (const values of permutations) {
    const result = dedupeMarketInstrumentDescriptors(values);
    assert.equal(result.instruments.length, 0);
    assert.deepEqual(result.conflicts, [{ instrumentId, reason: "instrument type mismatch" }]);
  }
  const enriched = dedupeMarketInstrumentDescriptors([unknown, stockToken]);
  assert.equal(enriched.instruments[0].instrumentType, "stock_token");
});

test("contradictory snapshot outcomes and overlapping provider statuses remain unknown", () => {
  const invalidEmpty = syntheticSnapshot({ outcome: "empty", instruments: [syntheticInstrument()] });
  const rejected = apply({}, invalidEmpty);
  assert.equal(rejected.audit.freshness, "unknown");
  assert.equal(rejected.entries[instrumentId], undefined);
  assert.equal(rejected.changes[0].type, "invalid_snapshot");

  const overlapping = apply({}, syntheticSnapshot(), { activeStatuses: ["online"], inactiveStatuses: ["online"] });
  assert.equal(overlapping.entries[instrumentId].listingStatus, "unknown");
  assert.equal(overlapping.entries[instrumentId].verificationStatus, "unknown");
});
