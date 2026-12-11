# Venue session calendars

The session engine evaluates a timestamp only when the instrument has an established venue and a calendar covers that local date. A provider's market label is not an exchange venue. Unsupported venues and dates outside the cited calendar return `unknown`.

## Verified calendars

| Calendar | Venue identifier | Coverage | Primary source |
| --- | --- | --- | --- |
| NYSE Arca Equities 2026 | `ARCX` | 2026-01-01 through 2026-12-31 | [NYSE Holidays & Trading Hours](https://www.nyse.com/trade/hours-calendars) |
| Nasdaq Stock Market 2026 | `XNAS` | 2026-01-01 through 2026-12-31 | [Nasdaq Trading Schedule](https://www.nasdaq.com/market-activity/stock-market-holiday-schedule) and [Nasdaq U.S. Holiday & Trading Hours](https://www.nasdaq.com/holiday-trading-hours) |

The venue IDs are MICs: `ARCX` is NYSE Arca ([ISO 10383, April 2025](https://www.iso20022.org/sites/default/files/ISO10383_MIC/ISO10383_MIC_Annexes_April2025.pdf)); `XNAS` is Nasdaq – All Markets ([ISO 10383, April 2026](https://www.iso20022.org/sites/default/files/ISO10383_MIC/ISO10383_MIC_Annexes_April2026.pdf)). These IDs identify exchange venues and do not imply that an instrument belongs to either venue.

Both calendars use `America/New_York`, so DST changes the UTC offset while leaving the published exchange wall times intact. Their weekend rules are modeled separately. NYSE Arca's published overnight session runs 9:00 p.m.–4:00 a.m. Sunday through Thursday, and skips the overnight session ending on a listed holiday before resuming at 9:00 p.m. on the holiday when that start day is part of its weekly schedule. Nasdaq's published Global Trading Session is 9:00 p.m.–9:30 a.m. and 4:00 p.m.–8:00 p.m. Sunday through Friday, with the U.S. session from 9:30 a.m.–4:00 p.m. ET. The 8:00–9:00 p.m. gap is reported as closed; the source does not call it maintenance.

The official 2026 holiday lists are fixture data in `lib/venue-market-sessions.ts`. NYSE lists early closes at 1:00 p.m. on November 27 and December 24, and says its late sessions close at 5:00 p.m. Nasdaq also lists those 1:00 p.m. closes, but its holiday-hours page says to rely on Trader Alerts for all system operating hours. Therefore Nasdaq core hours stop at 1:00 p.m. on those dates, and other hours after that point remain unknown. On Nasdaq holidays, the published core closure is known; holiday and holiday-eve non-core system hours remain unknown.

The engine can represent a dated `maintenance` interval. No verified maintenance interval is present in these two calendars. A closed gap is not relabeled as maintenance without a source that says it is.

## Bitget Reality evidence boundary

Read-only responses were observed from the official Bitget API host on 2026-12-11:

- `GET https://api.bitget.com/api/v3/reality/market/states`, `requestTime=1796986206060`: `market=US`, `daylightType=standard`; the response lists `pre_market` 04:00–09:30, `regular` 09:30–16:00, `after_hours` 16:00–20:00 and `overnight` 20:00–04:00, each with `timeZone=ET`.
- `GET https://api.bitget.com/api/v3/reality/market/stock-info?symbol=RNVDAUSDT`, `requestTime=1796986249165`: `tradingPeriod=[overnight, pre_market, regular, after_hours]` and `weekendTradable=yes`.

The response snapshots are preserved in `tests/fixtures/bitget-reality-market-states-2026-12-11.json` and `tests/fixtures/bitget-reality-stock-info-rnvda-2026-12-11.json` for regression checks; they are not used to generate venue calendars.

These live fields describe a Bitget Reality market template and an individual Bitget product. They do not provide an instrument listing venue, weekday rules, exchange holidays, maintenance windows, DST-aware IANA zone, or effective dates. `weekendTradable` is not evidence that the underlying equity exchange is open. The engine does not bind either response to NYSE Arca or Nasdaq and does not treat the template as a complete venue calendar.

## Extension policy

Add a venue calendar only after verifying the venue's own weekly sessions, holiday behavior, effective dates, timezone, and any special operating-hour alerts. Preserve source links and the observation date with each calendar. When a source leaves a window unspecified, return `unknown` for that window rather than deriving it from another venue or from `23/5` shorthand.
