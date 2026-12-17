import assert from "node:assert/strict";
import test from "node:test";
import { normalizeDiaEquitySnapshot, prepareDiaEquityRead } from "../lib/dia-equity-oracle.ts";

const now = 1_800_000_000_000;
const assetId = "isin:US0000000010";
const symbol = "TEST";
const keys = ["TEST_is_paused", "TEST", "TEST_is_market_open", "TEST_corporate_event_live"];
const contractAddress = "0x" + "12".repeat(20);
const blockHash = "0x" + "34".repeat(32);

function fixture() {
  const evidence = {
    product: "dia_24_7_equity", chainId: 1050, contractAddress, symbol, assetId,
    sourceUrl: "https://www.diadata.org/fixtures/example-only", observedAtMs: now - 600_000,
    validFromMs: now - 600_000, expiresAtMs: now + 600_000,
  };
  const request = {
    symbol, assetId, evaluatedAtMs: now,
    binding: { ...evidence, verified: true, assetClass: "equity" },
    permission: { ...evidence, status: "approved", scope: "internal_research" },
  };
  const snapshot = {
    observedAtMs: now - 1_000,
    readings: keys.map((key, index) => ({
      key, chainId: 1050, contractAddress, blockHash, timestampSeconds: String(now / 1000 - 5),
      rawValue: [0n, "123456000000000000001", "1", 0n][index],
    })),
  };
  return { request, snapshot };
}

function checkUnavailable(request, snapshot, expected) {
  const res = normalizeDiaEquitySnapshot(request, snapshot);
  assert.equal(res.status, "unavailable");
  if (expected) assert.equal(res.reason, expected);
  assert.deepEqual(Object.keys(res).sort(), ["reason", "status"]);
}

test("only an exact, effective and separately authorized equity feed can prepare a read", () => {
  const { request } = fixture();
  const plan = prepareDiaEquityRead(request);
  assert.equal(plan.status, "ready");
  assert.equal(plan.method, "getValue");
  assert.equal(plan.chainId, 1050);
  assert.deepEqual(plan.keys, keys);
  for (const field of ["permission", "binding"]) {
    for (const changes of [
      null, { symbol: "OTHER" }, { assetId: "isin:US0000000020" }, { chainId: 10050 },
      { contractAddress: "0x" + "99".repeat(20) }, { product: "other" },
      { sourceUrl: "https://diadata.org.example/path" }, { sourceUrl: "https://user@diadata.org/eg" },
      { sourceUrl: "http://diadata.org/eg" }, { sourceUrl: "https://diadata.org/" },
      { validFromMs: now + 1 }, { observedAtMs: now + 1 }, { expiresAtMs: now }, { expiresAtMs: null },
    ]) {
      const input = { ...request, [field]: changes && { ...request[field], ...changes } };
      assert.equal(prepareDiaEquityRead(input).status, "unavailable", JSON.stringify(changes));
      checkUnavailable(input, fixture().snapshot);
    }
  }
  for (const edit of [
    x => { x.binding.verified = false; }, x => { x.binding.assetClass = "etf"; },
    x => { x.permission.status = "review_required"; }, x => { x.permission.status = "denied"; },
    x => { x.permission.scope = "public_quote_comparison"; }, x => { x.evaluatedAtMs = Infinity; },
    x => { x.binding.contractAddress = x.permission.contractAddress = "0x" + "0".repeat(40); },
    x => { x.symbol = x.binding.symbol = x.permission.symbol = "TEST_is_paused"; },
    x => { x.assetId = x.binding.assetId = x.permission.assetId = "symbol:TEST"; },
  ]) {
    const input = fixture().request;
    edit(input);
    assert.equal(prepareDiaEquityRead(input).status, "unavailable", String(edit));
  }
});

test("regular-window oracle values are exact USD references, never equity trades or redistributable quotes", () => {
  const { request, snapshot } = fixture();
  const res = normalizeDiaEquitySnapshot(request, snapshot);
  assert.equal(res.status, "indicative");
  assert.equal(res.priceUsdPerShare, "123.456000000000000001");
  assert.equal(res.session, "regular_window");
  assert.equal(res.sourceClass, "equity_or_token_fallback");
  assert.equal(res.providerTimestampMs, now - 5_000);
  assert.equal(res.observedAtMs, now - 1_000);
  assert.equal(res.blockHash, blockHash);
  assert.equal(res.assetId, assetId);
  assert.equal(res.basis, "oracle_reference");
  assert.equal(res.isEquityTrade, false);
  assert.equal(res.publicDistributionAllowed, false);
  assert.deepEqual(res.binding, request.binding);
  assert.deepEqual(res.permission, request.permission);
  assert.doesNotThrow(() => JSON.stringify(res));
});

test("an off-hours median stays distinct from a stock trade, even for aligned or reordered reads", () => {
  const { request, snapshot } = fixture();
  snapshot.readings[2].rawValue = 0n;
  for (const [raw, expected] of [
    [1n, "0.000000000000000001"], ["1000000000000000000", "1"],
    [(1n << 128n) - 1n, "340282366920938463463.374607431768211455"],
  ]) {
    snapshot.readings[1].rawValue = raw;
    const result = normalizeDiaEquitySnapshot(request, { ...snapshot, readings: [...snapshot.readings].reverse() });
    assert.equal(result.session, "off_hours");
    assert.equal(result.sourceClass, "token_market_median");
    assert.equal(result.isEquityTrade, false);
    assert.equal(result.priceUsdPerShare, expected);
  }
});

test("a pause or event window suppresses all values and a pause takes precedence", () => {
  const { request, snapshot } = fixture();
  snapshot.readings[3].rawValue = "1";
  checkUnavailable(request, snapshot, "corporate_event");
  snapshot.readings[0].rawValue = 1n;
  checkUnavailable(request, snapshot, "paused");
});

test("all four reads are required at one block and publication instant for the approved mainnet contract", () => {
  const { request } = fixture();
  checkUnavailable(request, null);
  for (const mutate of [
    x => { x.readings.pop(); }, x => { x.readings.push(x.readings[0]); },
    x => { x.readings[2] = null; }, x => { delete x.readings[0]; },
    x => { x.readings[3].key = x.readings[2].key; }, x => { x.readings[3].key = "OTHER_corporate_event_live"; },
    x => { x.readings[0].blockHash = "0x" + "00".repeat(32); },
    x => { x.readings[1].blockHash = "0x" + "99".repeat(32); },
    x => { x.readings[2].contractAddress = "0x" + "aa".repeat(20); },
    x => { x.readings[0].chainId = 10050; }, x => { x.readings[0].timestampSeconds = BigInt(now / 1000 - 6); },
    x => { x.observedAtMs = now + 1; }, x => { x.observedAtMs = now - 9_000; },
  ]) {
    const { snapshot } = fixture();
    mutate(snapshot);
    checkUnavailable(request, snapshot);
  }
});

test("fresh retrieval cannot revive stale data or cure publication before entitlement", () => {
  const { request, snapshot } = fixture();
  for (const stamp of [String(now / 1000 + 1), String(now), "0", " ", null, String(now / 1000 - 121), 1n << 128n]) {
    for (const reading of snapshot.readings) reading.timestampSeconds = stamp;
    checkUnavailable(request, snapshot);
  }
  for (const reading of snapshot.readings) reading.timestampSeconds = BigInt(now / 1000 - 120);
  assert.equal(normalizeDiaEquitySnapshot(request, snapshot).status, "indicative");
  request.permission.validFromMs = now - 119_000;
  checkUnavailable(request, snapshot, "invalid_time");
  request.permission.validFromMs = now - 600_000;
  request.binding.observedAtMs = now;
  checkUnavailable(request, snapshot, "invalid_time");
});

test("rejects scaled flags and unsafe, malformed, overflowing or nonpositive price values", () => {
  for (const [index, extra] of [[0, [2n]], [1, [0n]], [2, ["1000000000000000000"]], [3, [2n]]]) {
    const { request, snapshot } = fixture();
    for (const invalid of [...extra, undefined, NaN, 1, true, {}, ["1"], -1n, null, "1e20", "01", "1.0", " 1", "9".repeat(40), 1n << 128n]) {
      snapshot.readings[index].rawValue = invalid;
      checkUnavailable(request, snapshot, index === 1 ? "invalid_price" : "invalid_flag");
    }
  }
});

test("returned source records are narrow snapshots, not mutable operator references", () => {
  const { request, snapshot } = fixture();
  request.binding.privateNotes = "not evidence";
  request.permission.internalFile = "not evidence";
  const plan = prepareDiaEquityRead(request);
  const result = normalizeDiaEquitySnapshot(request, snapshot);
  request.binding.symbol = "CHANGED";
  request.permission.status = "denied";
  for (const data of [plan, result]) {
    assert.equal(data.binding.symbol, "TEST");
    assert.equal(data.permission.status, "approved");
    assert.equal("privateNotes" in data.binding, false);
    assert.equal("internalFile" in data.permission, false);
  }
  checkUnavailable(request, snapshot, "unverified_feed");
});
