import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";

const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/instrument-identity") {
    return { url: new URL("../lib/instrument-identity.ts", import.meta.url).href, shortCircuit: true };
  }
  if (specifier === "@/lib/bitget-market") {
    const fixture = "export const getBitgetMarketUniverse = async () => globalThis.__marketHealthFixture;";
    return { url: `data:text/javascript,${encodeURIComponent(fixture)}`, shortCircuit: true };
  }
  return nextResolve(specifier, context);
} });
const route = await import("../app/api/system/health/route.ts");
hooks.deregister();

function marketFixture(now, timestamps) {
  const assets = timestamps.map(({ timestamp, price = 100 }) => ({ providerTimestamp: timestamp, lastPrice: price }));
  return {
    generatedAt: now - 40,
    staleAfterMs: 120_000,
    coverage: { total: assets.length, rTokens: 1 },
    marketSessionStatus: "available",
    metadataStatus: "available",
    assets,
  };
}

test("system health reports stale provider quotes despite a recent local snapshot", async (t) => {
  const now = Date.parse("2026-12-03T10:00:00.000Z");
  t.mock.method(Date, "now", () => now);
  globalThis.__marketHealthFixture = marketFixture(now, [
    { timestamp: now - 746_000 },
    { timestamp: now - 745_000 },
    { timestamp: null },
  ]);

  const response = await route.GET();
  const health = await response.json();
  assert.equal(response.status, 200);
  assert.equal(health.providers.bitget.ageMs, 40);
  assert.equal(health.providers.bitget.state, "stale");
  assert.deepEqual(health.providers.bitget.quoteFreshness, {
    state: "stale",
    total: 3,
    fresh: 0,
    stale: 2,
    unverified: 1,
    newestAgeMs: 745_000,
    oldestAgeMs: 746_000,
  });
});

test("system health marks mixed and unverified quote coverage explicitly", async (t) => {
  const now = Date.parse("2026-12-03T10:00:00.000Z");
  t.mock.method(Date, "now", () => now);

  globalThis.__marketHealthFixture = marketFixture(now, [
    { timestamp: now - 1_000 },
    { timestamp: now - 120_001 },
    { timestamp: now + 60_001 },
  ]);
  const partial = await (await route.GET()).json();
  assert.equal(partial.providers.bitget.state, "degraded");
  assert.deepEqual(partial.providers.bitget.quoteFreshness, {
    state: "partial",
    total: 3,
    fresh: 1,
    stale: 1,
    unverified: 1,
    newestAgeMs: 1_000,
    oldestAgeMs: 120_001,
  });

  globalThis.__marketHealthFixture = marketFixture(now, [
    { timestamp: null },
    { timestamp: now + 60_001 },
  ]);
  const unverified = await (await route.GET()).json();
  assert.equal(unverified.providers.bitget.state, "unverified");
  assert.equal(unverified.providers.bitget.quoteFreshness.state, "unverified");
  assert.equal(unverified.providers.bitget.quoteFreshness.newestAgeMs, null);
});

test("system health UI explains quote freshness separately from snapshot age", async () => {
  const [view, styles] = await Promise.all([
    readFile(new URL("../app/ui/system-health.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);
  assert.ok(view.includes('state === "degraded" ? "Degraded"'));
  assert.ok(view.includes('state === "unverified" ? "Unverified"'));
  assert.ok(view.includes("Quotes: ${providers.bitget.quoteFreshness.fresh.toLocaleString()} fresh"));
  assert.ok(view.includes("oldest ${Math.floor(providers.bitget.quoteFreshness.oldestAgeMs / 1000)}s"));
  assert.ok(styles.includes(".system-state.degraded i,.system-state.unverified i{background:var(--amber)}"));
});
