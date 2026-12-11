# Bitget instrument catalog verification

This catalog is a read-only discovery view. A Bitget listing or `online` status does not make an instrument eligible for Tidelight orders, Strategy Lab replays, or account automation.

Each `instruments[].instrument` is the shared `MarketInstrumentDescriptorV1` (`tidelight.market-instrument/v1`) from `lib/market-instrument-schema.ts`. Bitget-specific provider fields and the raw source record remain alongside it in `instruments[].sourceRecord`; descriptor IDs use the shared namespaced identity builder and each mapped record is checked by the shared runtime validator.

## Official discovery contracts

- [Bitget Market Data API](https://www.bitget.com/docs/catalog/market/market-data) documents `GET /api/v3/market/instruments`, a required `category`, optional `symbol`, and a limit of 20 requests per second per IP. It documents provider fields including `category`, `symbol`, `baseCoin`, `quoteCoin`, `status`, `type`, `isReality`, `instrumentType`, `marketRegion`, and `isin`. The docs define `isReality=yes/no` for spot instruments and say `symbolType` is deprecated. The documented discovery request has no cursor or pagination parameter.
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

## Source-of-record batch gap

The supplied private Schedule Market Briefings chat was not available through the shared public link in this environment, and the initial public share does not expose the claimed two listing batches. I therefore cannot identify which two batches that briefing meant. The July 2026 eight-contract batch above is fully cross-checked against live Bitget data. Bitget's [June 23 announcement](https://www.bitget.com/support/articles/12560603887279) reports 529 cumulative stock tokens and lists them, but that cumulative claim is not itself a current live listing snapshot. The complete spot instruments response was about 2.82 MB and the Context web tool truncated source content after 80,000 characters; only the explicit `RNVDAUSDT` record above was individually cross-checked here. The implementation discovers current spot rows at runtime and does not hard-code that historical 529 count.

## Feed failure behavior

The adapter revalidates each discovery feed every 30 minutes, marks provider data older than six hours stale, avoids retry loops under Bitget's documented rate limit, and retains a last non-empty observation for up to seven days on empty or failed feeds. Observations older than seven days are not displayed. Response source status and warnings travel with the catalog. If no usable prior catalog exists after a rate limit or provider failure, the endpoint returns `503` and the UI shows the unavailable state without substituting sample rows. Only exact provider status is displayed; it is not converted into Tidelight eligibility.
