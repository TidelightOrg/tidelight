import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  const aliases = {
    "@/lib/bitget-instrument-catalog": "../lib/bitget-instrument-catalog.ts",
    "@/lib/discovered-perpetual-context": "../lib/discovered-perpetual-context.ts",
    "@/lib/sec-fundamentals": "../lib/sec-fundamentals.ts",
  };
  if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
  if (aliases[specifier]) return { url: new URL(aliases[specifier], import.meta.url).href, shortCircuit: true };
  return nextResolve(specifier, context);
} });
const { GET } = await import("../app/api/market/instrument-context/[symbol]/route.ts");
const { resetBitgetInstrumentCatalogCache } = await import("../lib/bitget-instrument-catalog.ts");
hooks.deregister();

const spotRows = [{ category: "SPOT", symbol: "RNVDAUSDT", baseCoin: "rNVDA", quoteCoin: "USDT", fullName: "NVIDIA", symbolType: "stock", instrumentType: "stock", marketRegion: "US", isin: "US67066G1040", isReality: "yes", status: "online" }];
const futuresRows = [
  { category: "USDT-FUTURES", symbol: "METAUSDT", baseCoin: "META", quoteCoin: "USDT", fullName: "Meta Platforms, Inc.", symbolType: "stock", instrumentType: "stock", marketRegion: "US", isin: "US30303M1027", type: "perpetual", maxLeverage: "100", status: "online" },
  { category: "USDT-FUTURES", symbol: "NVDAUSDT", baseCoin: "NVDA", quoteCoin: "USDT", fullName: "NVIDIA Corporation", symbolType: "stock", instrumentType: "stock", marketRegion: "US", isin: "US67066G1040", type: "perpetual", maxLeverage: "100", status: "online" },
];

function fixtureFetch({ feedMode = "current", issuerMode = "current" } = {}) {
  const secRequests = [];
  return {
    secRequests,
    fetch: async (url) => {
      const parsed = new URL(url);
      if (parsed.hostname === "api.bitget.com") {
        if (feedMode === "rate-limited") return new Response("{}", { status: 429 });
        const empty = feedMode === "empty";
        const timestamp = Date.now() - (feedMode === "stale" ? 8 * 60 * 60 * 1000 : 0);
        const category = parsed.searchParams.get("category");
        const rows = empty ? [] : parsed.pathname.endsWith("/reality/market/stock-info")
          ? [{ symbol: "RNVDAUSDT", code: "NVDA" }]
          : category === "SPOT" ? spotRows : futuresRows;
        return Response.json({ code: "00000", requestTime: timestamp, data: rows });
      }
      secRequests.push(String(url));
      if (issuerMode === "error") return new Response("{}", { status: 503 });
      if (parsed.pathname.endsWith("company_tickers.json")) return Response.json({
        meta: { cik_str: 1326801, ticker: "META", title: "Meta Platforms, Inc." },
        nvidia: { cik_str: 1045810, ticker: "NVDA", title: "NVIDIA Corporation" },
      });
      if (parsed.pathname.includes("/submissions/CIK0001326801")) return Response.json({ cik: "0001326801", name: "Meta Platforms, Inc.", exchanges: ["Nasdaq", "Nasdaq"] });
      if (parsed.pathname.includes("/submissions/CIK0001045810")) return Response.json({ cik: "0001045810", name: "NVIDIA Corporation", exchanges: ["Nasdaq"] });
      throw new Error(`unexpected fixture URL ${url}`);
    },
  };
}

async function getContext(symbol) {
  const response = await GET(new Request(`https://tidelight.test/api/market/instrument-context/${symbol}`), { params: Promise.resolve({ symbol }) });
  return { response, body: await response.json() };
}

test("selected-symbol requests switch exact Bitget and SEC context without stale state crossing symbols", async t => {
  resetBitgetInstrumentCatalogCache();
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; resetBitgetInstrumentCatalogCache(); });
  const fixture = fixtureFetch();
  globalThis.fetch = fixture.fetch;

  const meta = await getContext("METAUSDT");
  assert.equal(meta.response.status, 200);
  assert.equal(meta.body.instrument.symbol, "METAUSDT");
  assert.equal(meta.body.issuer.ticker, "META");
  assert.equal(meta.body.issuer.exchange, "Nasdaq");
  assert.equal(meta.body.issuer.exchangeRecordCount, 2);
  assert.equal(Object.hasOwn(meta.body, "issuerLookupTicker"), false, "internal ticker lookup hint is not exposed");

  const nvda = await getContext("NVDAUSDT");
  assert.equal(nvda.body.instrument.symbol, "NVDAUSDT");
  assert.equal(nvda.body.instrument.underlying.symbol, "NVDA");
  assert.equal(nvda.body.issuer.ticker, "NVDA");
  assert.notEqual(nvda.body.issuer.cik, meta.body.issuer.cik);
});

test("stale, empty, and rate-limited discovery states never trigger SEC issuer lookup", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; resetBitgetInstrumentCatalogCache(); });
  for (const [feedMode, expectedStatus] of [["stale", "stale"], ["empty", "empty"], ["rate-limited", "unavailable"]]) {
    resetBitgetInstrumentCatalogCache();
    const fixture = fixtureFetch({ feedMode });
    globalThis.fetch = fixture.fetch;
    const { response, body } = await getContext("METAUSDT");
    assert.equal(response.status, 200, feedMode);
    assert.equal(body.catalog.status, expectedStatus, feedMode);
    assert.equal(body.identity.status, "unknown", feedMode);
    assert.equal(body.issuer, null, feedMode);
    assert.equal(fixture.secRequests.length, 0, feedMode);
  }
});

test("SEC request errors remain an unknown identity with no stale issuer claim", async t => {
  resetBitgetInstrumentCatalogCache();
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; resetBitgetInstrumentCatalogCache(); });
  const fixture = fixtureFetch({ issuerMode: "error" });
  globalThis.fetch = fixture.fetch;
  const { response, body } = await getContext("METAUSDT");
  assert.equal(response.status, 200);
  assert.equal(body.catalog.status, "available");
  assert.equal(body.identity.status, "unknown");
  assert.equal(body.issuer, null);
  assert.match(body.identity.reason, /SEC issuer ticker/);
});

test("UI fetch follows selected symbol, aborts the previous request, and does not feed action eligibility", () => {
  const card = readFileSync(new URL("../app/ui/discovered-perpetual-context.tsx", import.meta.url), "utf8");
  const station = readFileSync(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8");
  const strategy = readFileSync(new URL("../app/ui/strategy-lab.tsx", import.meta.url), "utf8");
  const backtest = readFileSync(new URL("../app/api/strategies/backtest/route.ts", import.meta.url), "utf8");
  assert.match(card, /encodeURIComponent\(symbol\)/);
  assert.match(card, /\[symbol, enabled, requestKey\]/);
  assert.match(card, /controller\?\.abort\(\)/);
  assert.match(card, /window\.setInterval\(\(\) => void refresh\(\), 60_000\)/);
  assert.match(card, /session\.status === "closed" \? "Closed"/);
  assert.match(card, /setState\(\{ requestKey, status: "unavailable" \}\)/);
  assert.match(station, /STOCK_PERP_UNIVERSE\.map/);
  assert.match(strategy, /stockPerpSet/);
  assert.match(strategy, /enabled=\{marketCategory === "USDT-FUTURES"\}/);
  assert.doesNotMatch(backtest, /discovered-perpetual-context|instrument-context/);
  assert.doesNotMatch(card, /<button|method:\s*"POST"|simulationEligible|ordersEnabled/);
});
