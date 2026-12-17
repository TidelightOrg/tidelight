import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/bitget-market") {
      return { url: "data:text/javascript,export const getBitgetMarketUniverse=async()=>globalThis.catalogFixture", shortCircuit: true };
    }
    if (specifier === "@/lib/landing-markets") {
      return { url: new URL("../lib/landing-markets.ts", import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const { GET } = await import("../app/api/market/universe/route.ts");
hooks.deregister();

test("the homepage gets five distinct verified links and the original market endpoint retains its complete catalog", async () => {
  const make = (ticker, symbol = ticker + "USDT") => ({
    symbol, underlyingTicker: ticker, kind: "rtoken", isReality: true, logoUrl: null, lastPrice: 180,
  });
  const eligible = ["NVDA", "MSFT", "AAPL", "AMZN", "AMD", "META"].map(ticker => make(ticker));
  globalThis.catalogFixture = { generatedAt: 12345, coverage: { rTokens: 128, listedRTokens: 139 }, assets: [
    { ...make("BTC"), kind: "crypto" }, { ...make("COIN"), isReality: false }, make(null, "EMPTY"),
    eligible[0], make("NVDA", "ANOTHER"), ...eligible.slice(1),
  ] };
  const endpoint = "https://tidelight.app/api/market/universe";
  try {
    const preview = await GET(new Request(endpoint + "?view=landing"));
    assert.deepEqual(await preview.json(), { count: 139, assets: eligible.slice(0, 5).map(asset => ({
      symbol: asset.symbol, ticker: asset.underlyingTicker, logoUrl: null,
    })) });
    const catalog = await GET(new Request(endpoint));
    assert.deepEqual(await catalog.json(), { ...globalThis.catalogFixture, marketCategory: "SPOT" });
  } finally {
    delete globalThis.catalogFixture;
  }
});
