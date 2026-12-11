# ADR 0013: Shared market instrument descriptor

## Status

Proposed

## Context

Ticker strings do not identify products across venues. Tidelight already keeps US equities, Bitget Reality spot tokens, and Bitget stock perpetuals as separate legs. New read-only feeds also need to distinguish provider identity, venue/product identity, canonical underlying assets, contract terms, source times, and risk markers without changing old API contracts or order eligibility.

## Decision

- Add `MarketInstrumentDescriptorV1` in `lib/market-instrument-schema.ts` as an additive read-only contract. Keep `CanonicalInstrumentIdentity` and the current v1 public API response unchanged until an explicitly reviewed compatibility migration.
- Namespace each descriptor ID from provider, optional venue, optional venue product, and the exact native instrument ID. A ticker by itself is never a stable instrument or underlying ID.
- Keep Reality tokens, other stock tokens, stock perpetuals, and ETF perpetuals as distinct instrument types. Preserve the source's product fields; do not classify a product from a symbol suffix.
- Represent the underlying as either `null` or a namespaced canonical `assetId` plus a separately labeled display symbol and asset class. Unknown mappings stay null; do not infer them from suffixes or symbol similarity.
- Represent a sector as either `null` or a classification with an explicit taxonomy, source URL, and separate observation/provider clocks. Do not infer sectors from company names or ticker lists.
- Preserve provider/product status verbatim in `venueStatus`. Do not translate vendor-specific status labels into an eligibility or delisting claim without official semantics.
- Keep quote currency, settlement currency, and derivative terms explicit. Store source decimals as strings. Keep unknown terms null.
- Attach source evidence to every descriptor. `observedAt` is Tidelight's observation time; `providerTimestamp` is the source clock when supplied; `effectiveAt` is populated only when a source explicitly states the effective instant. These timestamps must not be substituted for one another.
- Keep session results, corporate actions, redistribution rights, and trading eligibility as separate contracts. A provider's US-market template or weekend-tradable flag is not a venue calendar, and a descriptor does not authorize an order or broader data redistribution.
- Roll out in this order: (1) publish the contract and fixtures; (2) add read-only provider catalog adapters and cross-check listing/quote feeds; (3) map verified identity, sector and risk metadata into Market Map, Strategy Lab, and Stocks Perpetual Desk; (4) add venue-effective corporate-action and session evidence; (5) expose stable read-only fields through REST, SDK, and MCP only where licensing/auth allows; (6) add portfolio and options insights only for data that passed those gates.

## Consequences

Consumers can compare instruments without equating their tickers. An absent underlying, timestamp, venue, contract term, or product capability remains visibly unknown. No live trading path, existing eligibility rule, published limit, or redistribution scope changes as a result of this schema alone.
