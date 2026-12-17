# Ondo issuance and redemption research readiness

**Status:** research only. Tidelight has no Ondo integration in the current main checkout. No product, asset, or user eligibility is inferred; no live issuance, redemption, account access, signed attestation, or on-chain transaction was attempted.

## What changed in December

Checked 17 December 2026. The dates below are publication dates, not settlement times.

- **9 December · Cboe and Ondo.** [Cboe](https://ir.cboe.com/news/news-details/2026/Cboe-and-Ondo-Finance-to-Explore-Expanding-Global-Access-to-Tokenized-Securities/default.aspx) and [Ondo](https://ondo.finance/blog/ondo-finance-and-cboe-global-markets-collaborate) announced an exploratory agreement. The initial focus is Cboe-listed ETFs for eligible investors outside the US. Other possibilities include a US venue and derivatives. Cboe says any resulting products still need agreements, applicable approvals and admission checks. Its market data and indexes require separate licensing. The announcement does not identify a live Tidelight product, feed, token contract or launch time.
- **3 December · Wintermute and Alpaca.** [Alpaca](https://alpaca.markets/blog/wintermute-joins-alpacas-instant-tokenization-network-to-expand-liquidity-for-tokenized-us-equities/) says Wintermute joined its Instant Tokenization Network (ITN) as an authorized participant. This is an operational relationship for Wintermute, not an entitlement for Tidelight. Alpaca holds the underlying shares, not the tokens. Around-the-clock requests on supported assets do not establish uninterrupted settlement, deeper order books or tighter spreads on any particular venue.
- **29 September · Separate Korean initiative.** The [Kakaopay Securities agreement](https://ondo.finance/blog/ondo-and-kakaopay-securities-partner) concerns Korean-listed equities. It is not evidence of Cboe listings, US product mappings or eligibility.

## What a read-only integration would need

Ondo's [ITN onboarding guide](https://docs.ondo.finance/api-reference/itn-integration) requires a linked Alpaca BrokerAPI account, Ondo onboarding and an enabled wallet. A TradingAPI account alone does not qualify. Public documentation does not establish access to account data or permission to redistribute it.

| Question | Evidence required | What cannot be inferred |
|---|---|---|
| Which token is this? | [ITN asset catalog](https://docs.ondo.finance/api-reference/itn/list-itn-assets): exact network, contract and decimals. | A matching ticker does not establish the same token or an open mint window. |
| Is the operation open? | [ITN status](https://docs.ondo.finance/api-reference/itn/get-itn-status): global, asset and network state for mint and redemption separately. | Remaining capacity does not rule out a pause. |
| How much capacity remains? | [ITN limits](https://docs.ondo.finance/api-reference/itn/get-itn-limits-for-an-asset): account, network, direction and current session. | A positive limit is neither eligibility nor a settlement receipt. |
| Did it settle? | [ITN request status](https://docs.ondo.finance/api-reference/itn-integration#check-request-status): the provider's completed state for that request. | A confirmed token burn alone does not prove the linked account received shares. Pending is not complete. |

Missing, out-of-date or conflicting evidence means **unknown**, not zero capacity or a successful transfer. These are checks for evaluating an authorized data source, not an instruction to initiate a transaction.

## Other Ondo API boundaries

- Ondo's [API overview](https://docs.ondo.finance/api-reference/overview) separates read-only product data from mint/redemption attestations and the smart-contract layer. The documented flow requests an expiring signed attestation and then separately submits an on-chain transaction. The attestation request is not an issuance or redemption by itself.
- `GET /v1/assets/{symbol}/market` is documented as an `x-api-key`-authenticated market-data route. The returned prices are for display; Ondo directs trading use to its quote/attestation flow and says not to treat the market feed as an oracle: [market-data route](https://docs.ondo.finance/api-reference/assets/get-market-data-for-an-asset).
- `GET /v1/status/market` and `GET /v1/status/assets` expose market-wide and asset-specific status; the asset-status route documents dividend, split, earnings, maintenance, and redeem-only states: [asset-status route](https://docs.ondo.finance/api-reference/status/get-asset-statuses).
- [Trading limits](https://docs.ondo.finance/api-reference/limits/get-trading-limits) vary with the user, asset, session and market and do not replace ITN-specific limits or status.
- Ondo's [onboarding and KYC](https://docs.ondo.finance/ondo-stocks/onboarding-and-kyc) and [eligibility](https://docs.ondo.finance/ondo-stocks/eligibility) pages require account-level checks and apply jurisdictional and other restrictions. Eligibility needs the current provider decision for the specific person or entity; no eligibility result is encoded here.
- Ondo Stocks, OUSG, and USDY are distinct products with different issuers, access rules, and settlement processes. OUSG documentation or a tokenized-stock API route cannot be substituted as evidence of another product's issuance/redemption support.

No current caps, minimums, availability dates, asset list, eligibility, or product equivalence are copied into Tidelight. Those values can vary by product, user, asset, network, session, provider pause, and current account exposure; where documented, they belong to the authorized live response.

## Read-only route attempt and blockers · 11 December 2026

Two documented GET routes were attempted without credentials: `/v1/assets/AAPLon/market` and `/v1/status/market`. Context.dev returned `WEBSITE_BLOCKED` for both because the API host presented an anti-bot challenge/access wall. This is not an Ondo API response and does not establish an HTTP status or response schema. The published examples require an `x-api-key`; no Ondo API key or linked Ondo/Alpaca account is available in this environment. No POST route was called.

The current Tidelight repository contains no Ondo API client, connector, account-link flow, API-key configuration, product contract, or issuance/redemption route. The available MoU evidence does not grant Tidelight API access, eligibility, custody capability, a commercial partnership, or permission to redistribute provider data. Current Ondo data-use/redistribution terms for a Tidelight integration were not verified.

The next integration step requires an owner-provided Ondo API entitlement and current written data-use terms. ITN research additionally requires an Ondo account linked to Alpaca and provider-confirmed product support. Until those blockers are cleared, keep live catalog/limits/status disabled and use only source-linked research notes or synthetic test data. Do not request attestations, connect an account, sign, submit, issue, redeem, or move money.
