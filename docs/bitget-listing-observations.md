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

### Private hosted runner foundation (not deployed)

`runBitgetHostedListingObservation` is off unless a caller explicitly passes boolean `true`. No Vercel or Cloudflare route, cron, storage binding, environment flag, or alert sink is registered. Tests exercise it with synthetic instrument captures and SQL compare-and-swap; no provider is contacted.

A future private adapter must use a transactional durable store with one current record, a non-reused revision, atomic create-if-absent or replace-if-revision-matches, and no automatic retry on an ambiguous commit. The committed envelope includes the observation state, independent product baseline markers and the latest committed report (at most 100 changes with the original count). It is not an append-only alert backlog. Keep the store private and enforce a bounded read as well as the runner's 32 MiB write ceiling. Do not reuse a local file on an ephemeral host or convert an ambiguous store failure into an empty baseline. Restored observations must still match their native source identity, evidence timestamps and snapshot identifier. This validates provenance consistency, not the authenticity of a compromised store; restrict access to the private writer.

Before enabling a scheduler, verify adapter concurrency and durability across separate instances/restarts, prove a healthy baseline plus a follow-up run on authorized data, accept the private evidence retention scope, choose explicit invocation cadence/timeout and a stop control, and document quota limits. No public feed or notification without separate data and delivery authorization. Offline, absence, and first-seen findings remain non-confirming; confirmed delistings still require distinct first-party evidence.

A test-only SQLite canary exercises the store contract with synthetic observations, independent connections, a lease expiration fence, and a durable file reopen. It has no external adapter and never contacts Bitget. It also verifies that pruning the latest report cannot erase baseline evidence. This is not a retention policy for production evidence. Before staging with a real hosted store, verify its own transactional fencing across processes, use one authoritative storage clock, and choose an authorized retention policy for both observations and reports. Keep activation off pending those checks.

### Run the synthetic canary across process restarts

The offline CLI requires the explicit `--synthetic` switch. Use a new directory under a private, trusted parent on a local machine with Node 22.18 or newer:

```sh
node scripts/replay-synthetic-bitget-listing.mjs --synthetic seed ./synthetic-listing-state
node scripts/replay-synthetic-bitget-listing.mjs --synthetic observe ./synthetic-listing-state
node scripts/replay-synthetic-bitget-listing.mjs --synthetic observe ./synthetic-listing-state
```

The first process seeds a dummy online baseline, the second reopens it and records one synthetic `offline_or_maintenance` transition, and the third treats that same capture as a replay. A second seed refuses to reuse or replace the directory. The CLI neither accepts external capture files nor makes provider requests, and its output is explicitly labeled synthetic. It is not a hosted store or a verified bit of venue history.

Use only a trusted POSIX filesystem and a canonical path with no symlink ancestors. The command checks directory ownership and metadata, refuses existing SQLite sidecars, and rechecks file identities around database opens. The SQLite marker identifies the demo format, not its origin. These checks do not isolate the process from a malicious same-user process or make arbitrary paths safe. If a crash leaves a journal, keep that database untouched and start the disposable demo in a new directory.
