# Ondo issuance and redemption research readiness

**Status:** research only. Tidelight has no Ondo integration in the current main checkout. No product, asset, or user eligibility is inferred; no live issuance, redemption, account access, signed attestation, or on-chain transaction was attempted.

## What the primary sources establish

Checked 11 December 2026 against Ondo's official pages and API documentation:

- The Ondo announcement about its MOU with Kakaopay Securities describes plans for international distribution of Korean-listed equities, joint research on tokenization, and future work on sourcing, custody, issuance, redemption, and reconciliation. It describes research and operational planning, not a shipped Tidelight integration, and it does not name Tidelight as a party: [Ondo–Kakaopay announcement](https://ondo.finance/blog/ondo-and-kakaopay-securities-partner).
- Ondo's [API overview](https://docs.ondo.finance/api-reference/overview) separates read-only product data from mint/redemption attestations and the smart-contract layer. The documented flow requests an expiring signed attestation and then separately submits an on-chain transaction. The attestation request is not an issuance or redemption by itself.
- `GET /v1/assets/{symbol}/market` is documented as an `x-api-key`-authenticated market-data route. The returned prices are for display; Ondo directs trading use to its quote/attestation flow and says not to treat the market feed as an oracle: [market-data route](https://docs.ondo.finance/api-reference/assets/get-market-data-for-an-asset).
- `GET /v1/status/market` and `GET /v1/status/assets` expose market-wide and asset-specific status; the asset-status route documents dividend, split, earnings, maintenance, and redeem-only states: [asset-status route](https://docs.ondo.finance/api-reference/status/get-asset-statuses).
- `GET /v1/limits/trading` returns user-, asset-, session-, and market-dependent trading limits and status reasons. `GET /v1/itn/assets/{symbol}/limits` reports current Instant Tokenization Network mint/redeem limits and remaining session amounts; Ondo's docs require an Ondo account linked to an Alpaca account for ITN: [trading limits](https://docs.ondo.finance/api-reference/limits/get-trading-limits), [ITN limits](https://docs.ondo.finance/api-reference/itn/get-itn-limits-for-an-asset).
- Ondo's [onboarding and KYC](https://docs.ondo.finance/ondo-stocks/onboarding-and-kyc) and [eligibility](https://docs.ondo.finance/ondo-stocks/eligibility) pages require account-level checks and apply jurisdictional and other restrictions. Eligibility needs the current provider decision for the specific person or entity; no eligibility result is encoded here.
- Ondo Stocks, OUSG, and USDY are distinct products with different issuers, access rules, and settlement processes. OUSG documentation or a tokenized-stock API route cannot be substituted as evidence of another product's issuance/redemption support.

No current caps, minimums, availability dates, asset list, eligibility, or product equivalence are copied into Tidelight. Those values can vary by product, user, asset, network, session, provider pause, and current account exposure; where documented, they belong to the authorized live response.

## Read-only route attempt and blockers

Two documented GET routes were attempted without credentials: `/v1/assets/AAPLon/market` and `/v1/status/market`. Context.dev returned `WEBSITE_BLOCKED` for both because the API host presented an anti-bot challenge/access wall. This is not an Ondo API response and does not establish an HTTP status or response schema. The published examples require an `x-api-key`; no Ondo API key or linked Ondo/Alpaca account is available in this environment. No POST route was called.

The current Tidelight repository contains no Ondo API client, connector, account-link flow, API-key configuration, product contract, or issuance/redemption route. The available MoU evidence does not grant Tidelight API access, eligibility, custody capability, a commercial partnership, or permission to redistribute provider data. Current Ondo data-use/redistribution terms for a Tidelight integration were not verified.

The next integration step requires an owner-provided Ondo API entitlement and current written data-use terms. ITN research additionally requires an Ondo account linked to Alpaca and provider-confirmed product support. Until those blockers are cleared, keep live catalog/limits/status disabled and use only source-linked research notes or synthetic test data. Do not request attestations, connect an account, sign, submit, issue, redeem, or move money.
