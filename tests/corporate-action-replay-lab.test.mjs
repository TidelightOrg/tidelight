import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  buildCorporateActionReplayProof,
  EXAMPLE_CORPORATE_ACTION_REPLAY,
  runCorporateActionReplay,
} from "../lib/corporate-action-replay.ts";

const data = () => structuredClone(EXAMPLE_CORPORATE_ACTION_REPLAY);

test("builds a split-adjusted history from exact user inputs and exports a reproducible, non-executable proof", async () => {
  const source = data();
  const result = runCorporateActionReplay(source);
  assert.equal(result.status, "adjusted");
  assert.equal(result.affectedCandles, 4);
  assert.equal(result.inputProvenance, "supplied_not_independently_verified");
  assert.equal(result.candles[0].close, source.candles[0].close / 2);
  assert.equal(result.candles[0].volume, source.candles[0].volume * 2);
  assert.equal(result.candles[0].turnover, source.candles[0].turnover);
  assert.deepEqual(result.candles.at(-1), source.candles.at(-1));
  assert.deepEqual(result.originalCandles, source.candles);
  const proof = await buildCorporateActionReplayProof(source, result);
  assert.deepEqual(proof, await buildCorporateActionReplayProof(source, result));
  assert.equal(proof.inputSha256.length, createHash("sha256").digest("hex").length);
  assert.notEqual(proof.inputSha256, proof.outputSha256);
  assert.equal(proof.writesPerformed, 0);
  assert.equal(proof.executionEligible, false);
});

test("fails closed on a different venue, ticker, instrument product, or ambiguous same-time terms", () => {
  for (const wrong of [
    source => { source.events[0].venue = "ARCX"; },
    source => { source.events[0].nativeInstrumentId = "DIFFERENT"; },
    source => { source.events[0].underlyingAssetId = "isin:US67066G1040"; },
    source => { source.events[0].product = "stock-perpetual"; },
    source => { source.instrument.unitBasis = "tokenized_product"; },
    source => { source.events.push({ ...source.events[0], actionId: "another-split", ratio: { newShares: 3, oldShares: 1 } }); },
  ]) {
    const s = data();
    wrong(s);
    assert.throws(() => runCorporateActionReplay(s), /same cash instrument|share-equivalent|contradictory|time/i);
  }
});

test("an unconfirmed time, provider-adjusted candles, or a candle spanning the action never creates a simulated price edit", () => {
  for (const update of [
    source => { source.events[0].effectiveAtMs = null; source.events[0].effectiveTimeBasis = "date_only"; source.events[0].effectiveSession = "unknown"; },
    source => { source.history.priceBasis = "provider_adjusted"; },
    source => { source.events[0].effectiveAtMs += 1_000; },
  ]) {
    const s = data();
    update(s);
    const result = runCorporateActionReplay(s);
    assert.equal(result.status, "blocked");
    assert.equal(result.affectedCandles, 0);
    assert.deepEqual(result.candles, s.candles);
  }
});

test("rejects overlapping intervals, data after the cutoff and events claimed in unsafe source files", () => {
  for (const mutation of [
    value => { value.candles[1].timestamp = value.candles[0].timestamp + 1; },
    value => { value.asOf = "2025-01-06T14:30:00.000Z"; },
    value => { value.history.retrievedAt = "2025-02-01T00:00:00.000Z"; },
    value => { value.events[0].source.url = "https://bad:secret@example.test/report"; },
    value => { value.events[0].source.retrievedAt = "2025-01-06T15:00:00"; },
  ]) {
    const s = data();
    mutation(s);
    assert.throws(() => runCorporateActionReplay(s), /overlap|cutoff|clock|source/i);
  }
});

test("dividend announcements remain separate, including when a split is also applied", () => {
  const s = data();
  const base = { ...s.events[0] };
  delete base.ratio;
  s.events.push({ ...base, actionId: "example-dividend-otherwise-same-instrument", kind: "cash_dividend", dividend: {
    amountPerShare: "0.22", currency: "USD", exDate: base.effectiveDate,
  } });
  const result = runCorporateActionReplay(s);
  assert.equal(result.status, "adjusted");
  assert.ok(result.events.some(item => item.kind === "cash_dividend" && item.outcome === "skipped"));
});

test("renamed split records cannot double-apply in one venue session or reuse the same cited record on another date", () => {
  const s = data();
  const first = s.events[0];
  s.events.push({ ...first, actionId: "duplicate-split", effectiveAtMs: first.effectiveAtMs + s.history.intervalMs });
  assert.throws(() => runCorporateActionReplay(s), /duplicate|contradictory/);
  s.asOf = "2025-01-07T18:00:00.000Z";
  s.events[1].effectiveDate = "2025-01-07";
  s.events[1].effectiveAtMs = first.effectiveAtMs + 86_400_000;
  assert.throws(() => runCorporateActionReplay(s), /duplicate|contradictory/);
  s.events[1].source = { ...first.source, recordId: "genuine-second-split" };
  const twoDistinct = runCorporateActionReplay(s);
  assert.equal(twoDistinct.status, "adjusted");
  assert.equal(twoDistinct.candles[0].close, 49.5);
});

test("rejects a non-venue timezone, a mislabeled open, and derived conduct even with a supplied rule URL", () => {
  const s = data();
  s.events[0].effectiveTimeZone = "Asia/Tokyo";
  s.events[0].effectiveDate = "2025-01-07";
  assert.throws(() => runCorporateActionReplay(s), /America\/New_York/);
  const labeled = data();
  labeled.events[0].effectiveSession = "regular_open";
  assert.throws(() => runCorporateActionReplay(labeled), /09:30/);
  labeled.events[0].effectiveTimeBasis = "venue_session_rule";
  labeled.events[0].effectiveTimeEvidence = { ...labeled.events[0].source, recordId: "unverified-rule" };
  assert.throws(() => runCorporateActionReplay(labeled), /does not derive times/);
});

test("proof ignores unrecognized input fields and disallows credential-bearing or query-bearing citation URLs", async () => {
  const s = data();
  const baseline = await buildCorporateActionReplayProof(s, runCorporateActionReplay(s));
  s.events[0].ratio.ignored = { credential: "secret-ratio-value" };
  s.events[0].source.extra = "secret-source-value";
  s.history.extra = "secret-history-value";
  s.ignored = "secret-top-level";
  const result = runCorporateActionReplay(s);
  assert.equal(result.events[0].reason, "split_adjusted_supplied_history_before_exact_effective_instant");
  const proof = await buildCorporateActionReplayProof(s, result);
  assert.deepEqual(proof, baseline);
  assert.doesNotMatch(JSON.stringify(proof), /secret-|verified_unadjusted/);
  for (const url of [
    "https://example.com/cite?api_key=sensitive", "https://example.com/cite#secret", "https://user:secret@example.com/cite",
    "https://127.0.0.1/cite", "https://id.internal/cite", "https://example.com:8989/cite",
  ]) {
    const changed = data();
    changed.events[0].source.url = url;
    assert.throws(() => runCorporateActionReplay(changed), /source URL is unsafe/);
    changed.events[0].source.url = "https://example.com/cite";
    changed.history.sourceUrl = url;
    assert.throws(() => runCorporateActionReplay(changed), /public HTTPS history URL/);
  }
});
