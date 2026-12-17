# Bitget listing and corporate-action announcement intake

This read-only operator tool checks a bounded window of Bitget's [public announcements API](https://www.bitget.com/docs/catalog/market/market-data#get-announcements). It records source links, reported time fields, and uppercase contract mentions as **announcement evidence**, never as current market availability, delisting, trade eligibility or completed settlement. The check does not request account data, place orders, fetch quotes, write provider data, or register a cron. Its CLI output is for internal verification, not automatic public redistribution.

```sh
node scripts/check-bitget-market-notices.mjs listing 2026-12-08T00:00:00Z 2026-12-10T00:00:00Z
node scripts/check-bitget-market-notices.mjs stock_futures_updates 2026-12-14T14:00:00Z 2026-12-15T03:00:00Z
node scripts/check-bitget-market-notices.mjs delisting 2026-12-12T00:00:00Z 2026-12-17T00:00:00Z
```

Live public reads on December 17, 2026 identified two source quirks:

- The responses carry `cTime`, not the documented `createdTime`. The adapter preserves either numeric field and rejects contradictory values when both are present. In the December 9 example, the raw display field encodes 15:31:36 when formatted as UTC, while the independently sourced article uses 15:31:36 UTC+8 (07:31:36 UTC). A cTime-only result leaves publishedAt null and labels its raw time as an unverified display clock. The query window is not a verified historical as-of replay. Venue-effective time stays unknown.
- Some calls that pass `annSubType=stock_futures` still return crypto futures or UTA product updates. The adapter validates type, subtype, locale, publication window, and the official article URL and matching ID locally. There is no automatic claim that a provider filtered the results or that a contract mentioned in the title is currently trading.

The [December 8 listing](https://www.bitget.com/support/articles/12560603902622), [December 9 listing](https://www.bitget.com/support/articles/12560603902789) and [EWY restriction notice](https://www.bitget.com/support/articles/12560603903150) were cross-checked against the endpoint. The observed delisting query returned no stock-related announcement in its bounded window. That is not proof no delisting happened.

The reader limits the date window, response bytes and pagination, distinguishes rate limiting from empty results, and rejects cursor loops or contradictory records without retries. The response digest identifies bytes examined by the parser, not an exchange signature. Neither the raw response nor `annDesc` becomes part of the normalized output. To claim an actual listing transition or corporate-action result, require separate matching venue evidence before changing a registry state. Any automated retention or public feed requires a separately reviewed publisher and data-use scope.
