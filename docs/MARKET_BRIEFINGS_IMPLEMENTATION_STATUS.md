# Weekly market briefings: implementation and verification

Snapshot checked 17 December 2026 UTC. This follows both the 10 December (001) and 14 December (002) briefings. It distinguishes public behavior, code merged without activation, and work gated by missing evidence or permission. [Original engineering roadmap](MARKET_BRIEFING_ROADMAP_2026-12-10.md).

## Edition 001

| Priority | Workstream | Verified state and remaining gate |
| --- | --- | --- |
| P0 | Corporate actions | [#825](https://github.com/TidelightOrg/tidelight/pull/825) adds the live [Corporate actions ledger](https://tidelight.app/markets/corporate-actions), keeping announcements separate from verified settlement. In guest Chrome CYPH showed its 1-for-10 terms without assuming an adjustment, and EWY/META showed announced dividends without assuming payment. Verified venue settlement and adjustment basis are still required for automatic reconciliation. |
| P0 | Venue sessions | [#733](https://github.com/TidelightOrg/tidelight/pull/733), [#743](https://github.com/TidelightOrg/tidelight/pull/743), [#768](https://github.com/TidelightOrg/tidelight/pull/768) and [#788](https://github.com/TidelightOrg/tidelight/pull/788) implement source-linked regular/extended session and effective calendar rules. A published calendar or proposed overnight expansion is not a blanket 23/5 trading entitlement across venues. |
| P0 | Asset discovery | [#827](https://github.com/TidelightOrg/tidelight/pull/827) preserves exact instrument and source-clock identity. [#835](https://github.com/TidelightOrg/tidelight/pull/835) captures bounded first-party announcements internally. [#839](https://github.com/TidelightOrg/tidelight/pull/839) fixes oversized catalog fetches; checked live from the homepage to the exact Nvidia Reality spot card without granting execution eligibility. |
| P1 | DIA equity oracle | [#834](https://github.com/TidelightOrg/tidelight/pull/834) validates specific on-chain observations without publishing a quote. This is the DIA Data oracle network, not the Dow Jones ETF ticker DIA. Source identity, price terms and public redistribution entitlement must be confirmed before any activation. |
| P1 | Portfolio intelligence | [#736](https://github.com/TidelightOrg/tidelight/pull/736), [#738](https://github.com/TidelightOrg/tidelight/pull/738) and [#752](https://github.com/TidelightOrg/tidelight/pull/752) cover read-only paper-ledger attribution and evidence gaps; no live money access or order runner was added. |
| P1 | Options Desk | [#729](https://github.com/TidelightOrg/tidelight/pull/729) records the [official Stock+ API requirement](https://www.bitget.com/docs/catalog/stock-plus/options-quotes). The production desk stays unavailable until options data rights, permitted endpoints and the product relationship are verified. |
| P1/P2 | Multi-venue data and liquidity | The shared schema and quality/depth logic are merged. [#844](https://github.com/TidelightOrg/tidelight/pull/844) distinguishes comparable, permissioned displayed books from empty or unmatched sides, tested without enabling or claiming broader live order-book coverage. |
| P2/P3 | Ondo and custody | [#735](https://github.com/TidelightOrg/tidelight/pull/735) and [#846](https://github.com/TidelightOrg/tidelight/pull/846) distinguish announcements, Cboe exploration and actual ITN participant access. [#737](https://github.com/TidelightOrg/tidelight/pull/737) documents custody feasibility; no issuance, redemption, custody or asset transfer is active. |

## Edition 002

| Priority | Workstream | Verified state and remaining gate |
| --- | --- | --- |
| P0 | Reconciliation, registry and listing observations | [#769](https://github.com/TidelightOrg/tidelight/pull/769) provides typed registry transitions. [#825](https://github.com/TidelightOrg/tidelight/pull/825) and [#835](https://github.com/TidelightOrg/tidelight/pull/835) ship the public evidence ledger and bounded announcement tooling respectively. [#842](https://github.com/TidelightOrg/tidelight/pull/842) is the merged internal observation bridge; neither a first sighting, a missing symbol nor Bitget's ambiguous `offline` state confirms a delisting. A persisted/live watcher and separately verified outcomes are outstanding. |
| P1 | OKX and Kraken | [#772](https://github.com/TidelightOrg/tidelight/pull/772) and [#773](https://github.com/TidelightOrg/tidelight/pull/773) introduce read-only discovery. Provider-specific timing/identity and redistribution approval still gate external quote display; the Kraken ticker receipt time alone cannot establish quote freshness. |
| P1 | Cross-venue funding | [#785](https://github.com/TidelightOrg/tidelight/pull/785), [#833](https://github.com/TidelightOrg/tidelight/pull/833) and [#843](https://github.com/TidelightOrg/tidelight/pull/843) add comparison gates and normalize exact eligible observations without treating dividends as funding or inventing an interval. Verified authorized venue coverage is separate from fixture coverage. |
| P1 | Token premiums and discounts | [#830](https://github.com/TidelightOrg/tidelight/pull/830) adds the browser-verified manual [comparison view](https://tidelight.app/markets/compare), which takes user-entered prices and ratios. The separate engine checks exact identity and issuer share calculations for authorized observations. [#841](https://github.com/TidelightOrg/tidelight/pull/841) adds an internal threshold-crossing evaluator. No persistent watcher or alert is active. |
| P2 | Hyperliquid HIP-3 | [#828](https://github.com/TidelightOrg/tidelight/pull/828) validates scoped builder/native-name metadata. It does not imply a market is licensed, reachable, comparable or eligible for execution. |
| P2 | SDK/MCP multi-venue interfaces | The market schema and safety gates exist; no wider distribution of provider data is activated by these merges. The separate authenticated Answer API and client source work do not make a multi-venue feed public. Check the registries before claiming any package version was published. |

## Keep separate when verifying releases

- **Deployed** means the exact build reached production. **Browser checked** means an actual user-facing path was opened and exercised. A green CI run alone establishes neither.
- **Provider observed** means a bounded read of a named first-party source. **Fixture checked** proves software behavior, not market coverage or access rights.
- Keep an initial sighting, an announced change, a scheduled effective instant and verified settlement as separate facts. Missing, delayed, stale and rate-limited data are not proof of an event.
- Do not use test/preview placeholders or public web responses as trading, disclosure, redistribution or rights authorization.
