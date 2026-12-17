# Bitget instrument catalog verification

This catalog is a read-only discovery view. A Bitget listing or `online` status does not make an instrument eligible for Tidelight orders, Strategy Lab replays, or account automation.

Each `instruments[].instrument` is the shared `MarketInstrumentDescriptorV1` (`tidelight.market-instrument/v1`) from `lib/market-instrument-schema.ts`. Bitget-specific provider fields and the raw source record remain alongside it in `instruments[].sourceRecord`; descriptor IDs use the shared namespaced identity builder and each mapped record is checked by the shared runtime validator.

## Official discovery contracts

- [Bitget Market Data API](https://www.bitget.com/docs/catalog/market/market-data) documents `GET /api/v3/market/instruments`, a required `category`, optional `symbol`, and a limit of 20 requests per second per IP. It documents provider fields including `category`, `symbol`, `baseCoin`, `quoteCoin`, `status`, `type`, `isReality`, `instrumentType`, `marketRegion`, and `isin`. The docs define `isReality=yes/no` for spot instruments while the [instruments reference](https://www.bitget.com/docs/catalog/market-market-data/market-instruments) lists `symbolType` separately. The documented discovery request has no cursor or pagination parameter.
- [Bitget Reality Market Data API](https://www.bitget.com/docs/catalog/reality/market-data) documents the public Stock Info endpoint. `symbol` is optional and omitting it returns all Reality trading pairs; returned `code` is the underlying stock ticker, separate from the Reality token pair symbol.
- No sector classification appears in the documented instrument response fields. The catalog therefore returns `sector: null` unless Bitget adds a verified sector field.

## Read-only response evidence

Responses below came from `https://api.bitget.com` with `Accept: application/json` on December 11, 2026. The `requestTime` values are Bitget's response timestamps.

| Request | Response evidence |
| --- | --- |
| `GET /api/v3/market/instruments?category=SPOT&symbol=RNVDAUSDT` | `code=00000`, `requestTime=1796986568802` (`2026-12-11T10:56:08.802Z`), one row: `symbol=RNVDAUSDT`, `category=SPOT`, `baseCoin=rNVDA`, `quoteCoin=USDT`, `symbolType=stock`, `instrumentType=stock`, `marketRegion=US`, `isin=US67066G1040`, `isReality=yes`, `status=online`. |
| `GET /api/v3/reality/market/stock-info?symbol=RNVDAUSDT` | `code=00000`, `requestTime=1796986599240` (`2026-12-11T10:56:39.240Z`), one row: `symbol=RNVDAUSDT`, `code=NVDA`, `tradingPeriod=[overnight, pre_market, regular, after_hours]`, `weekendTradable=yes`. |
| `GET /api/v3/market/instruments?category=USDT-FUTURES&symbol=NVDAUSDT` | `code=00000`, `requestTime=1796986566207` (`2026-12-11T10:56:06.207Z`), one row: `symbol=NVDAUSDT`, `category=USDT-FUTURES`, `baseCoin=NVDA`, `quoteCoin=USDT`, `symbolType=stock`, `instrumentType=stock`, `marketRegion=US`, `isin=US67066G1040`, `isRwa=YES`, `type=perpetual`, `status=online`, `minLeverage=1`, `maxLeverage=100`. |

The spot token and stock perpetual share an explicit provider-supplied ISIN, while their Bitget product IDs stay distinct (`SPOT:RNVDAUSDT` and `USDT-FUTURES:NVDAUSDT`). The spot token's underlying ticker comes from Reality Stock Info's `code`; the futures underlying ticker comes from the futures row's `baseCoin`. If either the ISIN or the corresponding explicit ticker field is missing, the adapter leaves the underlying null and marks it unverified. It never strips a prefix or suffix from a market symbol to invent an identity. A non-US stock or ETF perpetual is retained with `instrumentType=unknown` until a matching global schema type exists, while preserving the provider's region, instrument type, exact contract and ISIN.

## Verified stock-perpetual ETF launch batch

Bitget's [July 16 launch announcement](https://www.bitget.com/support/articles/12560603889701) says eight USDT perpetuals launched July 20, 2026: `NVDLUSDT`, `TSLLUSDT`, `GGLLUSDT`, `AMZUUSDT`, `METUUSDT`, `AAPUUSDT`, `MSFUUSDT`, and `TZAUSDT`. The announcement states USDT settlement and 20x max leverage. All eight were checked individually against the live `USDT-FUTURES&symbol=<pair>` discovery endpoint on December 11; each returned `instrumentType=etf`, `marketRegion=US`, `isRwa=YES`, `type=perpetual`, `status=online`, `minLeverage=1`, and `maxLeverage=20`.

| Contract | Bitget ISIN | Live request time (UTC) |
| --- | --- | --- |
| `NVDLUSDT` | `US38747R8271` | `2026-12-11T11:05:02.681Z` |
| `TSLLUSDT` | `US25460G2865` | `2026-12-11T11:04:38.438Z` |
| `GGLLUSDT` | `US25461A8412` | `2026-12-11T11:04:34.952Z` |
| `AMZUUSDT` | `US25461A8586` | `2026-12-11T11:05:07.454Z` |
| `METUUSDT` | `US25461A8099` | `2026-12-11T11:04:54.660Z` |
| `AAPUUSDT` | `US25461A8743` | `2026-12-11T11:05:14.961Z` |
| `MSFUUSDT` | `US25461A8669` | `2026-12-11T11:04:57.955Z` |
| `TZAUSDT` | `US25461H3259` | `2026-12-11T11:05:11.596Z` |

The underlying ETF risk annotations use official issuer references keyed by the live Bitget ISIN, never ticker parsing. GraniteShares describes NVDL as a 2x daily NVDA ETF. Direxion's [single-stock ETF list](https://www.direxion.com/single-stock-etfs) identifies TSLL, GGLL, AMZU, METU, AAPU, and MSFU as 200% daily bull ETFs. Direxion's [TZA product page](https://www.direxion.com/product/daily-small-cap-bull-bear-3x-etfs) identifies TZA as a -300% daily Russell 2000 ETF. The adapter marks TZA's verified inverse exposure and keeps the Bitget perpetual's own `contract.isInverse` null because Bitget's instrument response supplies no such contract field. Perpetual leverage remains represented separately by the venue-returned `maxLeverage`.

## December 2026 stock-perpetual listing batches

Two first-party Bitget listing articles now identify the December batches directly. The private Schedule Market Briefings chat remains unavailable through its shared link, so these batch identities come from the supplied official article URLs, not from interpreting a cumulative listing article. These are **USDT-settled perpetual contracts** in Bitget's `USDT-FUTURES` product category; they are not direct spot-share listings. Both articles say the contracts trade 24/7 and settle funding every eight hours. Their risk notice says the contracts are not securities and do not represent actual ownership of underlying stocks, related stock tokens, or indices.

The [December 8 announcement](https://www.bitget.com/support/articles/12560603902622) was published at `2026-12-08T14:55:41+08:00` (`2026-12-08T06:55:41Z`) and states that these eight pairs launched on December 8 (UTC+8). It specifies USDT settlement, 24/7 trading, and an eight-hour funding interval; it does **not** state a max leverage value.

| Bitget pair | API `instrumentType` | API `fullName` | API ISIN | Dec 11 API `maxLeverage` | API `requestTime` (UTC) |
| --- | --- | --- | --- | --- | --- |
| `SPYMUSDT` | `etf` | `SPDR Portfolio S&P 500 ETF` | `US78464A8541` | `20` | `2026-12-11T16:08:04.428Z` |
| `SPMOUSDT` | `etf` | `S&P 500 Momentum ETF` | `US46138E3392` | `20` | `2026-12-11T16:08:27.565Z` |
| `AVUVUSDT` | `etf` | `American Century Etf Trust Avantis U S Small Cap Value Etf Usd` | `US0250728773` | `20` | `2026-12-11T16:08:24.431Z` |
| `VXUSUSDT` | `etf` | `Vanguard Total Intl Stock ETF` | `US9219097683` | `20` | `2026-12-11T16:08:29.315Z` |
| `DAMDUSDT` | `etf` | `2X Short AMD ETF` | `US88636W6194` | `20` | `2026-12-11T16:08:40.321Z` |
| `NVDUSDT` | `etf` | `GraniteShares 2x Short NVDA Daily ETF` | `US38747R6291` | `20` | `2026-12-11T16:08:34.419Z` |
| `ANDDUSDT` | `etf` | `2x Short Anthropic Daily ETF` | Not returned | `50` | `2026-12-11T16:08:45.751Z` |
| `ANUUUSDT` | `etf` | `2x Long Anthropic Daily ETF` | Not returned | `50` | `2026-12-11T16:08:31.155Z` |

The [December 9 announcement](https://www.bitget.com/support/articles/12560603902789) was published at `2026-12-09T15:31:36+08:00` (`2026-12-09T07:31:36Z`) and states that these four pairs launched on December 9 (UTC+8). It specifies USDT settlement, 24/7 trading, an eight-hour funding interval, and a 20x max leverage value for this batch.

| Bitget pair | API `instrumentType` | API `fullName` | API ISIN | Dec 11 API `maxLeverage` | API `requestTime` (UTC) |
| --- | --- | --- | --- | --- | --- |
| `HONUSDT` | `stock` | `Honeywell` | `US4385162056` | `20` | `2026-12-11T16:08:47.776Z` |
| `QTUMETFUSDT` | `etf` | `Defiance Quantum ETF` | `US26922A4206` | `20` | `2026-12-11T16:08:42.017Z` |
| `NTSKUSDT` | `stock` | `Netskope, Inc.` | `US64119N6085` | `20` | `2026-12-11T16:08:43.661Z` |
| `CIBRUSDT` | `etf` | `First Trust Cybersecurity ETF` | `US33734X8469` | `20` | `2026-12-11T16:08:36.647Z` |

Each row above came from an individual read-only `GET /api/v3/market/instruments?category=USDT-FUTURES&symbol=<pair>` request to `api.bitget.com`. Every response returned `code=00000`, `category=USDT-FUTURES`, `type=perpetual`, `marketRegion=US`, `isRwa=YES`, and `status=online`; `quoteCoin=USDT`; `instrumentType` is the specific value shown in the table. The per-row response timestamps and selected raw fields are preserved in the [dated response fixture](../tests/fixtures/bitget-stock-perp-listing-batches-2026-12-11.json). The [focused regression test](../tests/bitget-listing-batches.test.mjs) verifies each article's exact symbol set and provenance, and that these rows remain futures perpetuals. It does not assert a cumulative catalog size or a stable leverage limit.

Bitget's `symbolType` field says `crypto` for the Dec 9 `HONUSDT`, `QTUMETFUSDT`, `NTSKUSDT`, and `CIBRUSDT` rows, while the same responses say `instrumentType=stock` or `instrumentType=etf`. The adapter uses `instrumentType` and preserves raw provider data for review.

### Unresolved source conflicts

- **SPYM:** Bitget's Dec 8 article calls SPYM the SPDR Portfolio S&P 1500 Composite Stock Market ETF. Bitget's Dec 11 API row reports `fullName=SPDR Portfolio S&P 500 ETF` and ISIN `US78464A8541`. State Street's [issuer page](https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-portfolio-sp-500-etf-spym) identifies SPYM as its S&P 500 ETF and lists the same ISIN, matching the API but conflicting with Bitget's article description. The evidence fixture leaves `canonicalUnderlyingId` null; this record does not resolve which reference Bitget intended.
- **NVD:** Bitget's Dec 8 article calls NVD a 2x long NVDA ETF. Its Dec 11 API row calls it `GraniteShares 2x Short NVDA Daily ETF`. GraniteShares' [NVD page](https://graniteshares.com/etfs/nvd/) identifies NVD as a -2x daily NVDA ETF and labels the underlying `NVDA`. The dated fixture preserves all three source claims and deliberately asserts no canonical risk direction; the risk mapping is handled separately.
- **ANDD and ANUU:** Bitget's Dec 8 article describes these as Anthropic daily bear and bull ETF products, but both API rows return `isin=null`. Direxion's [Anthropic bull/bear page](https://www.direxion.com/product/daily-anthropic-bull-bear-etfs-anto-antd) uses the symbols ANTO and ANTD. This evidence does not establish that either is equivalent to Bitget's ANDD or ANUU, so their underlying IDs remain null.
- **Leverage observations:** Dec 9's article says 20x for its four listed contracts, and their Dec 11 API `maxLeverage` values are all `20`. The Dec 8 article has no max-leverage statement; the separate Dec 11 API observations for its ANDD and ANUU rows are `50`, while its other six rows are `20`. These are dated venue observations, not a stable product cap or a cross-batch rule.

Bitget's [June 23 announcement](https://www.bitget.com/support/articles/12560603887279) reports 529 cumulative stock tokens, but that historical cumulative claim is not a current live listing snapshot and is not used to identify either dated futures batch. The catalog continues to discover the current instruments feed at runtime rather than hard-coding a market-wide count.

### Issuer fund focus · December 17, 2026

Market Map, Strategy Lab and the Stocks Perpetual Desk can filter a subset of the catalog by **Fund focus**. The labels summarize an issuer's fund objective, not a Bitget sector, a complete holdings breakdown, an opinion on the contract's reference formula or authorization to trade. They accompany Bitget's own name, native contract ID, source link and status. No static list is used to add a missing instrument.

| Bitget contract | Identifier in the public record | Issuer source | Focus |
| --- | --- | --- | --- |
| `AVUVUSDT` | `US0250728773` | [Avantis Investors](https://www.avantisinvestors.com/avantis-investments/en-us/avantis-us-small-cap-value-etf/AVUV/) | US small-cap value |
| `CIBRUSDT` | `US33734X8469` | [First Trust](https://www.ftportfolios.com/ETF/CIBR) | Cybersecurity |
| `QTUMETFUSDT` | `US26922A4206` | [Defiance](https://www.defianceetfs.com/qtum/) | Quantum computing and machine learning |
| `SPMOUSDT` | `US46138E3392` | [Invesco](https://www.invesco.com/us/en/financial-products/etfs/invesco-sp-500-momentum-etf.html) | US equity momentum |
| `SPYMUSDT` | `US78464A8541` | [State Street](https://www.ssga.com/us/en/institutional/etfs/state-street-spdr-portfolio-sp-500-etf-spym) | US large-cap equities |
| `VXUSUSDT` | `US9219097683` | [Vanguard fact sheet](https://institutional.vanguard.com/assets/corp/fund_communications/pdf_publish/us-products/fact-sheet/F3369.pdf) | International equities outside the US |

The six public rows were rechecked through the [Tidelight catalog](https://tidelight.app/api/market/instrument-catalog). For QTUM and VXUS, the issuer's published CUSIP matches the nine-character national identifier inside Bitget's US ISIN. The other four issuers publish the ISIN. Defiance's ticker is QTUM, but Bitget's ETF contract uses the **QTUMETF** base, not the unrelated **QTUM** crypto contract.

The client-only lookup checks native product ID, ISIN, US ETF classification, RWA flag, settlement and units against the descriptor, source record and original provider fields. It rejects duplicate rows and unknown classifications. It surfaces conflicting [December 8](https://www.bitget.com/asia/support/articles/12560603902622) launch descriptions for SPYM (index) and SPMO (issuer), as well as conflicting `symbolType=crypto` fields if still present for the [December 9](https://www.bitget.com/support/articles/12560603902789) QTUMETF and CIBR listings. The launch article attributes SPMO to State Street, but the listed ISIN is Invesco's. No historical fixture or canonical identity is rewritten. The API response, execution, replay and risk gates are unchanged.

## Feed failure behavior

The adapter revalidates each discovery feed every 30 minutes, marks provider data older than six hours stale, avoids retry loops under Bitget's documented rate limit, and retains a last non-empty observation for up to seven days on empty or failed feeds. Observations older than seven days are not displayed. Response source status and warnings travel with the catalog. If no usable prior catalog exists after a rate limit or provider failure, the endpoint returns `503` and the UI shows the unavailable state without substituting sample rows. Only exact provider status is displayed; it is not converted into Tidelight eligibility.

Freshness is checked before replacing the last usable observation. Even inside the six-hour allowance, a lower provider timestamp or an older overlapping request does not replace a newer snapshot. The retained data is labeled stale on that refresh; a late request cannot replace the newer completed request in the cache. Rows that do not match their requested product category are omitted instead of being assigned another endpoint's timestamps. A partially usable response remains partial. If a feed is wholly misrouted, the adapter keeps its last usable snapshot or reports it unavailable.

Reality lookup matches the exact native symbol. Conflicting ticker values for that symbol leave the underlying unresolved rather than picking an arbitrary update. These checks do not make absence proof of delisting and do not widen venue, data, or order eligibility.

### Review notice evidence against a captured catalog

Build a private local report only after capturing any notice scans of interest and the local Bitget observation state. The report itself makes no network calls or file writes; use a private destination if you redirect its output. Use Node.js 22.18 or newer.

```shell
node scripts/report-bitget-listing-evidence.mjs \
  --as-of 2026-12-17T02:00:00.000Z --state /private/catalog-state.json \
  /private/listing-scan.json /private/delisting-scan.json > /private/listing-evidence.json
```

- A recognized announcement subtype or title, an exact native symbol, and explicit product evidence are required before a catalog comparison. For futures either the title must name the USDT-margined product, or an optional reviewed article must separately establish the exact product scope. A generic “futures” tag and an `USDT` suffix alone do not prove the same category. A generic delisting subtype alone cannot say whether the notice applies to spot or futures. Older exports without raw type/subtype remain announcement evidence, without a join. Exports predating captured query windows show an unknown window rather than inferred completeness.
- A provider release timestamp can be compared to both catalog receipt and provider clocks. The unverified display time cannot establish before/after release. Catalog launch metadata is shown separately and does not establish actual trading or settlement.
- A matching row at the captured scope clock is not a live query. An older row is last-known only. Offline, maintenance, no match, and incomplete coverage never imply delisting or permission to trade.
- The report checks consistency of supplied capture fields; it does not authenticate the local files, recover article contents or prove an event occurred. Nonzero exit distinguishes invalid input/partial scan or contradictory evidence from complete local comparison. It is not a hosted watcher or a public data channel.


For a listing whose heading only says “Stock Perps,” you can supply a reviewed copy of the official article’s settlement information using `--article-scope /private/reviewed-article.json`. Only copy terms present for the same pairs on the cited page. Use the full native pair IDs from the launch sentence and the root symbols in the same stock-perps specification table; the table must explicitly say the settlement asset is USDT. `reviewedAt` is when the operator inspected the page, not the notice, launch, or execution time. Here is a synthetic input shape (the shown ID and terms are placeholders, not valid evidence):

```json
{
  "schema": "tidelight.bitget-listing-article-scope/v1",
  "articleId": "12345",
  "title": "Bitget Announcement on the Listing of DEMOUSDT Stock Perps",
  "url": "https://www.bitget.com/support/articles/12345",
  "reviewedAt": "2026-12-17T01:39:43.000Z",
  "market": "stock_perpetual",
  "settlementAsset": "USDT",
  "tableRootSymbols": ["DEMO"],
  "bodyNativeSymbols": ["DEMOUSDT"]
}
```

Titles, source article IDs, exact pair sets, product and review clocks must agree. Mixed products, conflicting settlement assets or contradictory supplied captures are quarantined. The report labels this path `supplied_public_article_terms` and cites its URL and review time; it does not fetch or authenticate it on your behalf, establish new listing/delisting outcomes, or waive data rights. It never overrides a spot notice or claims scope for a delisting or generic product-update notice.
