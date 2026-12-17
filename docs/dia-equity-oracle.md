# DIA 24/7 equity reference: read-only boundary

Checked 17 December 2026. **Not connected.** This is DIA the oracle provider, not the Dow ETF with ticker DIA. The separate ETF check under `/markets/compare` does not satisfy this integration.

DIA's [feed guide](https://www.diadata.org/docs/dia-stack/data-products/24-7-price-feeds) describes a Lasernet oracle returning a USD-per-share reference and a publication timestamp. Its [chain reference](https://www.diadata.org/docs/dia-stack/architecture/core-components/lasernet/chain-information) identifies mainnet as 1050. The [deployment registry](https://www.diadata.org/docs/guides/dia-deployments) lists general RWA infrastructure. Neither the example's placeholder nor a general RWA contract establishes that a specific stock feed or organization is authorized. No live contract was queried and no address or data rights are configured here.

## What the library checks

1. `prepareDiaEquityRead` requires two independently reviewed records supplied by a trusted operator: the exact symbol, canonical equity ISIN and mainnet contract binding, and a time-bounded internal-research permission for that same feed. Neither record should come from a client request. A URL alone is not permission. This function only prepares read keys, never RPC or transaction calls.
2. `normalizeDiaEquitySnapshot` accepts all four decoded `getValue` results from one block, one approved address and one publication instant. Supply raw integer strings or bigints, never numbers. Price precision is 18 decimal places; timestamps are in seconds and the three flags are raw zero or one. The decoder preserves exact decimal USD strings, including sub-cent amounts.
3. Reject an expired or future observation, a mixed timestamp, a paused feed or an active corporate event. The same-time requirement is deliberately conservative until actual flag update behavior is verified. Publication, not retrieval, determines age; the current limit is two minutes. There is no last-price fallback.
4. Market-open readings can include a token-market fallback. Off-hours references are token-market medians. Neither proves that a stock traded, that a particular token converts one-for-one, or that a venue is open. An event flag does not determine the terms or timing of a split or dividend.

## Activation blockers

Obtain the provider's current equity-specific address, symbols, issuer mappings and written access scope; then independently validate the contract, flag clocks, corporate-event handling, and provider timestamps with a pinned-block read. The [launch announcement](https://www.diadata.org/blog/post/dia-launches-24-7-price-feeds-for-tokenized-stocks/) is context, not a current instrument list or authorization. No provider prices, calls, alerts, public redistribution, API, MCP, SDK, execution or settlement change is enabled. Public display and derived comparisons require separate approval and a new integration review.
