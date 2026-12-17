# Bitget listing observations

The shared registry already tracks evidence and separates market identities by venue, product and symbol. This adapter passes Bitget's actual scoped catalog observations into it without turning availability into a trading recommendation, a listing date or a confirmed delisting. It works separately from [the venue announcement intake](bitget-market-notices.md).

A fresh status carries its exact market-instrument URL and the two timestamps from that individual product feed, not the aggregate catalog or a Reality-reference clock. An observation from one feed cannot advance another. Duplicate snapshots, contradictory product identities and mixed-category payloads do not advance the affected feed. A reference warning does not block a different, valid product feed. Missing rows and outages are not new evidence; the result retains the previous backed observations in `lastGoodEntries`. Read the timestamps and `sources` state alongside that history.

The [provider status documentation](https://www.bitget.com/docs/catalog/market/market-data) calls `listed` listed but not open, `online` normal operation, and `offline` either delisted **or under maintenance**. The adapter reports each directly observed status, rather than converting `offline` or an absent symbol into a delisting. A `first_seen` event speaks only to the observation history, not when Bitget began listing the symbol. A currently observed state does not authorize Tidelight execution.

For a one-off internal read, from repository root (Node 22+):

```sh
node --experimental-strip-types scripts/check-bitget-listing-observations.mjs
```

The command prints scope-level status totals without raw records. The internal observation view preserves upstream conflicts without changing the public catalog response. A caller may retain and pass the returned observation state to compare later runs. There is no persisted production watcher, public feed, alert, account operation or venue authorization change.

For repeat local comparison, use a private local state file (its directory must already exist):

```sh
node --experimental-strip-types scripts/check-bitget-listing-observations.mjs --state ./my-market-observations.json
```

The first usable observation establishes an independent baseline for each product family rather than listing thousands of apparent changes. Subsequent runs emit only newly observed or changed statuses in already-baselined scopes. The report preserves the total `changeCount` and limits the printed event list to 100. Unavailable, stale or replayed scopes do not replace the baseline. The file is bounded, saved atomically and locked against a concurrent run; a process terminated mid-scan can leave a lock file, which should only be removed after confirming no local scan is running. Keep this file private and do not commit it. This remains a manually invoked, read-only check, not a hosted alert.
