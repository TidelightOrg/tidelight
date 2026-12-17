# Read-only HIP-3 market discovery

`getHip3InstrumentSnapshot({ dex, annotationCoin? })` in [the adapter](../lib/hip3-instrument-catalog.ts) checks one named builder DEX at a time. It makes two public requests to [Hyperliquid's info endpoint](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals) (`perpDexs`, then `meta` scoped to the DEX). An optional third request reads `perpAnnotation` for **one exact market returned by that catalog**. There are no keys, cookies, redirect follows, orders, scheduled ingestion, public API routes or account actions. Use is internal; commercial display and redistribution remain unreviewed.

## Identity and evidence

- HIP-3 [builders define their markets and oracles](https://hyperliquid.gitbook.io/hyperliquid-docs/hyperliquid-improvement-proposals-hips/hip-3-builder-deployed-perpetuals). [Native names](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/asset-ids) include the DEX. The shared descriptor uses provider `hyperliquid`, venue = observed deployer address, product = `hip3:<dex>`, and the exact native name. Never join by suffix, display name, array position or quote amount. A changed deployer means a new identity. The snapshot covers that DEX, not its neighbours.
- The source record preserves size precision, maximum leverage, margin table ID, isolation mode, delisting flag and the collateral **token index**, not a currency guess. The builder's oracle updater address is not an oracle source. Leverage is not a user's limit. Field absence is not proof of active trading.
- Pass `{ ...HIP3_CATALOG_POLICY, nowMs }` to the [registry](market-instrument-registry.md). Only an explicit `isDelisted: true` in fresh usable metadata verifies inactivity. An omitted row never proves delisting. Duplicate names are quarantined together; invalid rows make the snapshot partial. Empty, invalid, timed-out and rate-limited responses do not verify omissions.
- Directory, catalog and optional annotation have separate local receipt clocks. The endpoints supply no snapshot or listing-effective time. The one-hour local catalog window cannot establish quote freshness. The snapshot hash covers normalized builder and contract fields, not observation time, row order or the optional annotation.
- Treat an annotation as **untrusted provider prose**, not verified security identity, code, instructions or markup. Retain it separately with the full instrument ID. A missing or failed annotation never borrows another builder's answer. Do not populate a canonical stock, eligibility, session, currency, funding interval or comparable quote without independently matched evidence.
- The request budget is shared: 30 seconds by default, at most 60. Directory and metadata responses are bounded at 4 MiB each (1,024 directory slots, 10,000 market rows), annotations at 16 KiB. No automatic retries or fan-out.

## Evidence check · 17 December 2026 (UTC)

Public mainnet observations through this adapter, not historical listing claims or live configuration defaults:

| Market | Directory / metadata observed | Distinct evidence |
| --- | --- | --- |
| `xyz:AMD` | 00:35:43 / 00:35:56 | Observed deployer matches the [XYZ architecture](https://docs.trade.xyz/architecture/) address. Its [specification index](https://docs.trade.xyz/perpetuals/specifications-and-schedules/specification-index/) and the 00:35:58 annotation identify AMD common stock as the reference. The directory did not supply the updater address shown in XYZ's docs. |
| `io:AMD` | 00:36:07 / 00:36:09 | The exact annotation was null. The directory's deployer (`0x320c…cac6`) differed from the [Entropy architecture](https://docs.entropy.io/about-entropy/readme.md) address (`0xd5d1…52ea`); the [equities directory](https://docs.entropy.io/asset-directory/equity-assets.md) did not establish an AMD mapping. Leave the underlying unresolved. |

Both requests returned metadata, with different leverage settings. Neither response establishes which market the earlier briefing meant or when it launched. The two reads are not atomic and cannot establish uninterrupted availability. No ticker or deployer is hardcoded. Public comparison and trading remain off.

Run without network access: `node --test tests/hip3-instrument-catalog.test.mjs tests/market-instrument-registry.test.mjs`.
