# Market briefing roadmap · 10 December 2026

**Initial assessment: 11 December 2026. Issuance sources rechecked: 17 December 2026.** This is a source-led research workstream that runs in parallel with Tidelight's status, mobile, and other product work.

## Source and scope

The 10 and 14 December editions of the weekly market briefing set the research priorities. Provider notices and technical specifications, not a chat link, are the evidence for market claims. See [issuance and settlement evidence](ondo-issuance-redemption-readiness.md) for the distinction between Cboe's exploratory agreement and Wintermute's role on Alpaca's network.

Each briefing item is a hypothesis until its primary source, product identity, effective time, and read-only data are checked. Record source URL and publication time, provider observation time, venue-effective time (or explicitly unknown), instrument/underlying identity, licensing/authentication scope, and any conflicting evidence. Dates, listings, product equivalences, caps, and eligibility must not become code defaults or user-facing facts on the strength of the briefing alone.

## Workstreams

### P0 · Corporate actions

Build a provenance-bearing event model for splits, reverse splits, and cash dividends, with venue-effective times where a primary source supplies them. Keep dividends distinct from ordinary perpetual funding. Apply verified split ratios to research history (price divided by the ratio, volume multiplied by it, turnover preserved), and retain an auditable, read-only protective-order reconciliation plan. No order may be changed, placed, or cancelled by this workstream.

Current gaps: Bitget candle responses inspected so far do not declare their corporate-action adjustment basis; [SEC Company Facts](https://www.sec.gov/edgar/sec-api-documentation) does not provide the venue-effective instant needed for session-level reconciliation; the Tidelight read-only equity route returned `provider_terms_unconfirmed`. Until an authorized, effective-dated source and candle basis are verified, live ingestion and automatic history adjustment stay off. Fixture-based normalization and plans are not live reconciliation.

### P0 · Venue-specific sessions

Model regular, pre-market, after-hours, overnight, maintenance, weekends, holidays, daylight-saving changes, and effective-dated transitions per actual venue. Do not infer a venue calendar from a provider's generic US-market template or roll out blanket 23/5 hours.

The observed Bitget Reality [`/api/v3/reality/market/states`](https://www.bitget.com/docs/catalog/reality/market-data) response returned a US template with pre-market 04:00–09:30, regular 09:30–16:00, after-hours 16:00–20:00, and overnight 20:00–04:00 in Eastern time. It did not include weekday, weekend, holiday, maintenance, or effective-date semantics. Bitget stock-info's `weekendTradable` and `tradingPeriod` fields describe that Bitget product, not its underlying listing venue. The session engine therefore needs official [NYSE hours and calendars](https://www.nyse.com/markets/hours-calendars), [Nasdaq holiday information](https://www.nasdaq.com/market-activity/stock-market-holiday-schedule), and venue-specific overnight rules as separate evidence.

### P0 · Bitget catalog and Market Map identity

Discover instruments through Bitget's documented [market-instruments API](https://www.bitget.com/docs/catalog/market-market-data/market-instruments), cross-check source listing batches, and preserve provider product types and native IDs. Map an underlying only from a venue-supplied identifier or documented mapping. Keep verified sector taxonomy and leveraged/inverse risks source-bound. Stale, empty, rate-limited, and partial responses must remain visible and fail closed.

The public read-only NVDA records checked on 11 December were distinct. `GET https://api.bitget.com/api/v3/market/instruments?category=USDT-FUTURES&symbol=NVDAUSDT` returned `instrumentType=stock`, `symbolType=stock`, `baseCoin=NVDA`, ISIN `US67066G1040`, `isRwa=YES`, `type=perpetual`, and `maxLeverage=100`; `GET https://api.bitget.com/api/v3/market/instruments?category=SPOT&symbol=RNVDAUSDT` returned `isReality=yes`, `baseCoin=rNVDA`, and the same ISIN; `GET https://api.bitget.com/api/v3/reality/market/stock-info?symbol=RNVDAUSDT` explicitly returned `code=NVDA`. These are individual observed records, not evidence of a complete catalog or listing count. The bulk feed exceeded the research tool's response limit, so no count is inferred. Preserve the observed leverage field as source metadata; it is not a user limit or eligibility rule.

### P1 · Reference and multi-venue data

Keep the [DIA equity oracle](dia-equity-oracle.md) separate from the ETF with ticker DIA. Verify reference routes, tokenized-asset pairs, timestamps, and data rights before joining quotes. Label observation time separately from provider time, show stale/off-hours states, and compare venues only when the instruments and quote currencies match. Flag discrepancies with their source and age; do not imply fungibility or issuer backing from a matching ticker.

Kraken's [xStocks overview](https://www.kraken.com/xstocks) and [public REST market-data documentation](https://docs.kraken.com/api/docs/rest-api/get-ticker-information) describe a separate tokenized product. An actual public `AssetPairs` read returned `AAPLx/USD` as `tokenized_asset`, online; a `Ticker` read returned bid/ask/last but no provider timestamp. Local receipt time cannot establish quote age. Kraken's [Global Terms](https://www.kraken.com/legal/global-terms) limit Our Content to the user's own benefit and require prior permission for other uses through `marketdata@kraken.com`; no Tidelight display route is enabled until the permitted scope is confirmed. xStocks session descriptions also differ across official pages; do not apply an unverified 24/5 or 24/7 schedule.

### P1 · Portfolio Intelligence

Attribute paper-ledger exposure and P&L to the position, opening fill, saved AI decision, and market snapshot that produced it. Show mark age and explicit attribution gaps; separate derived P&L from fees and funding where those are not present. This remains read-only and uses the existing paper ledger. It does not connect live money or create orders.

### P1 · Stock Options Desk

Keep a read-only desk off until authorized chain, expiry, quote, and volume responses, their venue/session semantics, and data rights are verified. Bitget's [Stock+ options API docs](https://www.bitget.com/docs/catalog/stock-plus/options-quotes) describe expiry, chain, quote, and volume endpoints and require the OPRA API market-data card/whitelist for quote access. The documented quote fields include IV and volume; the reviewed docs do not document Greeks. The actual read-only requests returned `40006 Invalid ACCESS_KEY`. Bitget's [Stock Options FAQ](https://www.bitget.com/support/articles/12560603902020) describes an rToken conversion after physical exercise, but the Stock+ API docs do not establish that those endpoints serve that product. Do not equate Stock+ with the rToken-settled contracts until an official source makes that mapping.

### P2/P3 · Liquidity, issuance, and custody research

- Cross-venue liquidity: calculate spread, depth, and slippage only from comparable, sufficiently fresh books with verified product identity and display rights. Do not place trades.
- Ondo issuance/redemption: [separate product discovery, current status, capacity and settlement](ondo-issuance-redemption-readiness.md#what-a-read-only-integration-would-need). No partnership announcement activates these capabilities for Tidelight.
- Custody: document provider and operational feasibility only. Do not connect accounts, move assets, or change custody.

### Provider access and no-spend acceptance gates · 18 December 2026

| Lane | What still qualifies as done |
| --- | --- |
| Stock Options Desk | The desk remains off. A successful Bitget quote or a market-data card is not evidence that Tidelight may redistribute quotes. [OPRA's vendor overview](https://www.opraplan.com/) says its external vendor agreement and Exhibit A apply to delayed as well as current data, even though delayed data does not incur usage-based or device-based fees. Do not enable delayed quotes as an assumed free fallback. Verify the written rights for each intended display or API surface, obtain the authoritative contract-product mapping, and record authorized read-only chain, expiry, quote and volume samples with source clocks. |
| Ondo issuance/redemption | The research deliverable is [documented](ondo-issuance-redemption-readiness.md); integration remains gated. [Ondo's ITN environment guide](https://docs.ondo.finance/api-reference/itn-integration#choose-an-environment) says staging pairs Ondo staging with Alpaca sandbox but deploys contracts on Ethereum and BSC mainnets. Test tokens have no monetary value, but on-chain staging transactions still consume real ETH or BNB gas. Keep no-spend validation to offline fixtures and, only when entitled, authorized read-only observations with environment and asset identity. Do not sign, grant allowances, mint, redeem, or test settlement on-chain. |
| Institutional custody | The roadmap asks for [feasibility research](research/custody-feasibility-2026-12-11.md), not provider selection or live custody. That research is documented. Any future integration needs its own approved scope, provider-confirmed exact asset and read permissions, documented data rights, and legal/security review; no account linking or asset movement is required for this roadmap. |

## Release and production gates

1. Read current main, active PRs, and the relevant provider documentation before implementing each claim. Capture the actual read-only response, request/observation time, and provider error where available.
2. Keep unverified instruments, sectors, sessions, prices, actions, Greeks, product equivalences, caps, and eligibility unavailable. A synthetic fixture proves the parser's behavior, not market support.
3. Keep all order and custody actions out of scope. Do not broaden API/MCP exposure until provider authorization and data rights for that surface are confirmed.
4. Keep PRs scoped. Merge only after full review of the latest commit finds no unresolved findings and required checks pass; fix and re-review every flagged revision.
5. After deployment, verify the exact production build head in a computer browser at desktop and mobile sizes, interacting with the relevant screens and loading, empty, stale, error, and dark-mode states. Record exact URL, commit, steps, and observed outcomes. HTTP 200, fetched CSS/HTML, or Vercel READY alone is not browser acceptance.
6. Continue status, mobile, and unrelated active PRs independently; this roadmap does not gate them.

## Historical repository and PR snapshot · 11 December 2026

The work began from `main` commit `90014e4` (PR #728, status-history pagination and mobile menu, already merged). On refresh, current `main` had advanced to `11c0092`, which includes PR #729 (Stock+ API readiness audit; options capability remains disabled), PR #730 (source-provenanced corporate-action research; no live order changes), and PR #735 (Ondo issuance readiness research; no issuance/redemption integration). Open workstream PRs at that refresh were [#731, this roadmap](https://github.com/TidelightOrg/tidelight/pull/731), [#732, shared instrument schema](https://github.com/TidelightOrg/tidelight/pull/732), [#733, venue sessions](https://github.com/TidelightOrg/tidelight/pull/733), [#734, market quote quality](https://github.com/TidelightOrg/tidelight/pull/734), and [#736, portfolio attribution](https://github.com/TidelightOrg/tidelight/pull/736). The Bitget catalog work was still in progress without an open PR at that check. Recheck PRs and deployment state before using this snapshot for a later briefing.
