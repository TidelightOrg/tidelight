import { indexMarketInstruments, marketInstrumentId } from "../../../sdk/typescript/src/instruments.ts";

export type ExampleVenue = "north" | "south";
export type ExampleProduct = "SPOT" | "SWAP";

function identity(venueId: ExampleVenue, venueProductId: ExampleProduct) {
  return { providerId: "example", venueId, venueProductId, nativeInstrumentId: "XYZ/USD" };
}

function fixture(venue: ExampleVenue, product: ExampleProduct, mapped: boolean) {
  const key = identity(venue, product);
  return {
    ...key,
    id: marketInstrumentId(key),
    schemaVersion: "tidelight.market-instrument/v1",
    instrumentType: mapped ? "stock_token" : "unknown",
    underlying: mapped ? { assetId: "example:issuer-42", symbol: "XYZ", assetClass: "equity" } : null,
    riskFlags: mapped ? ["tokenized", "eligibility_unverified"] : ["underlying_unverified", "eligibility_unverified"],
    quoteCurrency: "USD",
    settlementCurrency: null,
    contract: null,
    venueStatus: null,
    sector: null,
    evidence: [{
      kind: "catalog",
      sourceUrl: "https://" + venue + ".example/listings",
      observedAt: "2026-12-14T12:00:00Z",
      providerTimestamp: null,
      effectiveAt: null,
    }],
  };
}

const index = indexMarketInstruments([
  fixture("north", "SPOT", true),
  fixture("south", "SPOT", true),
  fixture("south", "SWAP", false),
]);

export function lookupExample(venue: ExampleVenue, product: ExampleProduct) {
  const query = identity(venue, product);
  const match = index.get(query);
  const related = match?.underlying ? index.forUnderlying(match.underlying.assetId).map(row => row.id) : [];
  return { query, match, related };
}
