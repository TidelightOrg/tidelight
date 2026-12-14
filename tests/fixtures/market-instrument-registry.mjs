import { buildMarketInstrumentId } from "../../lib/market-instrument-schema.ts";

const sourceUrl = "https://api.example.test/public/instruments";

export function syntheticInstrument(overrides = {}) {
  const identity = {
    providerId: overrides.providerId ?? "example",
    venueId: overrides.venueId ?? "example-venue",
    venueProductId: overrides.venueProductId ?? "SPOT",
    nativeInstrumentId: overrides.nativeInstrumentId ?? "TEST-USD",
  };
  return {
    schemaVersion: "tidelight.market-instrument/v1",
    id: buildMarketInstrumentId(identity),
    instrumentType: "stock_token",
    ...identity,
    underlying: null,
    sector: null,
    baseUnit: null,
    priceUnit: null,
    quoteCurrency: "USD",
    settlementCurrency: null,
    venueStatus: "online",
    contract: null,
    riskFlags: ["tokenized", "underlying_unverified", "eligibility_unverified"],
    evidence: [{
      kind: "catalog",
      sourceUrl,
      observedAt: "2026-12-14T12:00:00.000Z",
      providerTimestamp: null,
      effectiveAt: null,
      publisher: "Example Venue",
      recordId: "SPOT:TEST-USD",
    }],
    ...overrides,
  };
}

export function syntheticSnapshot(overrides = {}) {
  return {
    snapshotId: "example-2026-12-14T12:00:00Z",
    sourceId: "example-instruments",
    sourceUrl,
    observedAt: "2026-12-14T12:00:00.000Z",
    providerTimestamp: null,
    outcome: "complete",
    staleAfterMs: 60 * 60 * 1000,
    instruments: [syntheticInstrument()],
    ...overrides,
  };
}

const otherInstrument = syntheticInstrument({ nativeInstrumentId: "OTHER-USD" });

export const marketInstrumentRegistryFixtures = {
  missingThenReappearing: {
    initial: syntheticSnapshot({ instruments: [syntheticInstrument(), otherInstrument] }),
    missing: syntheticSnapshot({
      snapshotId: "example-2026-12-14T12:10:00Z",
      observedAt: "2026-12-14T12:10:00.000Z",
      providerTimestamp: "2026-12-14T12:10:00.000Z",
      instruments: [otherInstrument],
    }),
    reappeared: syntheticSnapshot({
      snapshotId: "example-2026-12-14T12:20:00Z",
      observedAt: "2026-12-14T12:20:00.000Z",
      providerTimestamp: "2026-12-14T12:20:00.000Z",
      instruments: [syntheticInstrument({
        evidence: [{
          kind: "catalog",
          sourceUrl,
          observedAt: "2026-12-14T12:20:00.000Z",
          providerTimestamp: "2026-12-14T12:20:00.000Z",
          effectiveAt: null,
          publisher: "Example Venue",
          recordId: "SPOT:TEST-USD",
        }],
      }), otherInstrument],
    }),
  },
  incomplete: {
    empty: syntheticSnapshot({ snapshotId: "empty", outcome: "complete", instruments: [] }),
    partial: syntheticSnapshot({ snapshotId: "partial", outcome: "partial", instruments: [] }),
    stale: syntheticSnapshot({ snapshotId: "stale", outcome: "stale", instruments: [syntheticInstrument()] }),
    rateLimited: syntheticSnapshot({ snapshotId: "rate-limited", outcome: "rate_limited", instruments: [syntheticInstrument()] }),
    unavailable: syntheticSnapshot({ snapshotId: "unavailable", outcome: "unavailable", instruments: [syntheticInstrument()] }),
  },
  duplicateIdentity: [
    syntheticInstrument(),
    syntheticInstrument({
      evidence: [{
        kind: "reference",
        sourceUrl: "https://issuer.example.test/instruments/TEST-USD",
        observedAt: "2026-12-14T12:00:00.000Z",
        providerTimestamp: null,
        effectiveAt: null,
        publisher: "Example Issuer",
        recordId: "issuer:TEST-USD",
      }],
    }),
  ],
  productMismatch: [
    syntheticInstrument({ venueProductId: "SPOT", nativeInstrumentId: "SAME-SYMBOL", quoteCurrency: "USD", baseUnit: "SAME" , id: buildMarketInstrumentId({ providerId: "example", venueId: "example-venue", venueProductId: "SPOT", nativeInstrumentId: "SAME-SYMBOL" }) }),
    syntheticInstrument({ venueProductId: "PERPETUAL", nativeInstrumentId: "SAME-SYMBOL", quoteCurrency: "USDT", baseUnit: "SAME", settlementCurrency: "USDT", id: buildMarketInstrumentId({ providerId: "example", venueId: "example-venue", venueProductId: "PERPETUAL", nativeInstrumentId: "SAME-SYMBOL" }) }),
  ],
  currencyMismatch: [
    syntheticInstrument(),
    syntheticInstrument({ quoteCurrency: "USDT" }),
  ],
};
