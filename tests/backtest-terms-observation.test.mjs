import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";

const universe = ["NVDAUSDT", "AAPLUSDT", "TSLAUSDT"];
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "@/lib/bitget-market") return { url: `data:text/javascript,${encodeURIComponent(`export const STOCK_PERP_UNIVERSE=${JSON.stringify(universe)};`)}`, shortCircuit: true };
  return next(specifier, context);
} });
const { BACKTEST_TERMS_OBSERVATION_VERSION, createBacktestTermsObservationRows } = await import("../lib/backtest-terms-observation.ts");
hook.deregister();

const capturedAt = Date.UTC(2026, 11, 5, 12, 0, 0);
function input(symbol, overrides = {}) {
  const providerTimestamp = capturedAt - 10_000;
  const receivedAt = capturedAt - 8_000;
  const specification = {
    symbol,
    baseCoin: symbol.replace(/USDT$/, ""),
    quoteCoin: "USDT",
    symbolType: "perpetual",
    symbolStatus: "normal",
    makerFeeRate: "0.0002",
    takerFeeRate: "0.0006",
    sizeMultiplier: "0.01",
  };
  const tiers = [{ symbol, level: "1", startUnit: "0", endUnit: "100000", leverage: "20", keepMarginRate: "0.01" }];
  return {
    symbol,
    contract: { specification, providerTimestamp, receivedAt },
    positionTiers: { tiers, providerTimestamp: providerTimestamp + 1_000, receivedAt: receivedAt + 1_000 },
    ...overrides,
  };
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value;
    return `{${Object.keys(record).filter(key => record[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

test("versioned daily observation is complete, canonical, and fingerprinted", () => {
  const inputs = universe.map(symbol => input(symbol));
  const rows = createBacktestTermsObservationRows(inputs, capturedAt);
  assert.equal(BACKTEST_TERMS_OBSERVATION_VERSION, "bitget-terms-observation-v1");
  assert.deepEqual(rows.map(row => row.symbol), universe);
  assert.ok(rows.every(row => row.capture_date === "2026-12-05" && row.capture_version === BACKTEST_TERMS_OBSERVATION_VERSION));
  assert.ok(rows.every(row => /^[0-9a-f]{64}$/.test(row.contract_fingerprint) && /^[0-9a-f]{64}$/.test(row.position_tier_fingerprint) && /^[0-9a-f]{64}$/.test(row.observation_digest)));
  assert.ok(rows.every(row => row.contract_provider_at < row.captured_at && row.tier_provider_at < row.captured_at));
  assert.deepEqual(createBacktestTermsObservationRows([...inputs].reverse(), capturedAt), rows);
});

test("fingerprints match the JSON payload persisted by the database", () => {
  const inputs = universe.map(symbol => input(symbol));
  inputs[0].contract.specification.optionalLimit = undefined;
  const [row] = createBacktestTermsObservationRows(inputs, capturedAt);
  const persistedSpecification = JSON.parse(JSON.stringify(row.contract_specification));
  const { observation_digest: digest, ...observation } = row;
  const persistedObservation = JSON.parse(JSON.stringify(observation));
  assert.equal(row.contract_fingerprint, createHash("sha256").update(stableJson(persistedSpecification)).digest("hex"));
  assert.equal(digest, createHash("sha256").update(stableJson(persistedObservation)).digest("hex"));
});

test("observation capture rejects incomplete, duplicate, unsupported, stale, or malformed source data", () => {
  const inputs = universe.map(symbol => input(symbol));
  assert.throws(() => createBacktestTermsObservationRows(inputs.slice(1), capturedAt), /complete capture/);
  assert.throws(() => createBacktestTermsObservationRows([inputs[0], inputs[0], inputs[2]], capturedAt), /duplicate or unsupported/);
  assert.throws(() => createBacktestTermsObservationRows([...inputs.slice(0, 2), input("ACNUSDT")], capturedAt), /duplicate or unsupported/);
  const stale = universe.map(symbol => input(symbol));
  stale[0].contract.providerTimestamp = capturedAt - 130_000;
  assert.throws(() => createBacktestTermsObservationRows(stale, capturedAt), /invalid or stale contract/);
  const malformed = universe.map(symbol => input(symbol));
  malformed[0].positionTiers.tiers[0].keepMarginRate = "1";
  assert.throws(() => createBacktestTermsObservationRows(malformed, capturedAt), /invalid or stale position-tier/);
});
