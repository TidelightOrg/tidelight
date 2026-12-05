# Watchlist earnings pilot

The worker checks SEC EDGAR for original Form 8-K filings containing Item 2.02 for AAPL, AMZN, MSFT, NVDA and TSLA. It does not infer earnings from news headlines or make trade recommendations. The filing index is the primary source and links to the issuer's exhibits. The evidence brief offers a cited, editable follow-up question in Research Desk. It does not claim to have calculated earnings surprises or instrument returns.

Notifications are in-app only. Users following a covered stock or supported Bitget symbol before a filing was accepted receive at most one notification per accession. The worker ingests up to three recent filings per issuer for reference and alerts only for filings accepted during the preceding 48 hours. Do not replay old events to users for smoke tests.

## Release and verification

- Apply the additive migration before enabling the scheduled worker. Verify permissions in an isolated database with `tests/postgres/watchlist-earnings.sql` after the baseline user and watchlist schemas and the earnings migration are loaded. The script rolls back its fixtures.
- The Vercel job calls `/api/cron/watchlist-earnings` daily during the pilot using the existing `CRON_SECRET`. This is a daily check, not a real-time alert. A partial source failure returns 503 with only the affected ticker codes; successful issuers are still recorded.
- **Operator → Provider health → Scheduled worker history** shows the newest count-only run receipts, including companies checked, verified filings, new alerts, unavailable sources, duration, and completion state. It contains no filings or subscriber data. “No finish receipt” means the worker's completion/failure receipt was not recorded; check the deployment and worker logs before drawing a cause.
- For a first smoke check, use the authorized worker on the deployment, inspect that SEC accession links resolve, and verify notification isolation and read status with fixture accounts in a non-production environment. Verify the first naturally occurring covered filing after launch and do not fabricate an earnings alert on production.
- Ask pilot users whether the brief saved time and which facts they still had to look up after a report.
