export const DIA_COMPARISON_VERIFICATION_DATE = "2026-12-11";

export const DIA_COMPARISON_EVIDENCE = {
  reference: {
    label: "State Street DIA fund page",
    url: "https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-dow-jones-industrial-average-etf-trust-dia",
    status: "fund_identity_verified",
    detail: "Identifies DIA as an ETF tracking the Dow Jones Industrial Average. Its fund page is not a documented, timestamped market-data API.",
  },
  quoteFeed: {
    label: "Tidelight tokenized-equities research feed",
    status: "redistribution_permission_unconfirmed",
    detail: "The read-only request returned provider_terms_unconfirmed and no quote. No market price was returned for comparison.",
  },
  stockPlus: {
    label: "Bitget Stock+",
    url: "https://www.bitget.com/docs/catalog/stock-plus/stock-quotes",
    status: "access_and_product_mapping_unverified",
    detail: "The documented quote route requires Stock+ market-data read permission. A no-key request returned code 40006 (Invalid ACCESS_KEY); the documentation does not establish rToken settlement or equivalence to Reality Spot.",
  },
  kraken: {
    label: "Kraken xStocks",
    url: "https://docs.kraken.com/api-reference/market-data/get-ticker-information",
    status: "not_dia_and_permission_unconfirmed",
    detail: "The observed AAPLx/USD ticker is a different instrument, has no provider timestamp, and Kraken requires prior permission for some commercial market-data uses.",
  },
} as const;
