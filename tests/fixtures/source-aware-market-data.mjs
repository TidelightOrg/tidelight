export const syntheticKrakenAssetPairsResponse = {
  error: [],
  result: {
    "TESTx/USD": {
      altname: "TESTxUSD",
      wsname: "TESTx/USD",
      aclass_base: "tokenized_asset",
      base: "TESTx",
      aclass_quote: "currency",
      quote: "USD",
      status: "online",
    },
    "TESTBTC": {
      altname: "TESTBTC",
      wsname: "TEST/BTC",
      aclass_base: "currency",
      base: "TEST",
      aclass_quote: "currency",
      quote: "XXBT",
      status: "online",
    },
    "MYSTERY/USD": {
      wsname: "MYSTERY/USD",
      aclass_base: "tokenized_asset",
      base: "MYSTERY",
      aclass_quote: "currency",
      quote: "USD",
    },
  },
};

export const syntheticKrakenTickerResponse = {
  error: [],
  result: {
    "TESTx/USD": {
      a: ["101.25", "2", "2.000"],
      b: ["101.15", "1", "1.000"],
      c: ["101.20", "0.75"],
      v: ["20", "43.5"],
      p: ["100.9", "100.8"],
      t: [2, 11],
      l: ["99.5", "98.0"],
      h: ["102.3", "104.0"],
      o: "100.0",
    },
  },
};

export const syntheticVerifiedQuoteA = {
  sourceId: "fixture-a",
  sourceUrl: "https://example.test/provider-a",
  instrumentId: "provider-a:TEST",
  underlying: { assetId: "us-equity:TEST", evidenceUrls: ["https://example.test/identity"], verified: true },
  price: 100,
  priceBasis: "last_trade",
  quoteCurrency: "USD",
  observedAtMs: 1_800_000_000_000,
  providerTimestampMs: 1_800_000_000_000,
  session: "regular",
  distributionPermission: "approved",
};

export const syntheticVerifiedQuoteB = {
  ...syntheticVerifiedQuoteA,
  sourceId: "fixture-b",
  sourceUrl: "https://example.test/provider-b",
  instrumentId: "provider-b:TEST",
  price: 101.5,
  observedAtMs: 1_800_000_000_500,
  providerTimestampMs: 1_800_000_000_500,
};

export const syntheticBookA = {
  venueId: "venue-a",
  venueProductId: "TEST-USD-A",
  underlying: { assetId: "us-equity:TEST", evidenceUrls: ["https://example.test/identity"], verified: true },
  quoteCurrency: "USD",
  baseUnit: "share",
  bids: [{ price: 99.9, quantity: 2 }, { price: 99.5, quantity: 3 }],
  asks: [{ price: 100.1, quantity: 2 }, { price: 100.5, quantity: 3 }],
  providerTimestampMs: 1_800_000_000_000,
  observedAtMs: 1_800_000_000_000,
  session: "regular",
  distributionPermission: "approved",
};

export const syntheticBookB = {
  ...syntheticBookA,
  venueId: "venue-b",
  venueProductId: "TEST/USD-B",
  bids: [{ price: 99.8, quantity: 2 }, { price: 99.4, quantity: 3 }],
  asks: [{ price: 100.2, quantity: 2 }, { price: 100.6, quantity: 3 }],
  providerTimestampMs: 1_800_000_000_500,
  observedAtMs: 1_800_000_000_500,
};
