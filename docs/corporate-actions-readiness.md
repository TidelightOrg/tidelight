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

## Bitget META contract notice snapshot

On 11 December 2026, Bitget's official [METAUSDT dividend-adjustment notice](https://www.bitget.com/support/articles/12560603902650) was retrieved through Context.dev's main-content Markdown extraction at `2026-12-11T21:14:17Z`. The stored SHA-256 `2abf8097bafbf7a2bb4056c0c6d626381897ee59fc313afbda365494b6ab540f` covers that extracted Markdown UTF-8 body, not Bitget's raw HTTP response bytes. The article's display header and JSON-LD publication timestamps differ; the event model leaves `publishedAt` unset. The source retrieval request ID is `02a8b0dc-353d-4d60-b148-15b74aab2bd7`.

The notice names the Bitget `METAUSDT` USDT-FUTURES stock perpetual, a provisional USD `0.52` per share adjustment amount, and a date-only underlying ex-date of 14 December 2026 ET. It announces gradual processing from 09:00 on 12 December 2026 UTC+8 (`2026-12-12T01:00:00Z`). The ex-date is not converted to an instant. Bitget says its contract adjustment is posted as a funding-fee entry, with long positions credited and short positions deducted subject to netting rules. That contractual entry is separate from recurring periodic funding. No processing or adjustment observation is stored; once the announced start passes, the view reports that no observation was recorded, never that settlement completed.

Meta's official [quarterly cash-dividend release](https://investor.atmeta.com/investor-news/press-release-details/2026/Meta-Announces-Quarterly-Cash-Dividend-f5cb64357/default.aspx), published 3 December, declares USD `0.525` per share, a record date of 14 December at close of business, and payment on 22 December. Those are issuer shareholder terms. The record date is not labeled as the ex-date, the shareholder declaration does not prove ownership or rights in a Bitget contract, and it does not determine or confirm Bitget's separate provisional adjustment.

The underlying ID convention `us-equity:cik-0001326801` is carried with two separate identity references. Bitget's public [instrument response](https://api.bitget.com/api/v3/market/instruments?category=USDT-FUTURES&symbol=METAUSDT) matched `symbol=METAUSDT`, `baseCoin=META`, USDT-FUTURES stock perpetual, ISIN `US30303M1027`, and online status; its provider `requestTime` was `1797023839656` (`2026-12-11T21:17:19.656Z`). The SEC's [submissions response](https://data.sec.gov/submissions/CIK0001326801.json) matched CIK `0001326801`, Meta Platforms, Inc., tickers META/METAM, and Nasdaq (listed twice). The Bitget identity response's raw-body digest was not captured; the SEC response retrieval time and digest were not captured either. Meta IR's release retrieval time and digest were also not captured. These limitations remain explicit in the data model rather than receiving invented hashes or times. Bitget's native contract key stays `BITGET` / `METAUSDT`; it is not replaced by the underlying ID.

The card is a versioned read-only evidence snapshot, not a settlement feed. It performs no account, wallet, order, or funding requests and does not make user-specific entitlement calculations. No live action or account update is inferred from the announcement.

## Bitget EWYUSDT notice evidence

Checked 14 December 2026 against Bitget's official support domain. These records extend the read-only event model only; no EWY notice is published in the product UI and no settlement or contract-tier feed is connected.

- Bitget's [cash-dividend settlement announcement](https://www.bitget.com/centralasia/support/articles/12560603902997) reports publication metadata `2026-12-13T04:30:48+08:00` (20:30:48 UTC on 12 December). The article was retrieved at `2026-12-14T13:20:03Z`; a content digest was not captured. Its EWYUSDT row gives an underlying ex-date of 15 December 2026 ET (date only) and a venue settlement time of 09:00 UTC+8 on 15 December (`2026-12-15T01:00:00Z`). Bitget says queue time takes precedence. It describes a funding-fee adjustment, separate from periodic funding, and says an estimate may be used if the final issuer amount is unavailable before settlement. The article does not disclose an EWY amount or show that an estimate was used, that processing occurred, or that settlement completed. The underlying asset ID remains unknown.
- The supplied [EWYUSDT margin and leverage-tier notice](https://www.bitget.com/asia/support/articles/12560603903031) returned 404 on direct retrieval; the canonical root path also returned 404. Bitget's official search index exposed an excerpt for notice `12560603903031`, describing a leverage, position-tier, and maintenance-margin-rate adjustment for EWYUSDT perpetual futures effective `2026-12-14T12:00:00Z`. The full article, publication timestamp, tier values, complete contract identity, and actual application were not available. Its record is therefore marked `indexed_excerpt_only`; values and applied time remain null.
- The focused evidence tests use these sourced facts to preserve separate notice kinds and timing, exercise announced/estimated versus unobserved settlement, reject contradictory duplicates, and keep shareholder cash-dividend events separate. The verified-reconciliation path uses only synthetic test data to exercise the validator; its amount and settlement record are not EWY claims or production data.

The existing META contract card remains scoped to METAUSDT. The public historical ledger below provides a separate review surface; it does not expose the indexed-only margin-tier excerpt as a confirmed exchange adjustment.

## Public historical notice ledger

[Corporate actions](https://tidelight.app/markets/corporate-actions) presents an exact-contract archive for CYPHUSDT, METAUSDT and EWYUSDT based on the official Bitget articles checked December 17, 2026 UTC. The archive is linked from the Market Map and Stocks Perpetual Desk. It does not expand the desk’s contract eligibility, read an account, execute orders, poll a provider, or label a past scheduled time as an observed result.

- [CYPHUSDT reverse split](https://www.bitget.com/asia/support/articles/12560603902790): 1-for-10, scheduled halt starting at 01:00 UTC December 11, expected reopening at 01:30 UTC but possible delay until 14:40 UTC. Bitget said unfilled and protective orders would be canceled and protection would not be automatically restored. This archive does not verify actual reopening, individual orders or position reconciliation.
- [METAUSDT cash dividend](https://www.bitget.com/support/articles/12560603902650): USD 0.52/share was provisional and 01:00 UTC on December 12 was the scheduled processing start. The issuer's separate shareholder declaration is not used as proof of what the contract paid.
- [EWYUSDT cash dividend](https://www.bitget.com/support/articles/12560603903194): the later notice announced provisional USD 16.08/share, adding an amount to the [earlier schedule](https://www.bitget.com/support/articles/12560603902997), not proving payment. The [separate reduce-only announcement](https://www.bitget.com/support/articles/12560603903150) is not order-state or settlement evidence.

The public archive uses the time the official-source text was checked, not an inferred publication instant. It did not capture raw notice bytes or digests. Bitget’s [methodology](https://www.bitget.com/support/articles/12560603902980) distinguishes its paid-dividends list from upcoming events. The [cash-dividend API changelog](https://www.bitget.com/docs/uta/changelog/2026-06) names a market endpoint, but its response and qualifications were not verified for these events. No actual settlement or split result record is included. The engine accepts a recorded result only when the source and digest differ from the announcement, it identifies the exact notice and contract, the dates are observable by the check time, and its claims match the result. Result acceptance is exercised with synthetic fixtures, not asserted for an account or these published events.

## Offline review of a completed dividend record

[Bitget’s public corporate-action page](https://www.bitget.com/trade-info/corporate-action) separates **Distributed** from **Pending**. Its [methodology](https://www.bitget.com/support/articles/12560603902980) describes the paid list as completed venue settlements. On 18 December a signed-out browser showed those two tabs but did not expose matching rows for the archive; the [documented market route](https://www.bitget.com/docs/uta/changelog/2026-06) did not supply a usable result in the bounded public checks. That is not evidence that either payment did or did not occur.

The offline audit compares a **human-reviewed transcription of one public Distributed view** against the read-only Tidelight archive for the exact Bitget stock perpetual, USDT-FUTURES category and underlying ET ex-date. It never fetches Bitget, treats a schedule as a result, converts currencies, or verifies user account payments. It does not edit the archive or activate any position adjustment. Preserve the original public evidence separately for review; the local JSON SHA-256 binds the transcription, not the authenticity of the provider page or screenshot.

1. Only transcribe rows whose Distributed status, exact contract and category, ex-date, per-share amount/currency and actual settlement timestamp are explicit in first-party evidence. If an identity or timezone is unclear, leave the result unverified. Remove all account and unrelated information.
2. Create a UTF-8 JSON file with the following shape after reviewing it against that evidence. Include only one contract, use UTC for capture/review time, and use explicit UTC or UTC+08:00 for the venue result, never your browser’s default timezone. The row below is **synthetic**, not a payment claim:

    ```json
    {
      "schema": "tidelight.bitget-distributed-dividend-transcript/v1",
      "sourceUrl": "https://www.bitget.com/trade-info/corporate-action",
      "view": "distributed",
      "capturedAt": "2026-12-17T08:15:00Z",
      "reviewedAt": "2026-12-17T08:20:00Z",
      "rows": [
        {
          "venue": "Bitget",
          "category": "USDT-FUTURES",
          "productType": "stock_perpetual",
          "contractSymbol": "EWYUSDT",
          "underlyingExDateET": "2026-12-15",
          "status": "distributed",
          "settlementAt": "2026-12-15T09:03:00+08:00",
          "amountPerShare": "16.09",
          "currency": "USDT"
        }
      ]
    }
    ```

3. Record its SHA-256 at review and supply that saved digest, not an automatically regenerated one:

    ```sh
    node scripts/audit-bitget-distributed-dividend.mjs \
      --contract EWYUSDT --capture ./reviewed-dividends.json \
      --sha256 <recorded-sha256> --as-of 2026-12-17T08:20:00.000Z
    ```

A match retains both the announced and transcript amounts and times; amounts with different stated currency units stay separate. Missing or duplicated matches, records before the announced settlement schedule, and results not observable at the supplied cutoff are withheld. An earlier official rescheduling requires separate evidence, not an override to this audit. A result labeled `matched_reviewed_transcript` does not confirm an exchange or account outcome independently of the supplied evidence. Nothing is written by the audit.
