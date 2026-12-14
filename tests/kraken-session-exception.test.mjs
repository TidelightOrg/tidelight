import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateCalendarSession,
  evaluateVenueMarketSession,
  getVenueMarketSessionCalendar,
} from "../lib/venue-market-sessions.ts";

test("AAPLx may be open on a weekend only with explicit regional 24/7 evidence", () => {
  const at = new Date("2026-12-19T17:00:00.000Z");
  const regionalAapl24x7Fixture = {
    calendarId: "kraken-aapl-eligible-region-24-7-test-fixture",
    venueId: "KRAKEN",
    name: "AAPLx in a caller-verified eligible region",
    timeZone: "UTC",
    effectiveFrom: "2026-12-01",
    effectiveThrough: "2026-12-31",
    evidenceObservedOn: "2026-12-14",
    sourceUrls: ["https://support.kraken.com/articles/market-hours-explained"],
    weeklySessions: [{
      id: "regional-24-7",
      label: "Regional 24/7 session",
      kind: "regular",
      start: "00:00",
      end: "23:59",
      startDays: [0, 1, 2, 3, 4, 5, 6],
    }],
    holidays: {},
    earlyCloses: {},
    overnightEndingOnHoliday: "unknown",
    sessionOnHoliday: { regular: "unknown" },
  };

  const verifiedRegion = evaluateCalendarSession(regionalAapl24x7Fixture, at);
  const nasdaq = evaluateVenueMarketSession("XNAS", at);
  const unverifiedKrakenRegion = evaluateVenueMarketSession("KRAKEN", at);
  assert.equal(verifiedRegion.status, "open");
  assert.equal(verifiedRegion.calendarId, "kraken-aapl-eligible-region-24-7-test-fixture");
  assert.equal(nasdaq.status, "closed");
  assert.equal(unverifiedKrakenRegion.status, "unknown");
  assert.equal(unverifiedKrakenRegion.reason, "unsupported-venue");
  assert.equal(getVenueMarketSessionCalendar("KRAKEN"), null);
});
