# Market data provenance and release gates

Status checked 11 December 2026. The adapter code is read-only and has no network fetch path. Tests use synthetic fixtures; observed market prices and provider payloads are not stored in the repository.

## Kraken tokenized assets

Kraken documents `GET /0/public/AssetPairs` with `aclass_base=tokenized_asset` for tokenized asset pairs and `GET /0/public/Ticker` with `asset_class=tokenized_asset` for tokenized-pair ticker data. A current read-only check of the official public endpoints returned tokenized pairs including `AAPLx/USD` with venue status `online`; a ticker request for that pair returned the documented bid, ask, last-trade, and volume fields. The pair parser records Kraken's venue identity and listing provenance, leaves the underlying unresolved, and does not infer a provider timestamp or market session. Kraken's Ticker response does not include a timestamp for the last trade.

Kraken's API guide says prior permission is required for certain non-personal commercial uses of data from public endpoints, including market data, and directs requests to `marketdata@kraken.com`. Until that written permission and scope are recorded, Kraken values must not be distributed through Tidelight's public UI, API, or research products. The technical parser is retained for fixture-level contract validation only.

Kraken support describes xStocks as tokenized representations, and its current market-hours guidance includes different availability for selected products. The guidance is not a verified per-instrument session record. This adapter therefore reports `Market session unknown`; a session engine must supply an evidenced phase before the app can label regular, extended, overnight, or closed hours.

Sources:

- [Kraken AssetPairs API](https://docs.kraken.com/api-reference/market-data/get-tradable-asset-pairs)
- [Kraken Ticker API](https://docs.kraken.com/api-reference/market-data/get-ticker-information)
- [Kraken xStocks availability](https://support.kraken.com/articles/xstocks-availability)
- [Kraken API terms guide](https://docs-legacy.kraken.com/api/docs/guides/global-intro/)
- [Kraken market hours](https://support.kraken.com/articles/market-hours-explained)

## DIA reference

State Street identifies DIA as the SPDR Dow Jones Industrial Average ETF Trust. Its fund page reports a fund market price with an explicit as-of date and describes the ETF's objective as tracking the Dow Jones Industrial Average. That makes DIA an ETF reference for the index basket, not the reference price for an individual company share. The page is not a documented, timestamped market-data API, so it is not wired as a live quote source. A licensed quote provider or documented official machine-readable endpoint is still needed for a DIA reference series.

Source: [State Street DIA fund page](https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-dow-jones-industrial-average-etf-trust-dia).

## DIA cross-venue comparison route

`/markets/compare` is a user-facing availability view, not a live quote panel. A read-only Tidelight tokenized-equities research request for `DIA` returned `provider_terms_unconfirmed` with no quote payload. The public State Street page verifies DIA's fund identity but does not provide the documented timestamped machine-readable quote route required here. As checked on 11 December 2026, there is no valid DIA reference observation to compare.

Bitget's documented Stock+ route is `GET /api/v3/stockplus/market/quote?symbol=AAPL.US`; a no-key request returned JSON `code=40006`, `msg=Invalid ACCESS_KEY`. The route requires Stock+ market-data read permission. It does not document rToken settlement or a same-product mapping to Bitget Reality Spot. An earlier public read of the separate Bitget Reality Spot product `RAAPLUSDT` showed `baseCoin=rAAPL`, `isReality=yes`, an ISIN, an online instrument status, and a Reality reference mapping to AAPL; its quote response supplied a provider timestamp. That AAPL Reality product is not DIA and does not establish Stock+ equivalence. Numeric quote values were not saved.

Kraken's public `AAPLx/USD` ticker request returned bid, ask, last, and volume, but no provider timestamp. Its AssetPairs response identified `AAPLx/USD` as online. This is an AAPL tokenized-asset pair, not DIA. Kraken's API guidance requires prior permission for certain non-personal commercial uses, including market data. No Kraken values are eligible for the public Tidelight comparison until permission and exact product mapping are verified.

The client comparator in `lib/exact-market-quote-comparison.ts` accepts the shared `MarketInstrumentDescriptorV1` for each venue product and requires a separately verified exact-instrument mapping with evidence URLs; a common company or index underlying alone is insufficient. It accepts only the existing `MarketPriceBasis` values (`last_trade`, `bid`, `ask`, `midpoint`, `official_close`, `nav`) and requires both venues to use the same basis, currency, and base unit. Both observations must name their venue, product, native ID, source URL, and carry fresh provider and retrieval timestamps within the caller's comparison window. Session evidence must bind the claimed phase to the same venue, include a source URL and observation time, and bound both the quote timestamp and evaluated time within its effective-from/effective-until window. Approved data rights must be evidenced by a terms URL tied to the source and exact instrument, the `public_quote_comparison` scope, and observation/effective dates that cover both quote timestamps and display time; expired or missing scope stays unavailable. The DIA route shows no synthetic or stale fallback values. Its availability statements reflect the dated source check above and must be refreshed before treating them as current.

Comparator tests use synthetic venue/product identifiers and prices only. They cover exact product matching, provenance requirements, stale and off-hours labeling, empty feeds, quote semantics, and redistribution permission. No real price, licensed feed, API credential, or account action is included.

## Bitget Stock+ and Reality Spot

Bitget documents the Stock+ real-time quote endpoint as `GET /api/v3/stockplus/market/quote?symbol=...`, with `ticker.region` identifiers such as `AAPL.US`, market-data read permission, a latest trade timestamp, trade status, and pre-market, post-market, and overnight quote objects. The documented endpoint describes securities market data; it does not document rToken settlement or identify the quote as the same product as Bitget Reality Spot.

An actual no-key read-only request to the Stock+ quote and static-information endpoints returned `code=40006` and `msg=Invalid ACCESS_KEY`. The Stock+ route remains off until credentials with the documented read permission and a verified product mapping are available. No authenticated call or account write was made.

Separate public Bitget Spot and Reality market-data reads for `RAAPLUSDT` returned an online Spot instrument with `baseCoin=rAAPL`, `isReality=yes`, an ISIN, and a Reality metadata mapping to `AAPL`. This confirms the existing Tidelight Reality Spot path identifies a separate listed instrument. It does not prove Stock+ is its settlement or price source. The price payload is not stored in code or fixtures.

Source: [Bitget Stock+ market-data docs](https://www.bitget.com/docs/catalog/stock-plus/stock-quotes).

## Quote labels and comparison rules

`lib/source-aware-market-data.ts` separates the age of a provider quote from the age of its retrieval. If the provider supplies no quote timestamp, quote freshness stays unverified even when the response was retrieved recently. Session labels require an explicit phase from an evidenced schedule; missing session evidence stays unknown. Quote comparisons also require explicit distribution permission, verified underlying identity, matching currency and price basis, a known matching session, fresh provider timestamps, and a narrow capture window.

Cross-venue discrepancy checks run only when both observations have a verified underlying identity with evidence URLs, the same quote currency, the same price basis, the same known market session, fresh provider timestamps, and timestamps within the comparison window. Unverified products such as an unmapped xStock, DIA-as-single-stock proxy, or Stock+ response cannot enter that comparison.

## Cross-venue liquidity model

`lib/market-liquidity-comparison.ts` implements spread, displayed quote-depth within a price band, and simulated buy/sell slippage from a bounded order-book fixture. The caller must supply the maximum book age and timestamp skew; the model will not choose a stale-data window or assume venue sessions. It compares only observations with approved data-use permission, evidence-backed matching underlying IDs, the same base unit and quote currency, a known matching session, and current synchronized provider timestamps. It caps each side at 100 levels and returns an explicit unavailable state when a required fact is missing, the book is malformed, or displayed depth cannot fill the requested size. This is a read-only calculation and never submits an order.

The fixtures use synthetic venues, symbols, and prices only. No real spread, liquidity, or slippage values are committed or presented as observed market data. A live comparison still needs confirmed provider market-data permissions, supported depth endpoints, exact instrument mappings and units, and current session evidence for every compared venue. Kraken commercial permission and Bitget's unlinked redistribution scope remain blockers; the app has no live cross-venue order-book route.

## Shared instrument schema follow-up

The local Kraken read model follows the agreed descriptor fields (`id`, instrument type, venue/product/native IDs, nullable underlying, quote/settlement currency, venue status, risk flags, and provenance evidence) so this branch remains typecheckable against current `main`. It intentionally reports the underlying and settlement currency as unknown and defaults availability/session to unknown when source evidence is missing. After `MarketInstrumentDescriptorV1` clears review, replace the local shape with the shared export and verify round-trip schema validation; this migration must not infer product equivalence or expand data-use permission.

This work makes no live order, account, custody, issuance, or redemption changes.
