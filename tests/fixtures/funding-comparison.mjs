import { buildMarketInstrumentId } from "../../lib/market-instrument-schema.ts";

const evaluatedAtMs = 1_800_000_000_000;
const nextSettlementMs = evaluatedAtMs + 60 * 60 * 1000;
const observedAt = new Date(evaluatedAtMs).toISOString();

const syntheticInstrument = ({ providerId, venueId, nativeInstrumentId, instrumentType = "us_stock_perpetual", underlyingAssetId = "example-equity:TEST", underlyingSymbol = "TEST", quoteCurrency = "USDT", settlementCurrency = "USDT" }) => {
  const identity = { providerId, venueId, venueProductId: "SWAP", nativeInstrumentId };
  return {
    schemaVersion: "tidelight.market-instrument/v1",
    id: buildMarketInstrumentId(identity),
    instrumentType,
    ...identity,
    underlying: { assetId: underlyingAssetId, symbol: underlyingSymbol, assetClass: "equity" },
    sector: null,
    baseUnit: null,
    priceUnit: null,
    quoteCurrency,
    settlementCurrency,
    venueStatus: "online",
    contract: null,
    riskFlags: ["eligibility_unverified"],
    evidence: [{
      kind: "catalog",
      sourceUrl: `https://catalog.${providerId}.example.test/instruments/${nativeInstrumentId}`,
      observedAt,
      providerTimestamp: observedAt,
      effectiveAt: null,
      recordId: nativeInstrumentId,
    }],
  };
};

const syntheticObservation = ({
  providerId,
  venueId,
  nativeInstrumentId,
  retrievedAtMs = evaluatedAtMs - 500,
  providerTimestampMs = evaluatedAtMs - 1_000,
  ...overrides
}) => ({
  instrument: syntheticInstrument({ providerId, venueId, nativeInstrumentId }),
  exactInstrumentMapping: {
    canonicalInstrumentId: "example-equity:TEST",
    verified: true,
    evidenceUrls: [`https://mapping.example.test/instruments/${nativeInstrumentId}`],
  },
  sourceUrl: `https://data.${providerId}.example.test/public/funding/${nativeInstrumentId}`,
  rate: "-0.000125",
  rateType: "indicative_current",
  rateUnit: "decimal_per_settlement",
  schedule: {
    settlementTimeMs: nextSettlementMs,
    intervalMs: 4 * 60 * 60 * 1000,
    intervalStatus: "explicit",
  },
  providerTimestampMs,
  retrievedAtMs,
  freshness: "fresh",
  permission: {
    status: "approved",
    scope: "cross_venue_funding_comparison",
    sourceId: `${providerId}-terms`,
    termsUrl: `https://${providerId}.example.test/terms/funding-comparison`,
    observedAtMs: evaluatedAtMs - 60_000,
    effectiveAtMs: evaluatedAtMs - 60_000,
    expiresAtMs: evaluatedAtMs + 60_000,
  },
  ...overrides,
});

export const syntheticFundingComparisonFixtures = {
  evaluatedAtMs,
  compatiblePair: {
    left: syntheticObservation({ providerId: "provider-a", venueId: "venue-a", nativeInstrumentId: "TEST-USD-SWAP" }),
    right: syntheticObservation({
      providerId: "provider-b",
      venueId: "venue-b",
      nativeInstrumentId: "TESTUSDT-PERP",
      rate: "0.00025",
      providerTimestampMs: evaluatedAtMs - 2_000,
    }),
  },
  syntheticObservation,
  syntheticInstrument,
};
