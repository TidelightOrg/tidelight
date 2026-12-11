# Custody integration feasibility · 11 December 2026

## Decision

Custody integration remains a research-only option and is not ready to build. This pass did not connect a wallet or provider account, request credentials, or access assets or funds. It adds no wallet link, account connection, signer, or transaction flow.

The current product boundary is research, analysis, and paper simulation. Tidelight’s [Terms](../../app/terms/page.tsx#L14-L16) state that it is not a custodian and does not hold customer funds or assets. The [product roadmap](../PRODUCT_EVOLUTION_ROADMAP.md#L468) defers any real order capability to a separate business case with legal, data-rights, operations, and permission reviews. A custody integration would need its own approved scope and review.

No provider is selected. Official vendor documentation shows that read-only API patterns exist, but does not establish that Tidelight is eligible, that needed assets are supported, or that use is commercially and legally permitted.

## Official product documentation reviewed

| Provider | What the public documentation establishes | What it does not establish for Tidelight |
|---|---|---|
| [Fireblocks API access](https://developers.fireblocks.com/docs/manage-api-keys) | Fireblocks recommends role-based least privilege and separate API users. Its example distinguishes a Viewer role for read-only operations from a Signer role with transaction-signing capabilities. | Tidelight workspace eligibility, account ownership and delegation, supported token contracts, geographic availability, commercial terms, data-use rights, and support commitments. |
| [BitGo access tokens](https://developers.bitgo.com/docs/get-started-access-tokens) | Access tokens can be scope-limited. Production long-lived tokens normally require IP/CIDR restrictions; BitGo says read-only-scope exceptions can be requested from support. The guide gives accounting, auditing, and reporting as examples for read-only scopes. | Whether a customer can safely delegate only required reads to Tidelight, whether an exception would be approved, exact account/asset coverage, provider pricing, and permissions for portfolio display or retention. |
| [Anchorage Porto permission groups](https://docs.anchorage.com/knowledge-base/porto/developers/permission-groups) | The Porto docs describe a default read-only permission group and per-key permission groups. They also explicitly identify Porto as a product distinct from Anchorage Digital’s core custody platform; vault API access is disabled by default. | Whether Porto is the intended Tidelight product, whether any specific customer account can expose the required reads, eligible assets, customer geography, commercial terms, and service commitments. |
| [Anchorage Digital v4 API](https://docs.anchorage.com/knowledge-base/api-reference/v4/introduction) | The v4 Crypto as a Service reference includes account, balance, and transaction reads. Anchorage says the API is iterative, the sandbox is the only v4 environment available today, and production access comes with general availability. Some documented areas are under construction and return mocked data. | Production access and GA timing, final endpoint contract, supported assets, production support/SLA, commercial terms, and whether the product fits a read-only customer-portfolio use case. |

These documents describe different products and access models. They are feasibility references, not evidence that any provider has accepted Tidelight, that a provider supports any particular rToken or tokenized equity, or that custody rights match the rights of an underlying share.

## Minimum requirements before implementation

1. **Choose the product model.** Decide whether Tidelight would display customer-held positions from a provider account, or hold/control assets itself. The latter is outside the present product and would require a new business, legal, operational, and security decision.
2. **Confirm provider support in writing.** Select a provider only after confirming organization and customer eligibility, jurisdiction, production API entitlement, account delegation model, supported chains and exact token contracts, data rights, retention/display rights, pricing, rate limits, and support/incident coverage.
3. **Keep access read-only by construction.** Use a provider-issued account with only needed read scopes, server-side secret storage, IP restrictions where offered, explicit per-customer authorization, revocation, rotation, and an audit trail. No signing, transfer, deposit, withdrawal, order, or policy-edit permission should be present in the integration.
4. **Preserve evidence and identity.** Every imported balance or transaction must retain provider/account source IDs, native asset identity (chain and contract/address where applicable), provider and observation timestamps, and retrieval status. Do not identify assets by ticker alone or infer that a token is equivalent to its underlying share. Reuse the common instrument contract when that integration is approved; do not create a competing instrument schema.
5. **Show uncertainty clearly.** Display the provider, as-of time, source account, stale or unavailable state, and any missing asset mapping. Do not imply that an imported balance is complete, that a price is current, or that a token grants underlying-share rights. Portfolio valuation also requires separately confirmed price data rights and consistent currency/units.
6. **Complete privacy, security, and support review.** Define data minimization, tenant isolation, encryption, deletion, incident response, export, support ownership, provider outage handling, and user credential revocation before any customer data is accepted. Obtain legal review of custody, advisory, privacy, and jurisdictional implications; public API docs do not answer these questions.

## Open blockers and owner action

- **Use case and responsibility:** No custody or external-account display model has been approved. The owner must choose the intended model before provider selection.
- **Asset and account coverage:** No official evidence was found in the consulted documents that a named provider supports the exact Tidelight instruments, including any rToken or stock-token contract. Provider support must confirm the exact network and contract identifiers; do not infer support from a ticker, product name, or generic token coverage.
- **Commercial, licensing, and eligibility:** No Tidelight agreement, customer eligibility, data display/retention permission, price, or service level is documented here. Obtain provider confirmation and legal review before storing or displaying account data.
- **Production integration readiness:** Anchorage v4 is documented as sandbox-only until GA. BitGo’s production IP restriction and read-only exception process would need to be satisfied if BitGo were selected. Fireblocks’ Viewer role does not itself establish a customer delegation flow.
- **Security and support operations:** The repository has no custody provider client, read-only credential lifecycle, custody-specific audit trail, or custody incident/support runbook. Those controls and an accountable operator would be prerequisites, not follow-up polish.

**Next step if the owner elects to continue:** select one customer-held-account use case and one provider, then request written confirmation of production access, account-scoped read-only permissions, exact asset/network coverage, licensing, pricing, eligibility, and support terms. Keep all account linking and custody capabilities disabled until those answers and the required legal/security review are recorded.

## Source notes

Vendor claims above were checked against the linked official developer/product documentation on 11 December 2026. No vendor sign-up, customer account, credential, wallet address, or authenticated API request was used. Repository baseline was checked at `origin/main` commit `97b84d1650f121245be3c558ebe17bba4311d05a`.
