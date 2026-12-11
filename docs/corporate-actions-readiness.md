# Corporate-action research readiness

**Status:** deterministic normalization, split-adjustment, and protective-order review logic is implemented; live action ingestion and automatic market-history application remain disabled until the event instant, instrument unit basis, and source rights are verified.

## Source and API checks

Checked 11 December 2026 against official primary-source pages and read-only responses:

- SEC EDGAR's official [`companyfacts` API](https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json) returned XBRL facts including per-share dividend concepts with filing and reporting-period fields. The response does not provide an ex-date, listing venue, or venue-effective instant for those dividend facts. SEC's [EDGAR API documentation](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) describes `companyfacts` as company concepts/XBRL facts, not a corporate-actions calendar.
- Apple's official [stock FAQ](https://investor.apple.com/faq/default.aspx) and [dividend history](https://investor.apple.com/dividend-history/) describe past issuer actions. The FAQ reports the four-for-one split as 28 August 2020, while the dividend history table lists 31 August 2020 as the split row's payment date. Those issuer records do not establish an exact venue-effective instant for a market-data candle.
- NasdaqTrader's official [AAPL 7-for-1 notice](https://www.nasdaqtrader.com/TraderNews.aspx?id=dtn2014-16) identifies 9 June 2014 as the date AAPL traded at its new split-adjusted price. It does not publish a UTC instant; that must be derived from an authoritative Nasdaq session rule and calendar before it can be stored as an instant.
- A read-only request to Bitget's public [instrument endpoint](https://api.bitget.com/api/v3/market/instruments?category=USDT-FUTURES&symbol=AAPLUSDT) returned an online `AAPLUSDT` stock perpetual, with `baseCoin: AAPL`, `symbolType: stock`, `type: perpetual`, `isRwa: YES`, an ISIN, and a provider `requestTime`. The matching [candle endpoint](https://api.bitget.com/api/v3/market/candles?category=USDT-FUTURES&symbol=AAPLUSDT&interval=4H&type=market&limit=4) returned UTC epoch-millisecond timestamps and OHLCV rows. Those rows do not state whether they are split-adjusted or identify a split-adjustment basis.
- The connected Tidelight read-only equity lookup and search both returned `provider_terms_unconfirmed`: “Redistribution permission for the upstream market data has not been confirmed.” No Tidelight live action or listing data was available through those calls.

These checks do not establish that Bitget's stock perpetual, a Reality token, and the underlying listed share share equivalent corporate-action treatment. The module therefore requires an explicit canonical `underlyingAssetId`, venue, product/native identifier, verified share-equivalent unit basis, and confirmed unadjusted candle basis. It never derives an asset ID from a ticker or adjusts provider bars solely because a ticker matches.

## Runtime boundary

`lib/corporate-actions.ts` accepts exact UTC instants sourced directly or derived from a verified official venue-session rule. Session-derived instants carry separate session-rule provenance and a second content digest. Date-only or unknown times retain `effectiveAtMs: null`; split adjustment and protective-order math are disabled for them. A candle that straddles the effective instant is skipped because its OHLC cannot be uniformly transformed. Histories with no completed pre-effective candles are also reported as blocked rather than marked adjusted.

Cash dividends are a separate event kind. Split-history adjustment does not modify dividend events or produce perpetual funding settlements. Dividend order handling is marked for manual review because venue and broker adjustment behavior is not established.

The protective-order function consumes caller-supplied snapshots only. Its output is a hashed review record with zero writes and no executable operations. The displayed post-split values are mathematical comparisons, not exchange instructions. No account API, order placement, cancellation, modification, or database write is called from this module.

Tests use clearly labeled synthetic events in `tests/fixtures/corporate-actions.mjs`; fixture dates, ratios, identifiers, timestamps, and source hashes are not real issuer records. Live provider ingestion and automatic backtest integration need an authorized action source with venue-effective instants and an explicit candle adjustment/unit basis.
