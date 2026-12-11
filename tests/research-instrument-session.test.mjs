import test from "node:test";
import assert from "node:assert/strict";
import { buildMarketInstrumentId } from "../lib/market-instrument-schema.ts";
import { findDiscoveredInstrument, resolveResearchSessionContext, selectResearchSessionEvaluationTime } from "../lib/research-instrument-session.ts";

const symbol = "NVDAUSDT";
const ticker = "NVDA";

function instrument(overrides = {}) {
  const identity = { providerId: overrides.providerId ?? "bitget", venueId: overrides.venueId ?? "bitget", venueProductId: overrides.venueProductId ?? "SPOT", nativeInstrumentId: overrides.nativeInstrumentId ?? symbol };
  return {
    schemaVersion: "tidelight.market-instrument/v1",
    id: buildMarketInstrumentId(identity),
    instrumentType: "reality_token",
    ...identity,
    underlying: { assetId: "isin:US67066G1040", symbol: ticker, assetClass: "equity" },
    sector: null,
    quoteCurrency: "USDT",
    settlementCurrency: null,
    venueStatus: "online",
    contract: null,
    riskFlags: ["tokenized"],
    evidence: [{ kind: "catalog", sourceUrl: "https://api.bitget.com/api/v3/market/instruments?category=SPOT&symbol=NVDAUSDT", observedAt: "2026-12-06T20:00:00.000Z", providerTimestamp: "2026-12-06T19:59:59.000Z", effectiveAt: null, publisher: "Bitget", recordId: symbol }],
    ...overrides,
  };
}

function issuer(exchange, at, overrides = {}) {
  return {
    instrument: instrument(),
    catalogStatus: "available",
    expectedUnderlyingTicker: ticker,
    issuerTicker: ticker,
    issuerExchange: exchange,
    issuerExchangeRecordCount: 1,
    issuerCik: "0001045810",
    issuerRecordMatchCount: 1,
    issuerIdentityVerified: true,
    issuerFreshness: "current",
    issuerSourceUrl: "https://www.sec.gov/edgar/browse/?CIK=1045810",
    issuerRetrievedAt: "2026-12-06T20:01:00.000Z",
    at: new Date(at),
    ...overrides,
  };
}

function catalog(row = instrument()) {
  return { status: "available", instruments: [{ instrument: row, sourceRecord: { marketRegion: "US" } }] };
}

test("discovery lookup uses one exact native symbol and rejects ambiguous rows", () => {
  assert.equal(findDiscoveredInstrument(catalog(), symbol)?.nativeInstrumentId, symbol);
  assert.equal(findDiscoveredInstrument({ instruments: [{ instrument: instrument() }, { instrument: instrument({ venueProductId: "USDT-FUTURES" }) }] }, symbol, "SPOT")?.venueProductId, "SPOT", "the SPOT detail route cannot resolve a perpetual row");
  assert.equal(findDiscoveredInstrument(catalog(), "NVDA"), null, "underlying ticker is not parsed from a Bitget symbol");
  assert.equal(findDiscoveredInstrument({ instruments: [{ instrument: instrument() }, { instrument: instrument() }] }, symbol), null, "duplicate catalog rows stay unknown");
});

test("empty or unavailable discovery feeds are reported as unavailable", () => {
  const result = resolveResearchSessionContext({ instrument: null, catalogStatus: "unavailable", expectedUnderlyingTicker: ticker, issuerTicker: ticker, issuerExchange: "Nasdaq", issuerExchangeRecordCount: 1, issuerCik: "0001045810", issuerRecordMatchCount: 1, issuerIdentityVerified: true, issuerFreshness: "current", issuerSourceUrl: "https://www.sec.gov/edgar/browse/?CIK=1045810", issuerRetrievedAt: "2026-12-06T20:01:00.000Z", at: new Date("2026-12-07T02:00:00.000Z") });
  assert.equal(result.reason, "catalog-unavailable");
  assert.equal(result.status, "unknown");
});

test("Nov 16 02:00 UTC stays outside both expanded venue calendars", () => {
  for (const exchange of ["NYSE Arca", "Nasdaq"]) {
    const result = resolveResearchSessionContext(issuer(exchange, "2026-11-16T02:00:00.000Z", { issuerRetrievedAt: "2026-11-15T20:00:00.000Z" }));
    assert.equal(result.status, "unknown", exchange);
    assert.equal(result.session, null, exchange);
    assert.equal(result.reason, "outside-effective-dates", exchange);
    assert.equal(result.provenance.calendar?.effectiveFrom, "2026-12-06", exchange);
  }
});

test("Dec 7 02:00 UTC uses each venue's separately sourced launch calendar", () => {
  const at = "2026-12-07T02:00:00.000Z";
  const arca = resolveResearchSessionContext(issuer("NYSE Arca", at));
  const nasdaq = resolveResearchSessionContext(issuer("Nasdaq", at));
  assert.equal(arca.venueId, "ARCX");
  assert.equal(arca.status, "open");
  assert.equal(arca.session?.kind, "overnight");
  assert.equal(nasdaq.venueId, "XNAS");
  assert.equal(nasdaq.status, "open");
  assert.equal(nasdaq.session?.kind, "overnight");
  assert.notDeepEqual(arca.provenance.calendar?.sourceUrls, nasdaq.provenance.calendar?.sourceUrls);
  assert.equal(arca.provenance.issuer.recordMatchCount, 1);
  assert.equal(arca.provenance.issuer.retrievedAt, "2026-12-06T20:01:00.000Z");
  assert.equal(arca.provenance.issuer.effectiveAt, null, "SEC does not provide an effective date for its exchange field");
  assert.match(arca.provenance.issuer.sourceUrl ?? "", /^https:\/\/www\.sec\.gov\/edgar\/browse/);
});

test("issuer response arriving after discovery advances the evaluation clock", () => {
  const catalogReceivedAt = "2026-12-07T01:59:00.000Z";
  const issuerReceivedAt = "2026-12-07T02:01:00.000Z";
  const evaluationBeforeIssuer = selectResearchSessionEvaluationTime(catalogReceivedAt, null);
  assert.equal(evaluationBeforeIssuer, catalogReceivedAt);
  const before = resolveResearchSessionContext(issuer("Nasdaq", "2026-12-07T02:00:00.000Z", { issuerRetrievedAt: issuerReceivedAt }));
  assert.equal(before.status, "unknown", "future issuer evidence cannot be applied to an earlier evaluation time");
  assert.equal(before.reason, "issuer-unavailable");

  const evaluationAfterIssuer = selectResearchSessionEvaluationTime(catalogReceivedAt, issuerReceivedAt);
  assert.equal(evaluationAfterIssuer, issuerReceivedAt);
  const after = resolveResearchSessionContext(issuer("Nasdaq", evaluationAfterIssuer, { issuerRetrievedAt: issuerReceivedAt }));
  assert.equal(after.status, "open");
  assert.equal(after.evaluatedAt, issuerReceivedAt);
  assert.equal(selectResearchSessionEvaluationTime(issuerReceivedAt, catalogReceivedAt), issuerReceivedAt, "the selector is arrival-order independent");
});

test("Dec 24 at 19:00 UTC is late on Arca while Nasdaq stays unknown on Nasdaq evidence", () => {
  const at = "2026-12-24T19:00:00.000Z";
  const arca = resolveResearchSessionContext(issuer("NYSE Arca", at, { issuerRetrievedAt: "2026-12-23T20:00:00.000Z" }));
  const nasdaq = resolveResearchSessionContext(issuer("Nasdaq", at, { issuerRetrievedAt: "2026-12-23T20:00:00.000Z" }));
  assert.equal(arca.venueId, "ARCX");
  assert.equal(arca.status, "open");
  assert.equal(arca.session?.id, "late");
  assert.equal(nasdaq.venueId, "XNAS");
  assert.equal(nasdaq.status, "unknown");
  assert.equal(nasdaq.reason, "hours-unverified");
  assert.equal(nasdaq.session, null);
  assert.match(nasdaq.provenance.calendar?.sourceUrls.join(" ") ?? "", /nasdaq/i);
  assert.doesNotMatch(nasdaq.provenance.calendar?.sourceUrls.join(" ") ?? "", /nyse\.com/i);
});

test("only an exact supported SEC exchange label resolves a venue", () => {
  assert.equal(resolveResearchSessionContext(issuer("NYSE", "2026-12-07T02:00:00.000Z")).status, "unknown");
  assert.equal(resolveResearchSessionContext(issuer(" NASDAQ ", "2026-12-07T02:00:00.000Z")).status, "unknown");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", "2026-12-07T02:00:00.000Z", { issuerSourceUrl: "https://www.sec.gov/edgar/browse/?CIK=1234" })).status, "unknown");
});

test("exchange venue mapping requires a verified exact-deduplicated source list and matching raw count", () => {
  const at = "2026-12-07T02:00:00.000Z";
  const duplicate = resolveResearchSessionContext(issuer("Nasdaq", at, { issuerExchangeRecordCount: 2, issuerExchanges: ["Nasdaq", "Nasdaq"] }));
  assert.equal(duplicate.venueId, "XNAS");
  assert.equal(duplicate.provenance.issuer.exchangeRecordCount, 2);

  const mismatch = resolveResearchSessionContext(issuer("Nasdaq", at, { issuerExchangeRecordCount: 2, issuerExchanges: ["NYSE"] }));
  assert.equal(mismatch.status, "unknown");
  assert.equal(mismatch.reason, "issuer-venue-unverified");

  const wrongCount = resolveResearchSessionContext(issuer("Nasdaq", at, { issuerExchangeRecordCount: 1, issuerExchanges: ["Nasdaq", "Nasdaq"] }));
  assert.equal(wrongCount.status, "unknown");
  assert.equal(wrongCount.reason, "issuer-venue-unverified");
});

test("stale, ambiguous, ticker-mismatched, ETF, unsupported, or non-Bitget evidence fails closed", () => {
  const at = "2026-12-07T02:00:00.000Z";
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { issuerFreshness: "stale" })).status, "unknown");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { issuerRecordMatchCount: 0 })).reason, "issuer-record-missing");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { issuerRecordMatchCount: 2 })).reason, "issuer-record-ambiguous");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { issuerTicker: "NVDA.A" })).reason, "issuer-identity-mismatch");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { instrument: instrument({ underlying: { assetId: "isin:US0000000000", symbol: ticker, assetClass: "etf" } }) })).reason, "underlying-not-equity");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { instrument: instrument({ instrumentType: "us_stock_perpetual" }) })).reason, "instrument-type-unverified");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { instrument: instrument({ providerId: "other" }) })).reason, "instrument-provider-unverified");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { catalogStatus: "stale" })).reason, "catalog-not-current");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { issuerIdentityVerified: false })).reason, "issuer-identity-mismatch");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { issuerExchange: null, issuerExchangeRecordCount: 2 })).reason, "issuer-venue-ambiguous");
  assert.equal(resolveResearchSessionContext(issuer("Nasdaq", at, { issuerExchange: null, issuerExchangeRecordCount: 0 })).reason, "issuer-venue-unverified");
});
