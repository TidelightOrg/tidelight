import { indexMarketInstruments, marketInstrumentId } from "@tidelight/sdk/instruments";

const instruments = ["north", "south"].map(venueId => {
  const identity = { providerId: "example", venueId, venueProductId: "SPOT", nativeInstrumentId: "XYZ/USD" };
  return {
    ...identity, id: marketInstrumentId(identity), schemaVersion: "tidelight.market-instrument/v1",
    instrumentType: "stock_token", underlying: { assetId: "example:issuer-42", symbol: "XYZ", assetClass: "equity" },
    sector: null, contract: null, quoteCurrency: "USD", settlementCurrency: null,
    venueStatus: null, riskFlags: ["tokenized", "eligibility_unverified"],
    evidence: [{
      kind: "catalog", sourceUrl: "https://" + venueId + ".example/listings",
      observedAt: "2026-12-14T12:00:00Z", providerTimestamp: null, effectiveAt: null,
    }],
  };
});

const index = indexMarketInstruments(instruments);
for (const row of index.forUnderlying("example:issuer-42")) {
  console.log(row.id, row.evidence[0].sourceUrl);
}
console.log(index.get(instruments[0]).evidence[0].providerTimestamp);
