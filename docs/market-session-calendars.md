# Venue session calendars

The session engine evaluates a timestamp only when the instrument has an established venue and a calendar covers that local date. A provider's market label is not an exchange venue. Unsupported venues and dates outside the cited calendar return `unknown`.

## Verified calendars

| Calendar | Venue identifier | Coverage | Primary source |
| --- | --- | --- | --- |
| NYSE Arca Equities 2026–2027 | `ARCX` | 2026-12-06 through 2027-12-31 | [NYSE Holidays & Trading Hours](https://www.nyse.com/trade/hours-calendars), [NYSE Arca extended-hours launch information](https://www.nyse.com/trade/equities/extended-hours-trading), [NYSE Arca launch rule interpretation](<https://www.nyse.com/publicdocs/nyse/markets/nyse-arca/rule-interpretations/2026/Extended_Hours_Trading_(Arca_Equities)_(11.10.2026).pdf>) |
| Nasdaq Stock Market 2026–2027 | `XNAS` | 2026-12-06 through 2027-12-31 | [Nasdaq Trading Schedule](https://www.nasdaq.com/market-activity/stock-market-holiday-schedule), [2027 Nasdaq trading calendar](https://www.nasdaq.com/docs/2027-trading-calendar), [Nasdaq U.S. Holiday & Trading Hours](https://www.nasdaq.com/holiday-trading-hours), [Nasdaq expanded-hours launch alert](https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-77) |

The venue IDs are MICs: `ARCX` is NYSE Arca ([ISO 10383, April 2025](https://www.iso20022.org/sites/default/files/ISO10383_MIC/ISO10383_MIC_Annexes_April2025.pdf)); `XNAS` is Nasdaq – All Markets ([ISO 10383, April 2026](https://www.iso20022.org/sites/default/files/ISO10383_MIC/ISO10383_MIC_Annexes_April2026.pdf)). These IDs identify exchange venues and do not imply that an instrument belongs to either venue.

Both calendars use `America/New_York`, so DST changes the UTC offset while leaving the published exchange wall times intact. Their schedules are kept separate and use each venue's own launch evidence. NYSE Arca's November 10, 2026 rule interpretation and official launch information establish its December 6 effective date. Nasdaq's own trader alert establishes its launch date. Before December 6, the expanded-hours calendars return `unknown`; they do not project the later overnight session backward. The first Sunday 9:00 p.m. ET open is 2026-12-07 02:00 UTC. Each calendar now ends its published coverage at 2027-12-31. The rule tables are checked for the December 31–January 1 transition, with Arca closing an overnight that ends on New Year’s Day while Nasdaq reports that holiday overnight window as unknown. NYSE Arca's published overnight session runs 9:00 p.m.–4:00 a.m. Sunday through Thursday and skips the overnight session ending on a listed holiday before resuming at 9:00 p.m. on the holiday when that start day is part of its weekly schedule. Nasdaq's published Global Trading Session is modeled from Nasdaq's own schedule at 9:00 p.m.–9:30 a.m. and 4:00 p.m.–8:00 p.m. Sunday through Friday, with the U.S. session from 9:30 a.m.–4:00 p.m. ET. This is not inferred from Arca. Both venues pause between their post-market and overnight periods, with special dates handled separately.

The 2027 dates were checked against the NYSE published 2026–2028 holiday table, Nasdaq’s 2027 trading calendar and Nasdaq’s 2027 holiday schedule. Both venues list the same ten 2027 full-closure dates: January 1, January 18, February 15, March 26, May 31, June 18, July 5, September 6, November 25, and December 24. They separately publish a November 26 early close at 1:00 p.m. ET. NYSE Arca further publishes the 5:00 p.m. close for its late session and the December 26 overnight restart. The calendar records these venue-specific details rather than assuming both venues have the same off-hours behavior.

Nasdaq’s trading schedule and December 4, 2026 Trader Alert establish its ordinary 23/5 week. Nasdaq’s holiday page directs readers to separate Trader Alerts for system operating hours. No 2027 holiday-specific system-hours alert was found in the cited materials, so Nasdaq overnight and late sessions on holidays, the late session on the calendar day before a holiday, and overnight sessions ending on holidays remain unknown. The November 26 early close is known for the core session, but later hours remain unknown. The NYSE Arca schedule states its different overnight holiday rule directly.

The in-coverage 2026 and 2027 holiday and early-close dates are fixture data in `lib/venue-market-sessions.ts`. NYSE lists a 1:00 p.m. close on December 24 and says its late sessions close at 5:00 p.m. The NYSE Arca calendar therefore starts the late session at the 1:00 p.m. early close. For the Nasdaq Stock Market specifically, [Equity Trader Alert #2026-79](https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-79) gives a 1:00 p.m. ET day-session close, a 5:00 p.m. ET extended-session close on December 24, 2026, and an equity restart at 9:00 p.m. ET on Sunday, December 27. [Nasdaq Equity 1 §1(a)(9), (17), and (21)](https://listingcenter.nasdaq.com/rulebook/nasdaq/rules/nasdaq-equity-1) defines the business-day post-market start at 4:00 p.m. ET and allows Nasdaq to designate an earlier end. Reading the rule and dated alert together supports the scheduled 4:00–5:00 p.m. overlap. The 1:00–4:00 p.m. handoff remains `unknown`; trade-reporting and market-data schedules alone do not establish when Nasdaq matching starts. The calendar reports `closed` from the extended-session cutoff (2026-12-24 22:00 UTC) until the published restart (2026-12-28 02:00 UTC). This does not apply to Nasdaq BX, PSX, options, any Bitget product, or to another date.

The published 8:00–9:00 p.m. ET interval on ordinary Monday–Thursday transitions is labeled “Scheduled trading pause” (internal kind `maintenance`). This identifies a scheduled break, not a system outage. Friday nights, holidays and early closes are not assigned a routine pause.

## Bitget Reality evidence boundary

Read-only responses were observed from the official Bitget API host on 2026-12-11:

- `GET https://api.bitget.com/api/v3/reality/market/states`, `requestTime=1796986206060`: `market=US`, `daylightType=standard`; the response lists `pre_market` 04:00–09:30, `regular` 09:30–16:00, `after_hours` 16:00–20:00 and `overnight` 20:00–04:00, each with `timeZone=ET`.
- `GET https://api.bitget.com/api/v3/reality/market/stock-info?symbol=RNVDAUSDT`, `requestTime=1796986249165`: `tradingPeriod=[overnight, pre_market, regular, after_hours]` and `weekendTradable=yes`.

The response snapshots are preserved in `tests/fixtures/bitget-reality-market-states-2026-12-11.json` and `tests/fixtures/bitget-reality-stock-info-rnvda-2026-12-11.json` for regression checks; they are not used to generate venue calendars.

The market map and the asset’s Bitget hours panel accept the [documented array](https://www.bitget.com/docs/catalog/reality/market-data) or the captured single object. A single US row with a valid time basis and non-overlapping Eastern periods is required. Missing or unrecognized weekend flags stay unknown. No weekday guess or countdown substitutes for missing data.

On Reality spot charts, “Check exchange hours” and Company share one timestamped lookup. It requires unique SPOT and underlying evidence, current feed clocks, an exact confirmed SEC issuer, and the dated venue rules above. It is not a live halt feed. Digital assets do not inherit a US stock schedule.

These live fields describe a Bitget Reality market template and an individual Bitget product. They do not provide an instrument listing venue, weekday rules, exchange holidays, maintenance windows, DST-aware IANA zone, or effective dates. `weekendTradable` is not evidence that the underlying equity exchange is open. The engine does not bind either response to NYSE Arca or Nasdaq and does not treat the template as a complete venue calendar.

## Extension policy

Add a venue calendar only after verifying the venue's own weekly sessions, holiday behavior, effective dates, timezone, and any special operating-hour alerts. Preserve source links and the observation date with each calendar. When a source leaves a window unspecified, return `unknown` for that window rather than deriving it from another venue or from `23/5` shorthand.
