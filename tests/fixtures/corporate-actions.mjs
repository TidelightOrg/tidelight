export const SYNTHETIC_BASE_MS = Date.parse("2030-01-01T00:00:00.000Z");
const syntheticSource = (recordId, digest) => ({
  organization: "Synthetic corporate-action fixture",
  url: `https://example.test/corporate-actions/${recordId}`,
  recordId,
  publishedAt: null,
  retrievedAt: "2030-01-01T00:00:00.000Z",
  contentSha256: digest.repeat(64),
});

const common = {
  underlyingAssetId: "fixture:equity:synthetic",
  underlyingTicker: "SYN",
  venue: "TEST-VENUE",
  product: "cash-equity-fixture",
  nativeInstrumentId: "synthetic-native-id",
  effectiveDate: "2030-01-01",
  effectiveTimeZone: "UTC",
  effectiveSession: "intraday",
  effectiveTimeBasis: "source_exact",
  effectiveTimeEvidence: null,
};

export const syntheticThreeForOneSplit = {
  ...common,
  actionId: "fixture-split-3-for-1",
  kind: "split",
  ratio: { newShares: 3, oldShares: 1 },
  effectiveAtMs: SYNTHETIC_BASE_MS + 2 * 60 * 60 * 1000,
  source: syntheticSource("split-3-for-1", "a"),
};

export const syntheticOneForTwoReverseSplit = {
  ...common,
  actionId: "fixture-reverse-split-1-for-2",
  kind: "reverse_split",
  ratio: { newShares: 1, oldShares: 2 },
  effectiveAtMs: SYNTHETIC_BASE_MS + 4 * 60 * 60 * 1000,
  source: syntheticSource("reverse-split-1-for-2", "b"),
};

export const syntheticCashDividend = {
  ...common,
  actionId: "fixture-cash-dividend",
  kind: "cash_dividend",
  effectiveAtMs: SYNTHETIC_BASE_MS + 3 * 60 * 60 * 1000,
  effectiveSession: "regular_open",
  dividend: { amountPerShare: "0.25", currency: "USD", exDate: "2030-01-01" },
  source: syntheticSource("cash-dividend", "c"),
};

export const syntheticDateOnlySplit = {
  ...syntheticThreeForOneSplit,
  actionId: "fixture-split-date-only",
  effectiveAtMs: null,
  effectiveTimeZone: null,
  effectiveSession: "unknown",
  effectiveTimeBasis: "date_only",
  source: syntheticSource("split-date-only", "d"),
};

export const syntheticVenueRuleSplit = {
  ...syntheticThreeForOneSplit,
  actionId: "fixture-split-venue-rule",
  effectiveTimeBasis: "venue_session_rule",
  effectiveTimeEvidence: {
    organization: "Synthetic venue-session fixture",
    url: "https://example.test/venue-session/session-open",
    recordId: "fixture-session-open",
    publishedAt: null,
    retrievedAt: "2030-01-01T00:00:00.000Z",
    contentSha256: "e".repeat(64),
  },
  source: syntheticSource("split-venue-rule", "f"),
};
