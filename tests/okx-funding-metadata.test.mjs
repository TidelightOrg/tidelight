import test from "node:test";
import assert from "node:assert/strict";
import {
  getOkxCurrentFundingMetadata,
  getOkxFundingHistoryMetadata,
  OKX_FUNDING_DATA_RIGHTS_STATUS,
  OKX_FUNDING_PUBLIC_DISTRIBUTION_ALLOWED,
  OKX_PUBLIC_FUNDING_RATE_ENDPOINT,
  OKX_PUBLIC_FUNDING_RATE_HISTORY_ENDPOINT,
  parseOkxCurrentFundingPayload,
  parseOkxFundingHistoryPayload,
} from "../lib/okx-funding-metadata.ts";
import {
  syntheticOkxCurrentFundingRow,
  syntheticOkxFundingEnvelope,
  syntheticOkxHistoryRow,
} from "./fixtures/okx-funding.mjs";

const now = Date.parse("2026-12-14T12:00:00.000Z");
const instrumentId = "SYNTH-USD-SWAP";

test("current OKX funding preserves the exact SWAP ID, source clocks, and explicit variable interval", () => {
  const row = syntheticOkxCurrentFundingRow(now);
  const result = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([row]),
    retrievedAtMs: now,
  });

  assert.equal(result.status, "available");
  assert.equal(result.provider, "OKX");
  assert.equal(result.endpoint, "current");
  assert.equal(result.instrumentId, instrumentId);
  assert.equal(result.providerTimestamp, new Date(now).toISOString());
  assert.equal(result.retrievedAt, new Date(now).toISOString());
  assert.equal(result.freshness, "fresh");
  assert.equal(result.sourceRecords[0].unknownProviderField, "retained exactly");
  assert.deepEqual(result.observations.map(item => ({
    instrumentId: item.instrumentId,
    instrumentType: item.instrumentType,
    rateType: item.rateType,
    rateField: item.rateField,
    rate: item.rate,
    settlementTime: item.settlementTime,
    intervalMs: item.schedule.intervalMs,
    intervalStatus: item.schedule.intervalStatus,
    providerTimestamp: item.providerTimestamp,
    freshness: item.freshness,
  })), [{
    instrumentId,
    instrumentType: "SWAP",
    rateType: "indicative_current",
    rateField: "fundingRate",
    rate: "0.001234",
    settlementTime: new Date(now + 60 * 60 * 1000).toISOString(),
    intervalMs: 60 * 60 * 1000,
    intervalStatus: "explicit",
    providerTimestamp: new Date(now).toISOString(),
    freshness: "fresh",
  }]);
  assert.equal(result.observations[0].schedule.nextFundingTime, new Date(now + 2 * 60 * 60 * 1000).toISOString());
  assert.equal(result.observations[0].settlementState, "settled");
  assert.equal(result.observations.some(item => item.rateField === "settFundingRate"), false);
  assert.equal("underlying" in result.observations[0], false);
  assert.equal("appliedFunding" in result.observations[0], false);
  assert.equal(result.dataRightsStatus, "review_required");
  assert.equal(result.publicDistributionAllowed, false);
  assert.equal(OKX_FUNDING_DATA_RIGHTS_STATUS, "review_required");
  assert.equal(OKX_FUNDING_PUBLIC_DISTRIBUTION_ALLOWED, false);
});

test("next-period estimates keep their own provider field and do not assume an interval", () => {
  const row = {
    ...syntheticOkxCurrentFundingRow(now),
    method: "next_period",
    nextFundingRate: "-0.00025",
    nextFundingTime: undefined,
  };
  const result = parseOkxCurrentFundingPayload({ instrumentId, payload: syntheticOkxFundingEnvelope([row]), retrievedAtMs: now });
  const nextRate = result.observations.find(item => item.rateField === "nextFundingRate");
  assert.equal(result.status, "partial");
  assert.equal(nextRate.rateType, "indicative_next_period");
  assert.equal(nextRate.rate, "-0.00025");
  assert.equal(nextRate.schedule.intervalMs, null);
  assert.equal(nextRate.schedule.intervalStatus, "unknown");
  assert.equal(result.sourceRecords[0].nextFundingRate, "-0.00025");
});

test("history keeps predicted and realized rates distinct and never invents a schedule interval", () => {
  const row = syntheticOkxHistoryRow(now);
  const result = parseOkxFundingHistoryPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([row]),
    retrievedAtMs: now,
  });
  assert.equal(result.status, "available");
  assert.equal(result.freshness, "historical");
  assert.equal(result.providerTimestamp, null);
  assert.deepEqual(result.observations.map(item => [item.rateField, item.rateType, item.rate]), [
    ["fundingRate", "indicative_historical", "0.000101"],
    ["realizedRate", "historical_realized", "0.000099"],
  ]);
  assert.equal(result.observations[1].instrumentType, "SWAP");
  assert.equal(result.observations[1].settlementTime, new Date(now - 60 * 60 * 1000).toISOString());
  assert.equal(result.observations[1].schedule.scheduleStatus, "explicit");
  assert.equal(result.observations[1].schedule.intervalStatus, "unknown");
  assert.equal(result.observations[1].schedule.intervalMs, null);
  assert.equal(result.observations[1].retrievedAt, new Date(now).toISOString());
  assert.equal("appliedFunding" in result.observations[1], false);
  assert.equal("underlying" in result.observations[1], false);
});

test("history with missing instType retains the record but leaves contract type unknown", () => {
  const row = syntheticOkxHistoryRow(now);
  delete row.instType;
  const result = parseOkxFundingHistoryPayload({ instrumentId, payload: syntheticOkxFundingEnvelope([row]), retrievedAtMs: now });
  assert.equal(result.status, "partial");
  assert.equal(result.observations[1].rateType, "historical_realized");
  assert.equal(result.observations[1].instrumentType, "unknown");
  assert.match(result.warnings.join(" "), /omitted instType/);
});

test("empty current and history responses stay empty without asserting listing state", () => {
  const current = parseOkxCurrentFundingPayload({ instrumentId, payload: syntheticOkxFundingEnvelope([]), retrievedAtMs: now });
  const history = parseOkxFundingHistoryPayload({ instrumentId, payload: syntheticOkxFundingEnvelope([]), retrievedAtMs: now });
  assert.equal(current.status, "empty");
  assert.equal(history.status, "empty");
  assert.equal(current.observations.length, 0);
  assert.equal(history.observations.length, 0);
  assert.equal("listingStatus" in current, false);
});

test("current timestamps fail closed when absent, malformed, stale, or too far in the future", () => {
  const base = syntheticOkxCurrentFundingRow(now);
  const missing = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...base, ts: undefined }]),
    retrievedAtMs: now,
  });
  assert.equal(missing.status, "partial");
  assert.equal(missing.freshness, "unknown");
  assert.equal(missing.observations.length, 0);

  const malformed = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...base, ts: 123 }]),
    retrievedAtMs: now,
  });
  assert.equal(malformed.status, "partial");
  assert.equal(malformed.observations.length, 0);

  const stale = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...base, ts: String(now - 60_001) }]),
    retrievedAtMs: now,
  });
  assert.equal(stale.status, "stale");
  assert.equal(stale.freshness, "stale");
  assert.equal(stale.observations.length, 0);
  assert.equal(stale.sourceRecords.length, 1);

  const future = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...base, ts: String(now + 5 * 60 * 1000 + 1) }]),
    retrievedAtMs: now,
  });
  assert.equal(future.status, "partial");
  assert.equal(future.freshness, "unknown");
  assert.equal(future.observations.length, 0);
});

test("current freshness is measured after the response body is received", async () => {
  const times = [now, now + 2_000];
  const row = syntheticOkxCurrentFundingRow(now);
  row.ts = String(now - 59_000);
  const result = await getOkxCurrentFundingMetadata({
    instrumentId,
    staleAfterMs: 60_000,
    now: () => times.shift(),
    fetcher: async () => Response.json(syntheticOkxFundingEnvelope([row])),
  });
  assert.equal(result.status, "stale");
  assert.equal(result.freshness, "stale");
  assert.equal(result.retrievedAt, new Date(now + 2_000).toISOString());
  assert.equal(result.observations.length, 0);
});

test("current funding refuses a forecast that is no longer upcoming on either clock", () => {
  for (const [fundingTime, providerTime] of [[now - 1, now], [now, now], [now + 1, now + 2_000]]) {
    const row = { ...syntheticOkxCurrentFundingRow(now), fundingTime: String(fundingTime), ts: String(providerTime) };
    const result = parseOkxCurrentFundingPayload({ instrumentId, payload: syntheticOkxFundingEnvelope([row]), retrievedAtMs: now });
    assert.equal(result.status, "partial");
    assert.equal(result.observations.length, 0);
    assert.match(result.warnings.join(" "), /no longer upcoming/);
    assert.equal(result.sourceRecords[0].fundingTime, String(fundingTime));
  }
});

test("a next-period forecast cannot share or precede the current settlement", () => {
  const row = syntheticOkxCurrentFundingRow(now);
  for (const nextFundingTime of [row.fundingTime, String(Number(row.fundingTime) - 1)]) {
    const payload = syntheticOkxFundingEnvelope([{ ...row, method: "next_period", nextFundingRate: "-0.00025", nextFundingTime }]);
    const result = parseOkxCurrentFundingPayload({ instrumentId, payload, retrievedAtMs: now });
    assert.equal(result.status, "partial");
    assert.deepEqual(result.observations.map((item) => item.rateType), ["indicative_current"]);
    assert.equal(result.observations[0].schedule.intervalMs, null);
    assert.match(result.warnings.join(" "), /after fundingTime/);
  }
});

test("bad schedule timestamps stay unknown and never use a fixed funding interval", () => {
  const row = syntheticOkxCurrentFundingRow(now);
  const result = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...row, fundingTime: "bad", nextFundingTime: "1797249600000" }]),
    retrievedAtMs: now,
  });
  assert.equal(result.status, "partial");
  assert.equal(result.observations.length, 1);
  assert.equal(result.observations[0].schedule.fundingTime, null);
  assert.equal(result.observations[0].schedule.nextFundingTime, new Date(now).toISOString());
  assert.equal(result.observations[0].schedule.intervalMs, null);
  assert.equal(result.observations[0].schedule.intervalStatus, "unknown");
});

test("wrong identities, non-SWAP current rows, and malformed rate strings are not accepted", () => {
  const row = syntheticOkxCurrentFundingRow(now);
  const wrongId = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...row, instId: "OTHER-USD-SWAP" }]),
    retrievedAtMs: now,
  });
  assert.equal(wrongId.status, "partial");
  assert.equal(wrongId.observations.length, 0);

  const nonSwap = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...row, instType: "FUTURES" }]),
    retrievedAtMs: now,
  });
  assert.equal(nonSwap.status, "partial");
  assert.equal(nonSwap.observations.length, 0);

  const malformedRate = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...row, fundingRate: "1e-4" }]),
    retrievedAtMs: now,
  });
  assert.equal(malformedRate.status, "partial");
  assert.equal(malformedRate.observations.length, 0);
});

test("history requires an exact instrument and non-future settlement timestamp", () => {
  const row = syntheticOkxHistoryRow(now);
  const wrongId = parseOkxFundingHistoryPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...row, instId: "OTHER-USD-SWAP" }]),
    retrievedAtMs: now,
  });
  assert.equal(wrongId.status, "partial");
  assert.equal(wrongId.observations.length, 0);

  const future = parseOkxFundingHistoryPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...row, fundingTime: String(now + 1) }]),
    retrievedAtMs: now,
  });
  assert.equal(future.status, "partial");
  assert.equal(future.observations.length, 0);

  const missingRealized = parseOkxFundingHistoryPayload({
    instrumentId,
    payload: syntheticOkxFundingEnvelope([{ ...row, realizedRate: "" }]),
    retrievedAtMs: now,
  });
  assert.equal(missingRealized.status, "partial");
  assert.equal(missingRealized.observations.some(item => item.rateType === "historical_realized"), false);
});

test("ambiguous history rows cannot supply two realized rates for the same settlement", () => {
  const row = syntheticOkxHistoryRow(now);
  const duplicate = { ...row, realizedRate: "-0.0015" };
  const earlier = { ...row, fundingTime: String(now - 2 * 60 * 60 * 1000) };
  for (const rows of [[row, earlier, duplicate], [duplicate, row, earlier]]) {
    const result = parseOkxFundingHistoryPayload({ instrumentId, payload: syntheticOkxFundingEnvelope(rows), retrievedAtMs: now });
    assert.equal(result.status, "partial");
    assert.equal(result.rejectedRowCount, 2);
    assert.equal(result.sourceRecords.length, 3);
    assert.deepEqual(result.observations.map((item) => item.settlementTime), [
      new Date(Number(earlier.fundingTime)).toISOString(),
      new Date(Number(earlier.fundingTime)).toISOString(),
    ]);
    assert.match(result.warnings.join(" "), /multiple history rows for the same settlement/);
  }
});

test("public current request is exact-ID, unauthenticated, and non-caching", async () => {
  let request;
  const result = await getOkxCurrentFundingMetadata({
    instrumentId,
    now: () => now,
    fetcher: async (url, options) => {
      request = { url: String(url), options };
      return Response.json(syntheticOkxFundingEnvelope([syntheticOkxCurrentFundingRow(now)]));
    },
  });
  const url = new URL(request.url);
  assert.equal(url.origin + url.pathname, OKX_PUBLIC_FUNDING_RATE_ENDPOINT);
  assert.equal(url.searchParams.get("instId"), instrumentId);
  assert.equal(request.options.cache, "no-store");
  assert.equal(request.options.headers.Accept, "application/json");
  assert.equal("Authorization" in request.options.headers, false);
  assert.equal(result.status, "available");
});

test("public history request is exact-ID and bounded to one row by default", async () => {
  let request;
  await getOkxFundingHistoryMetadata({
    instrumentId,
    now: () => now,
    fetcher: async (url, options) => {
      request = { url: String(url), options };
      return Response.json(syntheticOkxFundingEnvelope([syntheticOkxHistoryRow(now)]));
    },
  });
  const url = new URL(request.url);
  assert.equal(url.origin + url.pathname, OKX_PUBLIC_FUNDING_RATE_HISTORY_ENDPOINT);
  assert.equal(url.searchParams.get("instId"), instrumentId);
  assert.equal(url.searchParams.get("limit"), "1");
  assert.equal(request.options.cache, "no-store");
});

test("rate limits, provider errors, outages, and invalid JSON fail closed", async () => {
  const base = { instrumentId, now: () => now };
  const rateLimit = await getOkxCurrentFundingMetadata({
    ...base,
    fetcher: async () => new Response("{}", { status: 429 }),
  });
  assert.equal(rateLimit.status, "rate_limited");

  const apiRateLimit = parseOkxCurrentFundingPayload({
    instrumentId,
    payload: { code: "50011", msg: "rate limited", data: [] },
    retrievedAtMs: now,
  });
  assert.equal(apiRateLimit.status, "rate_limited");

  const outage = await getOkxCurrentFundingMetadata({ ...base, fetcher: async () => new Response("", { status: 503 }) });
  assert.equal(outage.status, "unavailable");
  const invalidJson = await getOkxFundingHistoryMetadata({ ...base, fetcher: async () => new Response("not json") });
  assert.equal(invalidJson.status, "unavailable");
  const network = await getOkxCurrentFundingMetadata({ ...base, fetcher: async () => { throw new Error("offline"); } });
  assert.equal(network.status, "unavailable");
});

test("no broad ANY request, unsupported limits, or invalid timing configuration is permitted", async () => {
  await assert.rejects(getOkxCurrentFundingMetadata({ instrumentId: "ANY", fetcher: async () => Response.json({}) }), /exact native instrument ID/);
  await assert.rejects(getOkxFundingHistoryMetadata({ instrumentId, limit: 401, fetcher: async () => Response.json({}) }), /between 1 and 400/);
  assert.throws(() => parseOkxCurrentFundingPayload({ instrumentId, payload: {}, retrievedAtMs: now, staleAfterMs: 0 }), /must be positive/);
});

test("current and history transports reject partial or redirected responses before parsing evidence", async () => {
  for (const [load, row] of [
    [getOkxCurrentFundingMetadata, syntheticOkxCurrentFundingRow(now)],
    [getOkxFundingHistoryMetadata, syntheticOkxHistoryRow(now)],
  ]) {
    for (const scenario of ["partial", "redirect", "followed", "redirect-error", "rate-limited", "valid"]) {
      let calls = 0, reads = 0, request;
      const result = await load({
        instrumentId, now: () => now,
        fetcher: async (url, options) => {
          calls++;
          request = { url, options };
          if (scenario === "redirect-error") throw new TypeError("synthetic guarded redirect");
          const status = { partial: 206, redirect: 302, "rate-limited": 429 }[scenario] ?? 200;
          const response = new Response(null, { status });
          if (scenario === "followed") Object.defineProperty(response, "redirected", { value: true });
          Object.defineProperty(response, "json", { value: async () => {
            reads++;
            return syntheticOkxFundingEnvelope([row]);
          } });
          return response;
        },
      });
      assert.equal(calls, 1);
      assert.equal(request.options.cache, "no-store");
      assert.equal(request.options.redirect, "error");
      assert.ok(request.options.signal instanceof AbortSignal);
      assert.equal(reads, scenario === "valid" ? 1 : 0, scenario);
      assert.equal(result.status, scenario === "valid" ? "available" : scenario === "rate-limited" ? "rate_limited" : "unavailable", scenario);
      assert.equal(result.sourceUrl, request.url);
      if (scenario === "valid") assert.ok(result.observations.length > 0);
      else {
        assert.deepEqual(result.observations, [], scenario);
        assert.deepEqual(result.sourceRecords, [], scenario);
      }
      assert.equal(result.dataRightsStatus, "review_required");
      assert.equal(result.publicDistributionAllowed, false);
    }
  }
});
