# Bitget SPOT quote evidence

The market universe and single-instrument response use the same [Bitget UTA ticker contract](https://www.bitget.com/docs/catalog/market/market-data). A quote must be a positive decimal from the exact reported SPOT pair. Nulls, non-decimal strings and nonpositive prices cannot become prices. Invalid optional values become null; legitimate signed changes and zero reported volumes remain usable.

A known ticker clock must be whole modern Unix milliseconds and no more than five seconds ahead of both the outer provider response and Tidelight's receipt. The outer response must also be plausible against that receipt. Local receipt is captured at ticker completion, not after slower company/session lookups, and is never substituted for a quote clock. An otherwise valid quote without a trustworthy clock can be displayed as unverified. A genuinely old quote retains its provider timestamp and is not counted as fresh.

The newest verified clock takes precedence over older or unknown clocks. Contradictory prices at the same selected clock, including precision hidden by floating-point rounding, withhold the quote. Decimal formatting alone is not a conflict. A malformed price at the latest known clock cannot make an older row appear to be the current quote. Contradictory optional statistics are withheld independently.

The market API keeps its object shape. The Reality quote count reflects fresh quotes, the catalog count continues to include listings without a fresh quote, and opening the market map does not freeze saved quotes as fresh during an outage. A ticker is a provider snapshot, not a fill, executable price, entitlement, or indication that a venue is open. Candles, fills, and orders are outside this change.
