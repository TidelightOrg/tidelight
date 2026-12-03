# Alpha Factory experiment manifest

Every new Strategy Lab backtest stores an optional, versioned `experimentManifest` with the saved run and includes it in a public replay export. Existing runs remain readable and publishable; they retain their historical fields and are marked as predating manifests in the replay UI.

The manifest records the engine version and deployment revision when available, strategy key/version, exact market category and instrument, Bitget capture time, completed-candle window, train/holdout boundary, fees, slippage, leverage and funding treatment. Legacy v1 US-stock-perpetual runs remain unlevered price replays with funding excluded; v2–v4 apply progressively richer captured funding/contract evidence. Reality spot runs are labeled separately.

The private saved run stores an adjacent, digest-checked market observation with provider quote time, local receipt time, quote currency, contract status, session metadata, UTC candle timestamp convention, and the capture-clock method used to exclude unfinished intervals. Unknown provider values stay null or unavailable. `closed_by_interval_at_capture` does not claim that Bitget separately certified each candle's finality. This private observation is omitted from public replay exports; the public manifest contract remains unchanged.

`dataset.fingerprint` uses SHA-256 over the ordered `ohlcv-v1` rows:

```text
[timestamp, open, high, low, close, volume-or-null, turnover-or-null]
```

`integrity.manifestDigest` is SHA-256 over the manifest fields excluding `integrity`, with object keys sorted recursively. Before publishing a newly manifested run, the server recomputes the dataset fingerprint and manifest digest and rejects altered or malformed archives. These digests detect mismatches; they are not a digital signature and do not prove that the original data provider or strategy result was truthful. An absent source revision is shown as “Not captured,” not inferred later.

Private saved replays and public replay pages recheck the archived candle fingerprint and run identity. When the manifest names an engine version and strategy that the current app supports, each view reruns the training and holdout calculations from the archived candles and compares the saved metric rows. A mismatch stays visible; an unsupported engine version is reported as unmeasured rather than passed. This verifies internal reproducibility, not provider authenticity or strategy quality.

Engine/schema versions preserve the meaning of prior calculations: v1 is price-only, v2 adds settlement funding with a 4-hour close proxy, v3 adds funding-aligned mark closes and contract specification evidence, and v4 adds mark OHLC, maintenance tiers, exchange sizing/ticks, a public taker-fee reference, 1× isolated collateral, and a mark-low liquidation approximation. The v4 current fee/tier snapshot is applied across the historical window; it is not a historical schedule or an account-specific fee tier. A 4-hour low cannot reproduce exact intrabar execution, partial liquidation, order-book impact, gap fills, insurance/ADL, historical terms, issuer actions, or actual exchange P&L. Increment the engine version when signal calculation, split policy, or execution assumptions change in a way that can affect results. Strategy keys remain individually versioned.
