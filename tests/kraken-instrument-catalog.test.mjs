import assert from "node:assert/strict";
import test from "node:test";
import {
  getKrakenInstrumentSnapshot,
  KRAKEN_ABSENCE_MEANS_INACTIVE,
  KRAKEN_ACTIVE_LISTING_STATUSES,
  KRAKEN_ASSET_PAIRS_REQUEST_URL,
  KRAKEN_COMMERCIAL_PERMISSION,
  KRAKEN_INACTIVE_LISTING_STATUSES,
  KRAKEN_INSTRUMENT_STALE_AFTER_MS,
  isKrakenMarketDataClearedForCommercialUse,
  parseKrakenAssetPairsPayload,
} from "../lib/kraken-instrument-catalog.ts";
import { applyMarketInstrumentSnapshot } from "../lib/market-instrument-registry.ts";
import { buildMarketInstrumentId, isMarketInstrumentDescriptorV1 } from "../lib/market-instrument-schema.ts";
import {
  syntheticKrakenAssetPairsEnvelope,
  syntheticKrakenCancelOnlyPair,
  syntheticKrakenDelistedPair,
  syntheticKrakenOnlinePair,
} from "./fixtures/kraken-instruments.mjs";

const now = Date.parse("2026-12-14T12:00:00.000Z");
const registryPolicy = {
  nowMs: now,
  activeStatuses: KRAKEN_ACTIVE_LISTING_STATUSES,
  inactiveStatuses: KRAKEN_INACTIVE_LISTING_STATUSES,
  absenceMeansInactive: KRAKEN_ABSENCE_MEANS_INACTIVE,
};

function catalog(result, observedAtMs = now, options = {}) {
  return parseKrakenAssetPairsPayload({ payload: syntheticKrakenAssetPairsEnvelope(result), observedAtMs, ...options });
}

function apply(previousEntries, snapshot, nowMs = Date.parse(snapshot.observedAt)) {
  return applyMarketInstrumentSnapshot(previousEntries, snapshot, { ...registryPolicy, nowMs });
}

function pair(resultKey, sourceRecord = syntheticKrakenOnlinePair) {
  return { [resultKey]: sourceRecord };
}

test("Kraken AssetPairs keeps exact native keys, source fields, currency codes, and shared descriptor identity", () => {
  const resultKey = "SIM_PROVIDER_KEY";
  const parsed = catalog(pair(resultKey));
  const [entry] = parsed.instruments;

  assert.equal(parsed.status, "available");
  assert.equal(parsed.commercialPermission, "prior_permission_required");
  assert.equal(KRAKEN_COMMERCIAL_PERMISSION, "prior_permission_required");
  assert.equal(isKrakenMarketDataClearedForCommercialUse(), false);
  assert.equal(parsed.snapshot.outcome, "complete");
  assert.deepEqual(parsed.snapshot.coverage, { providerId: "kraken", venueId: "kraken", venueProductId: "tokenized_asset" });
  assert.equal(parsed.snapshot.providerTimestamp, null);
  assert.equal(entry.instrument.providerId, "kraken");
  assert.equal(entry.instrument.venueId, "kraken");
  assert.equal(entry.instrument.venueProductId, "tokenized_asset");
  assert.equal(entry.instrument.nativeInstrumentId, resultKey);
  assert.equal(entry.instrument.id, buildMarketInstrumentId({
    providerId: "kraken", venueId: "kraken", venueProductId: "tokenized_asset", nativeInstrumentId: resultKey,
  }));
  assert.equal(entry.instrument.instrumentType, "unknown");
  assert.equal(entry.instrument.underlying, null);
  assert.equal(entry.instrument.quoteCurrency, "ZUSD");
  assert.equal(entry.instrument.settlementCurrency, null);
  assert.equal(entry.instrument.baseUnit, "SIMx");
  assert.equal(entry.instrument.priceUnit, "ZUSD");
  assert.equal(entry.instrument.venueStatus, "online");
  assert.equal(entry.sourceRecord.resultKey, resultKey);
  assert.equal(entry.sourceRecord.altname, "SIMxUSD");
  assert.equal(entry.sourceRecord.wsname, "SIMx/USD");
  assert.equal(entry.sourceRecord.aclass_base, "tokenized_asset");
  assert.equal(entry.sourceRecord.aclass_quote, "currency");
  assert.equal(entry.sourceRecord.base, "SIMx");
  assert.equal(entry.sourceRecord.quote, "ZUSD");
  assert.equal(entry.sourceRecord.status, "online");
  assert.equal(entry.sourceRecord.execution_venue, "international");
  assert.equal(entry.sourceRecord.sourceUrl, KRAKEN_ASSET_PAIRS_REQUEST_URL);
  assert.equal(entry.sourceRecord.observedAt, parsed.observedAt);
  assert.equal(entry.sourceRecord.providerTimestamp, null);
  assert.equal(entry.instrument.evidence[0].observedAt, parsed.observedAt);
  assert.equal(entry.instrument.evidence[0].providerTimestamp, null);
  assert.equal(entry.instrument.evidence[0].recordId, resultKey);
  assert.equal(isMarketInstrumentDescriptorV1(entry.instrument), true);
  assert.deepEqual(entry.instrument.riskFlags, ["tokenized", "underlying_unverified", "eligibility_unverified", "session_unverified"]);
  assert.equal("listTime" in entry.sourceRecord, false);
  assert.equal("lotSize" in entry.sourceRecord, false);
});

test("optional provider fields remain unknown and do not prevent shared-schema validation", () => {
  const parsed = catalog({
    OPTIONALS: {
      aclass_base: "tokenized_asset",
      base: "OPTIONALx",
      quote: "ZUSD",
    },
  });
  const [entry] = parsed.instruments;
  assert.equal(parsed.status, "available");
  assert.equal(entry.sourceRecord.altname, null);
  assert.equal(entry.sourceRecord.wsname, null);
  assert.equal(entry.sourceRecord.aclass_quote, null);
  assert.equal(entry.sourceRecord.status, null);
  assert.equal(entry.sourceRecord.execution_venue, null);
  assert.equal(entry.instrument.venueStatus, null);
  assert.equal(entry.instrument.underlying, null);
  const applied = apply({}, parsed.snapshot);
  assert.equal(applied.entries[entry.instrument.id].listingStatus, "unknown");
  assert.equal(applied.entries[entry.instrument.id].verificationStatus, "unknown");
});

test("documented trading states remain listed, unsupported delisted states stay unknown, and omissions reappear", () => {
  assert.deepEqual(KRAKEN_ACTIVE_LISTING_STATUSES, ["online", "cancel_only", "post_only", "limit_only", "reduce_only"]);
  assert.deepEqual(KRAKEN_INACTIVE_LISTING_STATUSES, []);
  assert.equal(KRAKEN_ABSENCE_MEANS_INACTIVE, false);
  const online = catalog(pair("SIM_PROVIDER_KEY"));
  const onlineApplied = apply({}, online.snapshot);
  const id = online.instruments[0].instrument.id;
  assert.equal(onlineApplied.entries[id].listingStatus, "active");
  assert.equal(onlineApplied.entries[id].verificationStatus, "verified");

  const cancelOnly = catalog(pair("SIM_PROVIDER_KEY", syntheticKrakenCancelOnlyPair), now + 1000);
  const cancelApplied = apply(onlineApplied.entries, cancelOnly.snapshot, now + 1000);
  assert.equal(cancelApplied.entries[id].instrument.venueStatus, "cancel_only");
  assert.equal(cancelApplied.entries[id].listingStatus, "active");
  assert.equal(cancelApplied.entries[id].verificationStatus, "verified");
  assert.equal(cancelApplied.entries[id].lastVerifiedStatus, "active");
  assert.equal(cancelApplied.changes.some(change => change.type === "delisted"), false);

  const delisted = catalog(pair("SIM_PROVIDER_KEY", syntheticKrakenDelistedPair), now + 2000);
  const delistedApplied = apply(onlineApplied.entries, delisted.snapshot, now + 2000);
  assert.equal(delistedApplied.entries[id].instrument.venueStatus, "delisted");
  assert.equal(delistedApplied.entries[id].listingStatus, "unknown");
  assert.equal(delistedApplied.entries[id].lastVerifiedStatus, "active");
  assert.equal(delistedApplied.changes.some(change => change.type === "delisted"), false);

  const withTwo = catalog({
    SIM_PROVIDER_KEY: syntheticKrakenOnlinePair,
    OTHER_SIM_KEY: { ...syntheticKrakenOnlinePair, altname: "OTHERxUSD", wsname: "OTHERx/USD", base: "OTHERx" },
  }, now + 3000);
  const twoActive = apply({}, withTwo.snapshot, now + 3000).entries;
  const firstId = withTwo.instruments.find(entry => entry.sourceRecord.resultKey === "SIM_PROVIDER_KEY").instrument.id;
  const oneRemaining = catalog({
    OTHER_SIM_KEY: { ...syntheticKrakenOnlinePair, altname: "OTHERxUSD", wsname: "OTHERx/USD", base: "OTHERx" },
  }, now + 4000);
  const missing = apply(twoActive, oneRemaining.snapshot, now + 4000);
  assert.equal(missing.entries[firstId].listingStatus, "missing");
  assert.equal(missing.entries[firstId].lastVerifiedStatus, "active");
  assert.equal(missing.changes.some(change => change.type === "delisted"), false);
  const returned = catalog({
    SIM_PROVIDER_KEY: syntheticKrakenOnlinePair,
    OTHER_SIM_KEY: { ...syntheticKrakenOnlinePair, altname: "OTHERxUSD", wsname: "OTHERx/USD", base: "OTHERx" },
  }, now + 5000);
  const reappeared = apply(missing.entries, returned.snapshot, now + 5000);
  assert.equal(reappeared.entries[firstId].listingStatus, "active");
  assert.equal(reappeared.changes.some(change => change.type === "reappeared" && change.instrumentId === firstId), true);
});

test("filtered, empty, malformed, and crypto-only snapshots cannot imply a delisting", () => {
  const first = catalog(pair("SIM_PROVIDER_KEY"));
  const active = apply({}, first.snapshot).entries;
  const id = first.instruments[0].instrument.id;

  const regionFilteredSourceUrl = "https://api.kraken.com/0/public/AssetPairs?aclass_base=tokenized_asset&country_code=US";
  const filtered = catalog(pair("SIM_PROVIDER_KEY", syntheticKrakenOnlinePair), now + 1000, {
    requestScope: "filtered",
    sourceUrl: regionFilteredSourceUrl,
  });
  assert.equal(filtered.snapshot.outcome, "partial");
  assert.equal(filtered.snapshot.sourceUrl, regionFilteredSourceUrl);
  assert.equal(apply(active, filtered.snapshot, now + 1000).entries[id].listingStatus, "active");

  const currencyOnly = catalog({
    CRYPTO_ONLY: { ...syntheticKrakenOnlinePair, aclass_base: "currency", base: "XXBT" },
    CURRENCY_ONLY: { ...syntheticKrakenOnlinePair, aclass_base: "currency", base: "ZUSD" },
  }, now + 2000);
  assert.equal(currencyOnly.snapshot.outcome, "partial");
  assert.equal(currencyOnly.instruments.length, 0);
  assert.equal(currencyOnly.rejectedRowCount, 2);
  assert.equal(apply(active, currencyOnly.snapshot, now + 2000).entries[id].listingStatus, "unknown");

  const malformed = catalog({ BROKEN: null }, now + 3000);
  assert.equal(malformed.snapshot.outcome, "partial");
  assert.equal(malformed.instruments.length, 0);
  assert.equal(apply(active, malformed.snapshot, now + 3000).entries[id].lastVerifiedStatus, "active");

  const empty = parseKrakenAssetPairsPayload({ payload: { error: [], result: {} }, observedAtMs: now + 4000 });
  assert.equal(empty.snapshot.outcome, "empty");
  assert.equal(apply(active, empty.snapshot, now + 4000).entries[id].listingStatus, "unknown");
  for (const snapshot of [filtered.snapshot, currencyOnly.snapshot, malformed.snapshot, empty.snapshot]) {
    assert.equal(apply(active, snapshot, Date.parse(snapshot.observedAt)).changes.some(change => change.type === "delisted"), false);
  }
});

test("stale, rate-limited, and unavailable snapshots retain last verified state without delisting", () => {
  const activeSnapshot = catalog(pair("SIM_PROVIDER_KEY"));
  const active = apply({}, activeSnapshot.snapshot).entries;
  const id = activeSnapshot.instruments[0].instrument.id;

  const stale = apply(active, activeSnapshot.snapshot, now + KRAKEN_INSTRUMENT_STALE_AFTER_MS + 1);
  assert.equal(stale.entries[id].listingStatus, "unknown");
  assert.equal(stale.entries[id].freshness, "stale");
  assert.equal(stale.entries[id].lastVerifiedStatus, "active");

  const rateLimited = parseKrakenAssetPairsPayload({
    payload: { error: ["EAPI:Rate limit exceeded"], result: {} },
    observedAtMs: now + 1000,
  });
  assert.equal(rateLimited.snapshot.outcome, "rate_limited");
  const afterRateLimit = apply(active, rateLimited.snapshot, now + 1000);
  assert.equal(afterRateLimit.entries[id].listingStatus, "unknown");
  assert.equal(afterRateLimit.entries[id].lastVerifiedStatus, "active");

  const unavailable = parseKrakenAssetPairsPayload({ payload: { invalid: true }, observedAtMs: now + 2000 });
  assert.equal(unavailable.snapshot.outcome, "unavailable");
  const afterOutage = apply(active, unavailable.snapshot, now + 2000);
  assert.equal(afterOutage.entries[id].listingStatus, "unknown");
  assert.equal(afterOutage.entries[id].lastVerifiedStatus, "active");
  for (const result of [stale, afterRateLimit, afterOutage]) {
    assert.equal(result.changes.some(change => change.type === "delisted"), false);
  }
});

test("registry dedupes exact identities, rejects currency conflicts, and rejects product mismatches from absence scope", () => {
  const parsed = catalog(pair("SIM_PROVIDER_KEY"));
  const descriptor = parsed.instruments[0].instrument;
  const duplicateSnapshot = { ...parsed.snapshot, instruments: [descriptor, descriptor] };
  const duplicate = apply({}, duplicateSnapshot);
  assert.equal(duplicate.audit.duplicateCount, 1);
  assert.equal(duplicate.audit.conflictCount, 0);
  assert.ok(duplicate.changes.some(change => change.type === "duplicate_identity_merged"));

  const currencyConflictSnapshot = {
    ...parsed.snapshot,
    instruments: [descriptor, { ...descriptor, quoteCurrency: "USDT", priceUnit: "USDT" }],
  };
  const currencyConflict = apply({}, currencyConflictSnapshot);
  assert.equal(currencyConflict.audit.conflictCount, 1);
  assert.ok(currencyConflict.changes.some(change => change.type === "identity_conflict" && change.reason === "quote currency mismatch"));

  const active = apply({}, parsed.snapshot).entries;
  const otherProductIdentity = {
    providerId: "kraken", venueId: "kraken", venueProductId: "SPOT", nativeInstrumentId: descriptor.nativeInstrumentId,
  };
  const otherProduct = { ...descriptor, ...otherProductIdentity, id: buildMarketInstrumentId(otherProductIdentity) };
  assert.notEqual(otherProduct.id, descriptor.id);
  const mismatchedScope = apply(active, { ...parsed.snapshot, instruments: [otherProduct] }, now + 1000);
  assert.equal(mismatchedScope.entries[descriptor.id].listingStatus, "unknown");
  assert.equal(mismatchedScope.entries[descriptor.id].lastVerifiedStatus, "active");
  assert.equal(mismatchedScope.changes.some(change => change.type === "delisted"), false);
});

test("snapshot IDs ignore retrieval time and row order", () => {
  const secondPair = { ...syntheticKrakenOnlinePair, base: "OTHERx", altname: "OTHERxUSD", wsname: "OTHERx/USD" };
  const first = catalog({ SECOND: secondPair, FIRST: syntheticKrakenOnlinePair });
  const second = catalog({ FIRST: syntheticKrakenOnlinePair, SECOND: secondPair }, now + 60_000);
  assert.equal(first.snapshot.snapshotId, second.snapshot.snapshotId);
});

test("public adapter uses the documented no-store tokenized-asset filter and fails closed", async () => {
  let request;
  const result = await getKrakenInstrumentSnapshot({
    now: () => now,
    fetcher: async (url, options) => {
      request = { url: String(url), options };
      return Response.json(syntheticKrakenAssetPairsEnvelope(pair("SIM_PROVIDER_KEY")));
    },
  });
  const url = new URL(request.url);
  assert.equal(url.origin + url.pathname, "https://api.kraken.com/0/public/AssetPairs");
  assert.equal(url.searchParams.get("aclass_base"), "tokenized_asset");
  assert.equal(request.options.cache, "no-store");
  assert.equal(request.options.headers.Accept, "application/json");
  assert.equal(result.status, "available");

  const rateLimited = await getKrakenInstrumentSnapshot({
    now: () => now,
    fetcher: async () => new Response("{}", { status: 429 }),
  });
  assert.equal(rateLimited.snapshot.outcome, "rate_limited");
  const outage = await getKrakenInstrumentSnapshot({
    now: () => now,
    fetcher: async () => new Response("", { status: 503 }),
  });
  assert.equal(outage.snapshot.outcome, "unavailable");
  const badJson = await getKrakenInstrumentSnapshot({
    now: () => now,
    fetcher: async () => new Response("not json"),
  });
  assert.equal(badJson.snapshot.outcome, "unavailable");
  const network = await getKrakenInstrumentSnapshot({
    now: () => now,
    fetcher: async () => { throw new Error("offline"); },
  });
  assert.equal(network.snapshot.outcome, "unavailable");
});
