# Cross-venue instrument registry

The registry uses `MarketInstrumentDescriptorV1` as its instrument record. It does not create a second instrument identity. The canonical key is the descriptor ID built from provider, venue, product, and the exact native instrument symbol. Venue and provider names are normalized by the existing ID builder; product and native symbol remain case-sensitive. A stock symbol in a different venue product is a different instrument.

Each snapshot must name its source, source URL, snapshot ID, observation time, optional provider timestamp, response outcome, and freshness window. Provider timestamps remain null when the provider supplies none. Descriptor currency and unit fields are preserved as supplied; unknown currency, unit, sector, underlying, or contract values remain null.

## Listing lifecycle

- A provider status becomes `active` or `inactive` only when that provider adapter supplies explicit, documented status mappings.
- A fresh complete, non-empty snapshot that omits a previously known identity records `missing` and retains the last verified active or inactive state. An empty response is inconclusive. Omission is not a delisting claim by default.
- An adapter may opt into absence-as-inactive only after official provider documentation establishes that a complete snapshot omitting a symbol proves it is inactive.
- A fresh partial response can verify explicit statuses on rows it returned. Omitted identities become `unknown` with `partial_response`; no absence-based delisting is emitted.
- Stale, rate-limited, unavailable, invalid, empty, or future-dated snapshots do not verify returned rows or infer absence. Existing last verified status is retained separately from the current unknown verification.
- An explicit provider inactive status creates an auditable delisting transition. A later explicit active row creates a reappearance transition.

Duplicate rows with one exact identity are merged only when their product facts agree; distinct source evidence is retained. Conflicting currency, units, underlying identity, contract facts, or simultaneous venue statuses fail closed for that identity and produce an audit change. Different products with the same native symbol remain separate records.

The registry does not authorize quotes, public price display, redistribution, trading, or account actions. Provider licensing and quote-comparison gates remain separate. Corporate-action announcements are not reconciliation evidence and account-level actions are out of scope.

Fixtures and focused tests live in `tests/fixtures/market-instrument-registry.mjs` and `tests/market-instrument-registry.test.mjs`. The existing Bitget catalog keeps its cache, stale-feed, empty-feed, rate-limit, and unavailable behavior; its normal records now carry explicit base and price units, and duplicate identities are audited and omitted or merged safely.
