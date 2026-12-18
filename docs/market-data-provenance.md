# Market data provenance and release gates

Status checked 14 December 2026. The read-only Kraken catalog adapter uses the official public AssetPairs endpoint. Tests use synthetic listing fixtures; observed market prices and raw provider snapshots are not stored in the repository.

## OKX funding metadata

The read-only adapter uses OKX's public `GET /api/v5/public/funding-rate` and `GET /api/v5/public/funding-rate-history` endpoints for one exact native instrument ID at a time. It preserves the provider's `instId`, endpoint source, local retrieval time, provider `ts` when supplied, raw source fields, `method`, `formulaType`, settlement state, and the native rate field. It does not join funding to the shared listing registry or assign an underlying, equity identity, user eligibility, or comparability.

OKX documents current `fundingRate` as the predicted rate for the upcoming settlement, not a realized rate. `nextFundingRate` is a separate next-period forecast; when present it stays separate. History `fundingRate` is retained as a historical forecast, while history `realizedRate` is explicitly labeled historical realized. Neither value asserts that any user's account was charged or credited. `settFundingRate` is retained in the provider source record but is not promoted to an applied-funding observation.

Current-rate freshness uses the provider `ts` return time and a local one-minute freshness limit. Missing or invalid provider time leaves freshness unknown and rejects the current rate; stale or implausibly future provider time also rejects it. `fundingTime` and `nextFundingTime` are kept as explicit schedule evidence. An interval is populated only as their positive difference when both provider timestamps are valid. The adapter never assumes a fixed interval. A forecast with an explicit settlement time at or before either the current provider clock or local retrieval time is not accepted as upcoming. A next-period forecast is not accepted when its explicit time is no later than the current settlement. Historical rows preserve their explicit `fundingTime`; their interval remains unknown because the history response supplies no next settlement time. A historical row missing `instType` retains its native ID and rates with contract type unknown. Future settlements and multiple exact-instrument rows for one settlement remain source evidence only, not accepted historical rates.

## Cross-venue funding compatibility

`lib/funding-rate-comparison.ts` is a read-only compatibility preflight, not a funding comparison or display feed. It uses the shared `MarketInstrumentDescriptorV1` and only marks a pair compatible when both sides carry the same evidence-backed canonical underlying mapping and supported perpetual type, matching quote and settlement currencies, the same indicative rate kind and supported unit, an explicitly matching settlement interval and settlement time, fresh provider and retrieval clocks within the configured skew, and current permission evidence scoped to cross-venue funding comparison. Unknown cadence, unequal cadence or settlement time, incompatible currencies or units, stale clocks, missing identity, or uncleared permission returns an explicit unavailable reason. The result preserves provider, venue, native product and instrument IDs, source URL, identity, permission evidence, and source clocks; it contains no rate or difference metric. Historical realized rates are not eligible for this current-period preflight.

No route or UI calls this preflight. The OKX adapter remains `review_required` and keeps public distribution disabled, so its observations do not meet the permission gate. Tests use synthetic providers, identities, rates, schedules, and terms only; no live funding request or provider snapshot is added.

The 14 December read-only check confirmed the current endpoint's native SWAP fields on an exact public contract request. The live history response returned `fundingRate`, `realizedRate`, and `fundingTime` but omitted `instType`, although the docs describe that field; the adapter therefore keeps contract type unknown for that response. The point-in-time public SWAP instruments sample checked that day did not expose an unambiguous stock label in the fields inspected. That sample is not evidence that OKX has no equity-perpetual products, and no equity identity is inferred from the funding endpoint. OKX funding data rights remain review-required for publication; no public quote route, UI, cron, credentials, account access, or trading behavior consumes these observations. Tests use synthetic rates only; no live funding values or provider snapshots are committed.

## OKX equity-perpetual coverage evidence

OKX's 4 March 2026 announcement describes USDT-margined perpetual futures for selected stocks, names AAPL/USDT and NVDA/USDT, and says the updates cover its API. It warns that product availability varies by region and may not apply to all customers. Separately, the Australia TradFi perpetual page displays `AAPLUSDT`; this display label is not established as an API `instId` and does not prove continuous availability. The stocks campaign names `TSLA-USDT-SWAP`, which is an exact identifier lead from campaign material only. None of these publications supplies a reconciled current API row, region/account eligibility, or permission for Tidelight to display market data.

OKX's API guide defines the catalog's native fields, including `instId`, `instType`, `state`, and `listTime`. The registry continues to require an exact API `instId` and a documented provider status for verified listing state. An announcement, display label, scheduled `listTime`, or campaign identifier does not establish that status or user eligibility. This work adds no mapping, public feed, price, or provider-data ingestion.

The [OKX API Agreement](https://www.okx.com/en-gb/help/okx-api-agreement) (last updated 28 July 2026) states in sections 9.3–9.4 that commercial API-service use, third-party market-data distribution/display, and data products require prior written authorization; section 9.4 applies to unauthenticated public endpoints as well. Public access is not permission to use or redistribute the data through Tidelight. The existing review-required data-rights gate remains in force.

A bounded 18 December 2026 read of one exact stock-perpetual contract returned catalog and funding-history rows with matching native ID and product type. History supplied separate predicted and realized fields. The current funding request timed out from the test environment; current forecast availability was not verified. No market values were retained. This point-in-time diagnostic establishes neither a full stock-perpetual catalog nor permission, account eligibility, or a public Tidelight data feed.

Sources: [OKX selected-equities listing announcement](https://www.okx.com/en-us/help/okx-to-list-perpetual-futures-for-selected-equities), [Australia TradFi perpetual market page](https://www.okx.com/en-au/markets/swap/usdt-tradfi/page/2), [OKX stocks campaign](https://www.okx.com/campaigns/stocks-trading-competition), [OKX API guide](https://www.okx.com/docs-v5/en/#rest-api-public-data-get-instruments).

Sources: [OKX Get funding rate](https://www.okx.com/docs-v5/en/#public-data-rest-api-get-funding-rate) and [OKX Get funding rate history](https://www.okx.com/docs-v5/en/#public-data-rest-api-get-funding-rate-history).

## Kraken tokenized assets

Kraken documents `GET /0/public/AssetPairs` with `aclass_base=tokenized_asset` to return tokenized-asset pairs. The adapter sends that exact unfiltered request, keeps Kraken's result key as the native instrument identity, and maps the listing into `MarketInstrumentDescriptorV1`. It also preserves `altname`, `wsname`, base and quote values and asset classes, `status`, `execution_venue`, the official source URL, and local retrieval time. Missing optional fields and the provider timestamp remain unknown. Native values such as `ZUSD` are retained exactly; no quote currency aliases are applied. The base value is retained as a unit label without inferring share size, settlement, or underlying identity.

Only a nonempty response where every row is valid and the request was not filtered can be a complete snapshot. Currency-only or malformed rows make the response partial. Empty, stale, rate-limited, filtered, or unavailable snapshots cannot mark omitted instruments inactive. Registry identity uses provider, venue, product, and the exact AssetPairs result key. Kraken documents `online`, `cancel_only`, `post_only`, `limit_only`, and `reduce_only` as provider states that establish a catalog listing; the original state is retained. This listing classification does not say a product is available to a user's account or that new orders can be placed. Kraken's API docs do not document a delisted status, so unknown states stay unknown and an omitted product becomes `missing`, never delisted. No listing dates, lot sizes, user-region assumptions, or product totals are recorded.

Kraken's API guide says prior permission is required for certain non-personal commercial uses of data from public endpoints, including market data, and directs requests to `marketdata@kraken.com`. Until that written permission and scope are recorded, Kraken values must not be distributed through Tidelight's public UI, API, or research products. The adapter reads listing metadata only; it does not request ticker prices or expose a live market route.

Kraken's market-hours guidance lists AAPLx among selected xStocks that can trade 24/7 in certain regions, while also stating that availability differs by region and asset. No region is established by an AssetPairs response or its `execution_venue` field. Kraken therefore remains unsupported in the production session calendar and reports an unknown session. A synthetic session test exercises the documented weekend exception only with explicit eligible-region evidence supplied to the generic calendar evaluator; an unverified region stays unknown.

Sources:

- [Kraken AssetPairs API](https://docs.kraken.com/api-reference/market-data/get-tradable-asset-pairs)
- [Kraken Ticker API](https://docs.kraken.com/api-reference/market-data/get-ticker-information)
- [Kraken xStocks availability](https://support.kraken.com/articles/xstocks-availability)
- [Kraken API terms guide](https://docs-legacy.kraken.com/api/docs/guides/global-intro/)
- [Kraken market hours](https://support.kraken.com/articles/market-hours-explained)
- [Kraken xStocks 24/7 trading announcement](https://blog.kraken.com/product/xstocks/24-7-on-kraken-pro)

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

`lib/market-liquidity-comparison.ts` implements spread, displayed quote-depth within a price band, and simulated buy/sell slippage from a bounded order-book fixture. The caller must supply the maximum book age and timestamp skew; the model will not choose a stale-data window or assume venue sessions. It compares only observations with approved data-use permission, evidence-backed matching underlying IDs, the same base unit and quote currency, a known matching session, and current synchronized provider timestamps. It caps each side at 100 levels. A missing required fact or a malformed book makes the comparison unavailable. On a valid but thin book, depth and spread remain available; simulated slippage is null on each side that cannot fill the requested size. This is a read-only calculation and never submits an order.

`lib/displayed-token-coverage.ts` adds a stricter, fixture-only measure for two venues listing the same verified equity or ETF token. An underlying match is insufficient. Each book needs its own exact product mapping, matching units, an active evidenced session and current permission for **depth comparison** (a quote grant is not enough). The compared venues need distinct providers and direct source identities. Catalog publication cannot follow the catalog capture; identity, session, disclosure and format evidence must be known by the book capture, with matching rules effective from the earlier of the two provider clocks. Caller-supplied age and skew limits, target base quantity and a midpoint band of 1–9,999 whole basis points are mandatory.

The accepted input is a **complete, aggregated price-level snapshot of the supplied depth**, with one row per price on each side. A separate provenance record ties the input format to the exact source and instrument and to its reviewed format documentation. An unspecified format, raw order rows, incremental updates or duplicate prices makes the comparison unavailable. The engine does not guess whether repeated prices should be added, replaced or deduplicated. A future adapter must verify its provider's row semantics before supplying this record; the record itself does not grant market-data rights.

For each book, count the displayed base quantities from the bid and ask inside that book's inclusive midpoint band. Two-sided coverage is `100 × min(bid quantity, ask quantity, target) / target`, rounded down to two decimal places. For example, a target of 4 with 6 bid units and 1 ask unit in the band gives 25%, not 100%. Both component quantities travel with the percentage. A valid snapshot can have zero displayed levels within the band; a missing book is not a zero. The model uses the decimal representation of each supplied number (up to 18 fractional places, amounts below 10¹⁸). It cannot recover precision already lost by a provider adapter.

The percentage describes only the captured levels, not hidden liquidity, a fill guarantee, a venue ranking or an execution recommendation.

The fixtures use synthetic venues, symbols, and prices only. No real spread, liquidity, or slippage values are committed or presented as observed market data. A live comparison still needs confirmed provider market-data permissions, supported depth endpoints, exact instrument mappings and units, and current session evidence for every compared venue. Kraken commercial permission and Bitget's unlinked redistribution scope remain blockers; the app has no live cross-venue order-book route.

## Shared instrument schema

Kraken now uses the shared `MarketInstrumentDescriptorV1` and the registry snapshot lifecycle. Its source record retains the native AssetPairs listing fields and retrieval provenance. Each catalog result carries `prior_permission_required`, and the commercial-use check remains false unless prior approval is explicitly supplied. There is no public Kraken quote route, ticker polling, quote publication, account access, or market-session claim. Registry verification does not expand Kraken's data-use permission.

This work makes no live order, account, custody, issuance, or redemption changes.
