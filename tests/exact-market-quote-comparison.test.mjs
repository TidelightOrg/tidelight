import assert from "node:assert/strict";
import test from "node:test";
import {
  compareExactMarketQuotes,
  describeExactQuoteQuality,
} from "../lib/exact-market-quote-comparison.ts";
import { buildMarketInstrumentId } from "../lib/market-instrument-schema.ts";

const now = 1_800_000_000_000;

function instrument({
  providerId = "venue-a",
  venueId = "venue-a",
  venueProductId = "TEST/USD",
  nativeInstrumentId = "TESTUSD",
  instrumentType = "us_equity",
  quoteCurrency = "USD",
} = {}) {
  const identity = { providerId, venueId, venueProductId, nativeInstrumentId };
  const observedAt = new Date(now).toISOString();
  return {
    schemaVersion: "tidelight.market-instrument/v1",
    id: buildMarketInstrumentId(identity),
    instrumentType,
    ...identity,
    underlying: null,
    sector: null,
    quoteCurrency,
    settlementCurrency: null,
    venueStatus: "online",
    contract: null,
    riskFlags: [],
    evidence: [{
      kind: "catalog",
      sourceUrl: `https://${providerId}.example/instruments/${nativeInstrumentId}`,
      observedAt,
      providerTimestamp: null,
      effectiveAt: null,
    }],
  };
}

function observation(overrides = {}) {
  const session = overrides.session ?? "regular";
  return {
    instrument: instrument(),
    exactInstrumentMapping: {
      canonicalInstrumentId: "us-equity:TEST",
      verified: true,
      evidenceUrls: ["https://venue-a.example/instruments/TEST"],
    },
    quote: { value: 100, basis: "last_trade", currency: "USD", baseUnit: "share" },
    source: { id: "venue-a-market-data", name: "Venue A", url: "https://data.venue-a.example/quotes" },
    sessionEvidence: {
      venueId: "venue-a",
      phase: session,
      sourceUrl: "https://venue-a.example/sessions",
      observedAtMs: now,
      effectiveFromMs: now - 300_000,
      effectiveUntilMs: now + 300_000,
    },
    observedAtMs: now,
    providerTimestampMs: now,
    session: "regular",
    distributionPermission: "approved",
    distributionEvidence: {
      sourceId: "venue-a-market-data",
      canonicalInstrumentId: "us-equity:TEST",
      termsUrl: "https://venue-a.example/terms/market-data",
      scope: "public_quote_comparison",
      observedAtMs: now,
      effectiveAtMs: now - 300_000,
      expiresAtMs: now + 300_000,
    },
    ...overrides,
  };
}

const validPair = () => ({
  left: observation(),
  right: observation({
    instrument: instrument({
      providerId: "venue-b",
      venueId: "venue-b",
      venueProductId: "TEST-USD",
      nativeInstrumentId: "TEST-USD",
    }),
    exactInstrumentMapping: {
      canonicalInstrumentId: "us-equity:TEST",
      verified: true,
      evidenceUrls: ["https://venue-b.example/instruments/TEST-USD"],
    },
    sessionEvidence: {
      venueId: "venue-b",
      phase: "regular",
      sourceUrl: "https://venue-b.example/sessions",
      observedAtMs: now,
      effectiveFromMs: now - 300_000,
      effectiveUntilMs: now + 300_000,
    },
    distributionEvidence: {
      sourceId: "venue-b-market-data",
      canonicalInstrumentId: "us-equity:TEST",
      termsUrl: "https://venue-b.example/terms/market-data",
      scope: "public_quote_comparison",
      observedAtMs: now,
      effectiveAtMs: now - 300_000,
      expiresAtMs: now + 300_000,
    },
    quote: { value: 101, basis: "last_trade", currency: "USD", baseUnit: "share" },
    source: { id: "venue-b-market-data", name: "Venue B", url: "https://data.venue-b.example/quotes" },
    providerTimestampMs: now - 5_000,
  }),
});

test("compares only a verified exact instrument with matching quote semantics", () => {
  const result = compareExactMarketQuotes({ ...validPair(), evaluatedAtMs: now });
  assert.equal(result.status, "available");
  assert.equal(result.status === "available" ? result.left.venueProductId : null, "TEST/USD");
  assert.equal(result.status === "available" ? result.right.venueProductId : null, "TEST-USD");
  assert.equal(result.status === "available" ? result.left.sourceUrl : null, "https://data.venue-a.example/quotes");
  assert.equal(result.status === "available" ? result.left.exactMappingEvidenceUrls[0] : null, "https://venue-a.example/instruments/TEST");
  assert.equal(result.status === "available" ? result.left.sessionEvidence.sourceUrl : null, "https://venue-a.example/sessions");
  assert.equal(result.status === "available" ? result.left.distributionEvidence.termsUrl : null, "https://venue-a.example/terms/market-data");
  assert.equal(result.status === "available" ? result.left.quality.quoteFreshness : null, "fresh");
  assert.equal(result.status === "available" ? result.left.quality.sessionLabel : null, "Regular hours");
  assert.equal(result.status === "available" ? result.timestampSkewMs : null, 5_000);
  assert.equal(result.status === "available" ? result.differenceBps : null, Math.abs(100 - 101) / 100.5 * 10_000);
});

test("venue identity comparison normalizes whitespace like the descriptor ID builder", () => {
  const pair = validPair();
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: observation({
      ...pair.right,
      instrument: instrument({
        providerId: "venue-b",
        venueId: " venue-a ",
        venueProductId: "TEST-USD",
        nativeInstrumentId: "TEST-USD",
      }),
    }),
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "same_venue" });
});

test("does not treat a DIA ETF, share token, or perpetual as the same exact instrument", () => {
  const pair = validPair();
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: observation({
      ...pair.right,
      instrument: instrument({
        providerId: "venue-b",
        venueId: "venue-b",
        venueProductId: "DIA",
        nativeInstrumentId: "DIA",
        instrumentType: "us_etf",
      }),
      exactInstrumentMapping: {
        canonicalInstrumentId: "us-etf:DIA",
        verified: true,
        evidenceUrls: ["https://venue-b.example/instruments/DIA"],
      },
      distributionEvidence: {
        sourceId: "venue-b-market-data",
        canonicalInstrumentId: "us-etf:DIA",
        termsUrl: "https://venue-b.example/terms/market-data",
        scope: "public_quote_comparison",
        observedAtMs: now,
        effectiveAtMs: now - 300_000,
        expiresAtMs: now + 300_000,
      },
    }),
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "different_instrument" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: observation({
      ...pair.right,
      instrument: instrument({
        providerId: "venue-b",
        venueId: "venue-b",
        venueProductId: "rTESTUSD",
        nativeInstrumentId: "rTESTUSD",
        instrumentType: "reality_token",
      }),
    }),
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "different_instrument_type" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: observation({
      ...pair.right,
      instrument: instrument({
        providerId: "venue-b",
        venueId: "venue-b",
        venueProductId: "TEST-PERP",
        nativeInstrumentId: "TEST-PERP",
        instrumentType: "us_stock_perpetual",
      }),
    }),
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "different_instrument_type" });
});

test("requires quote and instrument provenance from both venues", () => {
  const pair = validPair();
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    left: observation({ exactInstrumentMapping: { canonicalInstrumentId: "us-equity:TEST", verified: false, evidenceUrls: [] } }),
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "instrument_identity_unverified" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: { ...pair.right, source: { ...pair.right.source, url: "" } },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "missing_provenance" });
});

test("labels off-hours and stale observations independently", () => {
  const extended = observation({ session: "extended" });
  assert.deepEqual(describeExactQuoteQuality({ quote: extended, evaluatedAtMs: now }), {
    quoteFreshness: "fresh",
    retrievalFreshness: "fresh",
    sessionLabel: "Extended hours",
    isOffHours: true,
  });
  const offHoursPair = validPair();
  const offHoursResult = compareExactMarketQuotes({
    ...offHoursPair,
    left: {
      ...offHoursPair.left,
      session: "extended",
      sessionEvidence: { ...offHoursPair.left.sessionEvidence, phase: "extended" },
    },
    right: {
      ...offHoursPair.right,
      session: "extended",
      sessionEvidence: { ...offHoursPair.right.sessionEvidence, phase: "extended" },
    },
    evaluatedAtMs: now,
  });
  assert.equal(offHoursResult.status, "available");
  assert.equal(offHoursResult.status === "available" ? offHoursResult.left.quality.isOffHours : false, true);
  const stalePair = validPair();
  assert.deepEqual(compareExactMarketQuotes({
    ...stalePair,
    right: {
      ...stalePair.right,
      providerTimestampMs: now - 120_001,
      session: "extended",
      sessionEvidence: { ...stalePair.right.sessionEvidence, phase: "extended" },
    },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "market_session_mismatch" });
  assert.deepEqual(compareExactMarketQuotes({
    ...stalePair,
    right: { ...stalePair.right, providerTimestampMs: now - 120_001 },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "stale_quote" });
  assert.deepEqual(describeExactQuoteQuality({
    quote: { ...extended, providerTimestampMs: null, observedAtMs: now - 120_001 },
    evaluatedAtMs: now,
  }), {
    quoteFreshness: "unverified",
    retrievalFreshness: "stale",
    sessionLabel: "Extended hours",
    isOffHours: true,
  });
  const untimestampedPair = validPair();
  assert.deepEqual(compareExactMarketQuotes({
    ...untimestampedPair,
    right: { ...untimestampedPair.right, providerTimestampMs: null },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "provider_timestamp_missing" });
});

test("keeps empty feeds unavailable", () => {
  assert.deepEqual(compareExactMarketQuotes({ left: null, right: null, evaluatedAtMs: now }), {
    status: "unavailable",
    reason: "empty_feed",
  });
});

test("session evidence accepts its inclusive end and rejects a quote one millisecond beyond it", () => {
  const pair = validPair();
  const sessionEndMs = now + 10_000;
  const atSessionEnd = observation => ({
    ...observation,
    observedAtMs: sessionEndMs,
    providerTimestampMs: sessionEndMs,
    sessionEvidence: { ...observation.sessionEvidence, effectiveUntilMs: sessionEndMs },
  });

  const atBoundary = compareExactMarketQuotes({
    left: atSessionEnd(pair.left),
    right: atSessionEnd(pair.right),
    evaluatedAtMs: sessionEndMs,
  });
  assert.equal(atBoundary.status, "available");
  if (atBoundary.status === "available") assert.equal(atBoundary.timestampSkewMs, 0);

  const outsideBoundary = compareExactMarketQuotes({
    left: atSessionEnd(pair.left),
    right: {
      ...atSessionEnd(pair.right),
      providerTimestampMs: sessionEndMs + 1,
    },
    evaluatedAtMs: sessionEndMs,
  });
  assert.deepEqual(outsideBoundary, { status: "unavailable", reason: "market_session_unknown" });
});

test("keeps pending or denied redistribution permission fail-closed", () => {
  const pair = validPair();
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: { ...pair.right, distributionPermission: "pending" },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "source_permission_not_cleared" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    left: { ...pair.left, distributionPermission: "denied" },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "source_permission_not_cleared" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: { ...pair.right, distributionPermission: "approved", distributionEvidence: undefined },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "source_permission_not_cleared" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: {
      ...pair.right,
      distributionEvidence: { ...pair.right.distributionEvidence, scope: "public_quote_display" },
    },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "source_permission_not_cleared" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: {
      ...pair.right,
      distributionEvidence: { ...pair.right.distributionEvidence, expiresAtMs: now - 1 },
    },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "source_permission_not_cleared" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: {
      ...pair.right,
      providerTimestampMs: now + 4_000,
      distributionEvidence: { ...pair.right.distributionEvidence, effectiveAtMs: now + 3_000 },
    },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "source_permission_not_cleared" });
});

test("requires matching quote basis, currency, unit, and known session", () => {
  const pair = validPair();
  assert.deepEqual(compareExactMarketQuotes({ ...pair, right: { ...pair.right, quote: { ...pair.right.quote, basis: "midpoint" } }, evaluatedAtMs: now }), {
    status: "unavailable", reason: "quote_basis_mismatch",
  });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    left: { ...pair.left, quote: { ...pair.left.quote, basis: "venue_specific_magic" } },
    right: { ...pair.right, quote: { ...pair.right.quote, basis: "venue_specific_magic" } },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "unsupported_quote_basis" });
  assert.deepEqual(compareExactMarketQuotes({ ...pair, right: { ...pair.right, quote: { ...pair.right.quote, currency: "EUR" } }, evaluatedAtMs: now }), {
    status: "unavailable", reason: "quote_currency_mismatch",
  });
  assert.deepEqual(compareExactMarketQuotes({ ...pair, right: { ...pair.right, quote: { ...pair.right.quote, baseUnit: "token" } }, evaluatedAtMs: now }), {
    status: "unavailable", reason: "base_unit_mismatch",
  });
  assert.deepEqual(compareExactMarketQuotes({ ...pair, right: { ...pair.right, session: "unknown" }, evaluatedAtMs: now }), {
    status: "unavailable", reason: "market_session_unknown",
  });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: { ...pair.right, sessionEvidence: { ...pair.right.sessionEvidence, phase: "extended" } },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "market_session_evidence_mismatch" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: { ...pair.right, sessionEvidence: undefined },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "market_session_unknown" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: {
      ...pair.right,
      sessionEvidence: { ...pair.right.sessionEvidence, effectiveUntilMs: now - 1 },
    },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "market_session_unknown" });
  assert.deepEqual(compareExactMarketQuotes({
    ...pair,
    right: { ...pair.right, providerTimestampMs: now - 300_001 },
    evaluatedAtMs: now,
  }), { status: "unavailable", reason: "market_session_unknown" });
});

test("never counts a locally received quote from after evaluation as fresh", () => {
  const pair = validPair();
  for (const offset of [1, 5000]) {
    const quote = { ...pair.right, observedAtMs: now + offset };
    assert.equal(describeExactQuoteQuality({ quote, evaluatedAtMs: now }).retrievalFreshness, "unknown");
    assert.deepEqual(compareExactMarketQuotes({ left: pair.left, right: quote, evaluatedAtMs: now }),
      { status: "unavailable", reason: "stale_quote" });
  }
  const providerSkew = { ...pair.right, providerTimestampMs: now + 5000 };
  assert.equal(compareExactMarketQuotes({ left: pair.left, right: providerSkew, evaluatedAtMs: now }).status, "available");
});
