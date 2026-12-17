import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const clock = Date.parse("2026-12-03T10:00:00.000Z");
const spotEnvelope = "/market/tickers?category=SPOT";
const futuresEnvelope = "/market/tickers?category=USDT-FUTURES";
const common = { category: "SPOT", quoteCoin: "USDT", status: "online" };
const listings = [
  { ...common, baseCoin: "NVDA", symbol: "NVDAUSDT", instrumentType: "stock", isReality: "yes" },
  { ...common, baseCoin: "BTC", symbol: "BTCUSDT", instrumentType: "crypto" },
];

function envelope(requestTime, data) {
  return Response.json({ code: "00000", requestTime, data });
}

function quotes(symbols, category, price, time) {
  return symbols.map((symbol, index) => ({ symbol, category, lastPrice: price, ...(time == null ? {} : { ts: String(time - index) }) }));
}

function freshEvidence(length, newestAgeMs) {
  return { state: "fresh", total: length, fresh: length, stale: 0, unverified: 0, newestAgeMs, oldestAgeMs: newestAgeMs + length - 1 };
}

test("health accounts for failed Bitget envelope refreshes without changing evidence or traffic", async t => {
  let now = clock;
  t.mock.method(Date, "now", () => now);
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/bitget-market" || specifier === "@/lib/instrument-identity") {
      return { url: new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  } });
  const [{ GET }, { STOCK_PERP_UNIVERSE: futuresSymbols }] = await Promise.all([
    import("../app/api/system/health/route.ts"),
    import("../lib/bitget-market.ts"),
  ]).finally(() => hooks.deregister());
  const futuresCount = futuresSymbols.length;
  const spotSymbols = listings.map(({ symbol }) => symbol);
  const scenarios = [
    {
      name: "routine cached envelopes do not retry or degrade at the exact refresh boundary",
      spot: { age: 24_000 }, futures: { age: 24_000 },
      states: ["available", "available", "available"], attempts: [1, 1],
      spotAge: 24_003, futuresAge: 24_006, futuresSnapshotAge: 24_000,
    },
    {
      name: "spot failed refresh degrades service without losing recent old quotes",
      spot: { age: 30_000, retryStatus: 503 }, futures: { age: 1_000 },
      states: ["degraded", "degraded", "available"], attempts: [2, 1],
      spotAge: 30_003, futuresAge: 1_006, futuresSnapshotAge: 1_000,
    },
    {
      name: "futures failed refresh degrades service without losing the provider capture time",
      spot: { age: 1_000 }, futures: { age: 31_000, retryStatus: 429 },
      states: ["degraded", "available", "degraded"], attempts: [1, 2],
      spotAge: 1_003, futuresAge: 31_006, futuresSnapshotAge: 31_000,
    },
    {
      name: "successful no-store retries restore a fully available feed",
      spot: { age: 30_000, retryStatus: 200 }, futures: { age: 31_000, retryStatus: 200 },
      states: ["available", "available", "available"], attempts: [2, 2],
      spotAge: 23, futuresAge: 26, futuresSnapshotAge: 20,
    },
    {
      name: "an explicitly stale spot still wins over a fresh-looking futures fallback",
      spot: { age: 120_001, retryStatus: 503 }, futures: { age: 31_000, retryStatus: 429 },
      states: ["stale", "stale", "degraded"], attempts: [2, 2], spotAge: 120_004, spotStale: true,
      futuresAge: 31_006, futuresSnapshotAge: 31_000,
    },
    {
      name: "unknown clocks stay unverified even if the attempted refresh failed",
      spot: { age: 30_000, retryStatus: 503, unknown: true }, futures: { age: 31_000, retryStatus: 503, unknown: true },
      states: ["degraded", "unverified", "unverified"], attempts: [2, 2],
      spotAge: null, futuresAge: null, futuresSnapshotAge: 31_000,
    },
    {
      name: "missing usable quotes remain an unavailable or degraded feed for their original reason",
      spot: { initialStatus: 503 }, futures: { age: 1_000, missing: true },
      states: ["degraded", "unavailable", "degraded"], attempts: [1, 1],
      futuresAge: 1_006, futuresSnapshotAge: 1_000,
    },
    {
      name: "unknown spot provider clock with no retry and unavailable futures remains unverified",
      spot: { age: null }, futures: { initialStatus: 503 },
      states: ["unverified", "unverified", "unavailable"], attempts: [1, 1], spotAge: null,
    },
    {
      name: "a known unusable response remains unavailable, not degraded",
      spot: { initialStatus: 503 }, futures: { initialStatus: 503 },
      states: ["unavailable", "unavailable", "unavailable"], attempts: [1, 1],
    },
  ];

  function reply(sequence, mode, symbols, offset, category) {
    const status = sequence > 1 ? mode.retryStatus : mode.initialStatus;
    if (status >= 400) return new Response("", { status });
    const age = sequence > 1 ? 20 : mode.age;
    const time = age == null ? undefined : now - age;
    const data = quotes(mode.missing ? symbols.slice(0, -1) : symbols, category, "100.000123", mode.unknown ? null : (time ?? now) - offset);
    return envelope(time, data);
  }

  for (const fixture of scenarios) await t.test(fixture.name, async t => {
    now += 200_000;
    const observed = { SPOT: [], "USDT-FUTURES": [] };
    const paths = [];
    t.mock.method(globalThis, "fetch", async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.origin, "https://api.bitget.com");
      const path = url.pathname.replace(/^\/api\/v3/, "") + url.search;
      paths.push(path);
      if (path === "/market/instruments?category=SPOT") return envelope(now, listings);
      if (path === "/reality/market/stock-info" || path === "/reality/market/states") return envelope(now, []);
      assert.ok(path === spotEnvelope || path === futuresEnvelope);
      const category = path === spotEnvelope ? "SPOT" : "USDT-FUTURES";
      const calls = observed[category];
      calls.push({ revalidate: init.next?.revalidate, cache: init.cache });
      return path === spotEnvelope
        ? reply(calls.length, fixture.spot, spotSymbols, 3, category)
        : reply(calls.length, fixture.futures, futuresSymbols, 6, category);
    });
    const response = await GET();
    const { providers } = await response.json();
    const { bitget, ...others } = providers;
    const [overall, spotState, futuresState] = fixture.states;
    const [spotCalls, futuresCalls] = fixture.attempts;
    const unavailableSpot = spotState === "unavailable";
    const unavailableFutures = futuresState === "unavailable";
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Object.keys(providers), ["bitget", "qwen", "supabase", "nightwatchScheduler"]);
    assert.deepEqual(Object.values(others).map(Object.keys), [["state"], ["state"], ["state"]]);
    assert.deepEqual(Object.keys(bitget), [
      "state", "ageMs", "staleAfterMs", "assets", "reality", "quoteFreshness", "sessionMetadata", "assetMetadata", "spot", "stockPerpetuals",
    ]);
    assert.deepEqual(Object.keys(bitget.spot), ["state", "ageMs", "staleAfterMs", "quoteFreshness"]);
    assert.deepEqual(Object.keys(bitget.stockPerpetuals), ["state", "available", "expected", "ageMs", "staleAfterMs", "quoteFreshness"]);
    assert.deepEqual([bitget.state, bitget.spot.state, bitget.stockPerpetuals.state], [overall, spotState, futuresState]);
    assert.equal(bitget.assets, unavailableSpot ? 0 : spotSymbols.length);
    assert.equal(bitget.reality, unavailableSpot || fixture.spotStale || fixture.spotAge == null ? 0 : 1);
    assert.equal(bitget.ageMs, unavailableSpot ? null : 0);
    assert.equal(bitget.spot.ageMs, bitget.ageMs);
    assert.equal(bitget.stockPerpetuals.ageMs, fixture.futuresSnapshotAge ?? null);
    assert.equal(bitget.stockPerpetuals.available, unavailableFutures ? 0 : futuresSymbols.length - Number(Boolean(fixture.futures.missing)));
    assert.equal(bitget.stockPerpetuals.expected, unavailableFutures ? 0 : futuresSymbols.length);
    assert.equal(bitget.staleAfterMs, 120_000);
    assert.equal(bitget.spot.staleAfterMs, 120_000);
    assert.equal(bitget.stockPerpetuals.staleAfterMs, 120_000);
    assert.equal(bitget.sessionMetadata, unavailableSpot ? "unavailable" : "empty");
    assert.equal(bitget.assetMetadata, unavailableSpot ? "unavailable" : "available");

    assert.deepEqual(bitget.spot.quoteFreshness, bitget.quoteFreshness);
    if (unavailableSpot) assert.equal(bitget.quoteFreshness, null);
    else if (fixture.spotAge == null) assert.deepEqual(bitget.quoteFreshness, {
      state: "unverified", total: 2, fresh: 0, stale: 0, unverified: 2, newestAgeMs: null, oldestAgeMs: null,
    });
    else if (fixture.spotStale) assert.deepEqual(bitget.quoteFreshness, {
      state: "stale", total: 2, fresh: 0, stale: 2, unverified: 0, newestAgeMs: fixture.spotAge, oldestAgeMs: fixture.spotAge + 1,
    });
    else assert.deepEqual(bitget.quoteFreshness, freshEvidence(2, fixture.spotAge));

    if (unavailableFutures) assert.equal(bitget.stockPerpetuals.quoteFreshness, null);
    else if (fixture.futuresAge == null) assert.deepEqual(bitget.stockPerpetuals.quoteFreshness, {
      state: "unverified", total: futuresCount, fresh: 0, stale: 0, unverified: futuresCount, newestAgeMs: null, oldestAgeMs: null,
    });
    else if (fixture.futures.missing) assert.deepEqual(bitget.stockPerpetuals.quoteFreshness, {
      ...freshEvidence(futuresCount - 1, fixture.futuresAge), state: "partial", total: futuresCount, unverified: 1,
    });
    else assert.deepEqual(bitget.stockPerpetuals.quoteFreshness, freshEvidence(futuresCount, fixture.futuresAge));

    const cachedAttempt = { revalidate: 12, cache: undefined };
    const bypassAttempt = { revalidate: undefined, cache: "no-store" };
    assert.deepEqual(observed.SPOT, spotCalls === 1 ? [cachedAttempt] : [cachedAttempt, bypassAttempt]);
    assert.deepEqual(observed["USDT-FUTURES"], futuresCalls === 1 ? [cachedAttempt] : [cachedAttempt, bypassAttempt]);
    assert.equal(paths.filter(path => path === "/reality/market/stock-info").length, 1);
    assert.equal(paths.filter(path => path === "/reality/market/states").length, 1);
    const listingsRequests = paths.filter(path => path === "/market/instruments?category=SPOT").length;
    assert.ok(listingsRequests <= 1);
    assert.equal(paths.length, spotCalls + futuresCalls + listingsRequests + 2);
  });

  await t.test("a pending failed retry cannot mark another healthy request degraded", async t => {
    let releaseFallback;
    let markStarted;
    const fallbackResponse = new Promise(resolve => { releaseFallback = resolve; });
    const fallbackStarted = new Promise(resolve => { markStarted = resolve; });
    let spotInitialCalls = 0;
    let spotBypassCalls = 0;
    t.mock.method(globalThis, "fetch", async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.origin, "https://api.bitget.com");
      const path = url.pathname.replace(/^\/api\/v3/, "") + url.search;
      if (path === "/market/instruments?category=SPOT") return envelope(now, listings);
      if (path === "/reality/market/stock-info" || path === "/reality/market/states") return envelope(now, []);
      if (path === futuresEnvelope) return reply(1, { age: 1_000 }, futuresSymbols, 6, "USDT-FUTURES");
      assert.equal(path, spotEnvelope);
      if (init.cache === "no-store") {
        spotBypassCalls += 1;
        markStarted();
        return fallbackResponse;
      }
      spotInitialCalls += 1;
      return reply(1, { age: spotInitialCalls === 1 ? 30_000 : 1_000 }, spotSymbols, 3, "SPOT");
    });
    const failedRequest = GET();
    try {
      await fallbackStarted;
      const { providers: { bitget: healthy } } = await (await GET()).json();
      assert.equal(healthy.state, "available");
      assert.deepEqual(healthy.quoteFreshness, freshEvidence(2, 1_003));
    } finally {
      releaseFallback(new Response("", { status: 503 }));
    }
    const { providers: { bitget: degraded } } = await (await failedRequest).json();
    assert.equal(degraded.state, "degraded");
    assert.deepEqual(degraded.quoteFreshness, freshEvidence(2, 30_003));
    assert.equal(spotInitialCalls, 2);
    assert.equal(spotBypassCalls, 1);
  });
});
