import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { calculateTokenPriceGap, tokenPriceGapBand } from "../lib/token-price-gap.ts";
import { evaluateTokenGapTransition, measureVerifiedTokenPriceGap } from "../lib/verified-token-price-gap.ts";
import { buildMarketInstrumentId } from "../lib/market-instrument-schema.ts";
import { compareExactMarketQuotes } from "../lib/exact-market-quote-comparison.ts";

const evaluate = options => calculateTokenPriceGap({
  tokenPrice: "102", sharePrice: "200", sharesPerToken: "0.5",
  tokenCurrency: "USD", shareCurrency: "USD", ...options,
});

test("uses the adjusted reference as denominator and keeps a signed gap", () => {
  assert.deepEqual(evaluate(), {
    status: "calculated", direction: "premium", currency: "USD", tokenPrice: 102,
    referencePerToken: 100, differencePerToken: 2, differenceBps: 200,
  });
  assert.equal(evaluate({ tokenPrice: "50" }).differenceBps, -5_000);
  assert.equal(evaluate({ tokenPrice: "50" }).direction, "discount");
  assert.equal(evaluate({ tokenPrice: "100", sharePrice: "10", sharesPerToken: "2" }).differenceBps, 40_000);
});

test("fractional share ratios do not create false premiums or discounts", () => {
  const parity = evaluate({ tokenPrice: ".30", sharePrice: "3", sharesPerToken: "0.10" });
  assert.equal(parity.direction, "parity");
  assert.equal(parity.referencePerToken, 0.3);
  assert.equal(evaluate({ tokenPrice: "0.1", sharePrice: ".5", sharesPerToken: ".2" }).differenceBps, 0);
  assert.equal(evaluate({ tokenPrice: "100.000000000000000001" }).direction, "premium");
  assert.equal(evaluate({ tokenPrice: "99.999999999999999999" }).direction, "discount");
});

test("never assumes a 1:1 conversion or silently treats different currencies as equal", () => {
  for (const field of ["tokenPrice", "sharePrice", "sharesPerToken"]) {
    for (const invalid of ["", " ", "0", "-5", "NaN", "1,200", "1e2", "0x1", "1.1.1", ".0000000000000000001", "1".repeat(1000), null, false, 1, [], {}]) {
      assert.deepEqual(evaluate({ [field]: invalid }), { status: "unavailable", reason: "invalid_amount" });
    }
  }
  assert.deepEqual(evaluate({ tokenCurrency: "USDT" }), { status: "unavailable", reason: "currency_mismatch" });
  assert.deepEqual(evaluate({ tokenCurrency: "", shareCurrency: "" }), { status: "unavailable", reason: "currency_mismatch" });
});

const now = 1_800_000_000_000;
const assetId = "isin:TEST";
function observation(token) {
  const venueId = token ? "token-venue" : "reference-venue";
  const baseUnit = token ? "tTEST" : "TEST";
  const canonicalInstrumentId = token ? "token:tTEST" : assetId;
  const identity = { providerId: venueId, venueId, venueProductId: "spot", nativeInstrumentId: baseUnit + "USD" };
  const sourceUrl = "https://" + venueId + ".example";
  return {
    instrument: {
      schemaVersion: "tidelight.market-instrument/v1", id: buildMarketInstrumentId(identity), ...identity,
      instrumentType: token ? "reality_token" : "us_equity",
      underlying: token ? { assetId, assetClass: "equity", symbol: "TEST" } : null,
      sector: null, quoteCurrency: "USD", baseUnit, priceUnit: "USD", settlementCurrency: null, contract: null,
      venueStatus: "online", riskFlags: token ? ["tokenized"] : [],
      evidence: [{ kind: "catalog", sourceUrl, observedAt: new Date(now).toISOString(), providerTimestamp: null, effectiveAt: null }],
    },
    exactInstrumentMapping: { canonicalInstrumentId, verified: true, evidenceUrls: [sourceUrl] },
    quote: { value: token ? 52 : 100, basis: "midpoint", currency: "USD", baseUnit },
    source: { id: venueId, name: venueId, url: sourceUrl },
    observedAtMs: now, providerTimestampMs: now - 1_000, session: "regular",
    sessionEvidence: {
      venueId, phase: "regular", sourceUrl, observedAtMs: now, effectiveFromMs: now - 600_000, effectiveUntilMs: now + 600_000,
    },
    distributionPermission: "approved",
    distributionEvidence: {
      sourceId: venueId, canonicalInstrumentId, termsUrl: sourceUrl + "/terms", scope: "public_quote_comparison",
      observedAtMs: now, effectiveAtMs: now - 600_000, expiresAtMs: now + 600_000,
    },
  };
}

function fixture() {
  const token = observation(true);
  const reference = observation(false);
  const ratio = {
    tokenInstrumentId: token.instrument.id, referenceInstrumentId: reference.instrument.id,
    underlyingAssetId: assetId, sharesPerToken: "0.5", verified: true,
    sourceUrl: "https://issuer.example/ratio", observedAtMs: now, effectiveFromMs: now - 600_000,
    effectiveUntilMs: now + 600_000,
  };
  return { token, reference, ratio, evaluatedAtMs: now };
}

test("returns the signed reference gap and both sources without changing exact-product equivalence", () => {
  const input = fixture();
  const result = measureVerifiedTokenPriceGap(input);
  assert.equal(result.status, "verified");
  assert.equal(result.gap.differenceBps, 400);
  assert.equal(result.ratio.sourceUrl, input.ratio.sourceUrl);
  assert.equal(result.reference.providerTimestampMs, now - 1_000);
  assert.equal(result.token.distributionEvidence.sourceId, "token-venue");
  assert.equal(compareExactMarketQuotes({ left: input.token, right: input.reference, evaluatedAtMs: now }).status, "unavailable");
  input.token.quote.value = 1e-8;
  input.reference.quote.value = 2e-8;
  assert.equal(measureVerifiedTokenPriceGap(input).gap.direction, "parity");
});

test("withholds all numbers on incomplete, incompatible or stale observations and rights", () => {
  for (const mutate of [
    x => { x.token = null; }, x => { x.reference = null; },
    x => { x.token.instrument.underlying = null; },
    x => { x.token.instrument.underlying.assetId = "isin:OTHER"; },
    x => { x.token.instrument.riskFlags = ["inverse"]; },
    x => { x.token.instrument.instrumentType = "us_stock_perpetual"; },
    x => { x.reference.instrument.instrumentType = "us_etf"; },
    x => { x.reference.quote.baseUnit = "something else"; },
    x => { x.reference.instrument.venueStatus = "suspended"; },
    x => { x.token.instrument.venueStatus = null; },
    x => { x.reference.instrument.priceUnit = null; },
    x => { x.reference.instrument.evidence[0].observedAt = new Date(now + 1).toISOString(); },
    x => { x.reference.instrument.riskFlags = ["tokenized"]; },
    x => { x.reference.instrument.underlying = { ...x.token.instrument.underlying, assetClass: "etf" }; },
    x => { x.token.instrument.priceUnit = "USDT"; },
    x => { x.token.quote.currency = x.token.instrument.quoteCurrency = x.token.instrument.priceUnit = "USDT"; },
    x => { x.reference.quote.basis = "last_trade"; },
    x => { x.reference.quote.basis = x.token.quote.basis = "nav"; },
    x => { x.token.exactInstrumentMapping.verified = false; },
    x => { x.reference.distributionPermission = "pending"; },
    x => { x.reference.distributionEvidence.scope = "internal_research"; },
    x => { x.reference.distributionEvidence.sourceId = "another"; },
    x => { x.token.distributionEvidence.expiresAtMs = now; },
    x => { x.token.quote.value = Infinity; },
    x => { x.token.session = x.token.sessionEvidence.phase = "extended"; },
    x => { x.token.sessionEvidence.venueId = "wrong"; },
    x => { x.token.sessionEvidence.effectiveUntilMs = now - 1; },
    x => { x.token.providerTimestampMs = null; },
    x => { x.token.providerTimestampMs = now - 61_001; },
    x => { x.token.providerTimestampMs = x.reference.providerTimestampMs = now - 120_001; },
    x => { x.token.observedAtMs = now + 1; },
    x => { x.token.providerTimestampMs = now + 1; },
    x => { x.token.observedAtMs = now - 3_000; },
  ]) {
    const input = fixture();
    mutate(input);
    const result = measureVerifiedTokenPriceGap(input);
    assert.equal(result.status, "unavailable", String(mutate));
    assert.deepEqual(Object.keys(result), ["status", "reason"]);
  }
});

test("the conversion evidence must be current, verified and specific to this token and share", () => {
  for (const invalid of [
    null, { verified: false }, { tokenInstrumentId: "other" }, { referenceInstrumentId: "other" },
    { underlyingAssetId: "isin:OTHER" }, { observedAtMs: now + 1 }, { effectiveFromMs: now - 999 },
    { effectiveUntilMs: now }, { sourceUrl: "http://issuer.example" }, { sourceUrl: "invalid" }, { sharesPerToken: "0" },
  ]) {
    const input = fixture();
    input.ratio = invalid && { ...input.ratio, ...invalid };
    assert.equal(measureVerifiedTokenPriceGap(input).status, "unavailable");
  }
});

test("the market editor starts blank, keeps currencies stable under localization and uses no live feeds", async () => {
  const read = path => readFile(new URL("../app/" + path, import.meta.url), "utf8");
  const editor = await read("markets/compare/token-premium.tsx");
  assert.match(editor, /tokenPrice: "", sharePrice: "", sharesPerToken: ""/);
  assert.match(editor, /<option key=\{value\} value=\{value\}>/);
  assert.match(editor, /uses no live quotes/);
  assert.doesNotMatch(editor, /fetch\(|localStorage|sessionStorage|\/api\//);
  assert.match(await read("markets/compare/page.tsx"), /<TokenPremium \/>/);
  for (const section of ["markets/page.tsx", "ui/token-pulse.tsx"]) {
    assert.match(await read(section), /href="\/markets\/compare"/);
  }
});

function point(tokenPrice, offset = 0) {
  const input = fixture();
  input.evaluatedAtMs += offset;
  input.token.quote.value = tokenPrice;
  for (const quote of [input.token, input.reference]) {
    quote.providerTimestampMs += offset;
    quote.observedAtMs += offset;
  }
  return input;
}

test("thresholds use exact unrounded decimal gaps and require explicit positive whole basis points", () => {
  const band = tokenPrice => tokenPriceGapBand({
    tokenPrice, sharePrice: "200", sharesPerToken: ".5", tokenCurrency: "USD", shareCurrency: "USD",
  }, 100);
  assert.equal(band("101"), "premium");
  assert.equal(band("100.999999999999999999"), "inside");
  assert.equal(band("99"), "discount");
  assert.equal(band("99.000000000000000001"), "inside");
  assert.equal(band("-1"), null);
  for (const thresholdBps of [NaN, Infinity, -1, 0, 0.1, 10_000, undefined, "100"]) {
    assert.deepEqual(evaluateTokenGapTransition({ current: point(52), previous: null, thresholdBps }),
      { status: "unavailable", reason: "invalid_threshold" });
  }
});

test("an initial out-of-band sample and a repeated pair are not new crossings", () => {
  const previous = point(51);
  const start = evaluateTokenGapTransition({ current: previous, previous: null, thresholdBps: 200 });
  assert.equal(start.event, "baseline");
  assert.equal(start.latest.band, "premium");
  assert.equal(start.latest.differenceBps, 200);
  assert.equal(start.prior, null);
  const current = point(51, 1000);
  current.token.providerTimestampMs = previous.token.providerTimestampMs;
  current.reference.providerTimestampMs = previous.reference.providerTimestampMs;
  assert.equal(evaluateTokenGapTransition({ current, previous, thresholdBps: 200 }).event, "duplicate");
});

test("detects both sides of the threshold, returns, reversals and sustained observations", () => {
  for (const [prior, latest, event, side] of [
    [50, 51, "entered", "premium"], [50, 49, "entered", "discount"],
    [49, 50, "returned", "inside"], [51, 50.99, "returned", "inside"],
    [49, 51, "reversed", "premium"], [51, 49, "reversed", "discount"],
    [50, 49.01, "unchanged", "inside"], [52, 51, "unchanged", "premium"], [49, 48, "unchanged", "discount"],
  ]) {
    const result = evaluateTokenGapTransition({ current: point(latest, 2000), previous: point(prior), thresholdBps: 200 });
    assert.equal(result.status, "observed");
    assert.equal(result.event, event);
    assert.equal(result.latest.band, side);
    assert.equal(result.latest.tokenTimeMs, now + 1000);
    assert.equal(result.prior.referenceTimeMs, now - 1000);
    assert.equal(result.ratioSource, "https://issuer.example/ratio");
    assert.equal(result.tokenSourceId, "token-venue");
    assert.equal(result.referenceSourceId, "reference-venue");
  }
  const current = point(51, 2000);
  current.reference.providerTimestampMs = now - 1000;
  assert.equal(evaluateTokenGapTransition({ current, previous: point(50), thresholdBps: 200 }).event, "entered");
});

test("does not compare different series, clock regressions, missing, revoked or expired evidence", () => {
  for (const [reason, change] of [
    ["missing_current", x => { x.current = null; }],
    ["invalid_previous", x => { x.previous.evaluatedAtMs = now + 5000; }],
    ["invalid_previous", x => { x.previous.ratio.observedAtMs = now + 1; }],
    ["invalid_previous", x => { x.previous.token.distributionPermission = "denied"; }],
    ["expired_previous", x => { x.current = point(52, 121_000); }],
    ["expired_previous", x => { x.previous.reference.distributionEvidence.expiresAtMs = now + 1; }],
    ["expired_previous", x => { x.previous.ratio.effectiveUntilMs = now + 1000; }],
    ["quote_evidence_missing", x => { x.current.token.distributionPermission = "pending"; }],
    ["quote_evidence_missing", x => { x.current.reference.providerTimestampMs = null; }],
    ["ratio_unverified", x => { x.current.ratio = null; }],
    ["series_changed", x => { x.current.ratio.sharesPerToken = "1"; }],
    ["series_changed", x => { x.current.ratio.sourceUrl = "https://other.example/ratio"; }],
    ["series_changed", x => { x.current.token.source.url = "https://other.example/quote"; }],
    ["series_changed", x => { x.current.token.quote.basis = x.current.reference.quote.basis = "bid"; }],
    ["series_changed", x => { x.current.reference.sessionEvidence.effectiveFromMs += 1000; }],
    ["series_changed", x => { x.current.token.distributionEvidence.termsUrl = "https://new.example/terms"; }],
    ["conflicting_observations", x => { x.current.token.providerTimestampMs = x.previous.token.providerTimestampMs; }],
    ["conflicting_observations", x => { x.current.reference.providerTimestampMs = now - 1001; }],
    ["conflicting_observations", x => { x.current.reference.observedAtMs = now - 100; x.current.reference.providerTimestampMs = now - 500; }],
  ]) {
    const input = { current: point(52, 2000), previous: point(50), thresholdBps: 200 };
    change(input);
    assert.deepEqual(evaluateTokenGapTransition(input), { status: "unavailable", reason }, String(change));
  }
});
