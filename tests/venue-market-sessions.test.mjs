import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  evaluateCalendarSession,
  evaluateVenueMarketSession,
  getVenueMarketSessionCalendar,
} from "../lib/venue-market-sessions.ts";

const at = value => new Date(value);

test("unsupported venue labels and dates beyond verified coverage remain unknown", () => {
  const broadMarketLabel = evaluateVenueMarketSession("US", at("2026-12-11T15:00:00.000Z"));
  assert.equal(broadMarketLabel.status, "unknown");
  assert.equal(broadMarketLabel.reason, "unsupported-venue");
  assert.equal(broadMarketLabel.calendarId, null);
  const beyondCoverage = evaluateVenueMarketSession("XNAS", at("2027-01-04T15:00:00.000Z"));
  assert.equal(beyondCoverage.status, "unknown");
  assert.equal(beyondCoverage.reason, "outside-effective-dates");
  assert.equal(beyondCoverage.calendarId, "nasdaq-stock-market-us-2026");
});

test("the 2026 venue holiday and early-close fixtures match the cited calendars", () => {
  const arcx = getVenueMarketSessionCalendar("ARCX");
  const xnas = getVenueMarketSessionCalendar("XNAS");
  assert.ok(arcx);
  assert.ok(xnas);
  const nyseDates = ["2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25"];
  const nasdaqDates = ["2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25"];
  const earlyCloseDates = ["2026-11-27", "2026-12-24"];
  assert.deepEqual(Object.keys(arcx.holidays), nyseDates);
  assert.deepEqual(Object.keys(xnas.holidays), nasdaqDates);
  assert.deepEqual(Object.keys(arcx.earlyCloses), earlyCloseDates);
  assert.deepEqual(Object.keys(xnas.earlyCloses), earlyCloseDates);
});

test("the live Bitget Reality snapshot is retained as provider data, not assigned a venue calendar", async () => {
  const states = JSON.parse(await readFile(new URL("./fixtures/bitget-reality-market-states-2026-12-11.json", import.meta.url), "utf8"));
  const stockInfo = JSON.parse(await readFile(new URL("./fixtures/bitget-reality-stock-info-rnvda-2026-12-11.json", import.meta.url), "utf8"));
  assert.equal(states.data.market, "US");
  assert.equal(states.data.stateList.find(item => item.state === "overnight").startTime, "20:00");
  assert.equal(stockInfo.data[0].weekendTradable, "yes");
  assert.equal(getVenueMarketSessionCalendar(states.data.market), null);
  assert.equal(getVenueMarketSessionCalendar(stockInfo.data[0].symbol), null);
});

test("NYSE Arca opens at the published local time on both sides of DST", () => {
  const spring = evaluateVenueMarketSession("ARCX", at("2026-03-09T13:30:00.000Z"));
  const autumn = evaluateVenueMarketSession("ARCX", at("2026-11-02T14:30:00.000Z"));
  assert.equal(spring.status, "open");
  assert.equal(spring.session?.id, "core");
  assert.equal(autumn.status, "open");
  assert.equal(autumn.session?.id, "core");
  assert.equal(spring.timeZone, "America/New_York");
  assert.deepEqual(spring.sourceUrls, ["https://www.nyse.com/trade/hours-calendars"]);
});

test("Nasdaq GTS uses its published local time through both DST changes", () => {
  const spring = evaluateVenueMarketSession("XNAS", at("2026-03-09T13:30:00.000Z"));
  const autumn = evaluateVenueMarketSession("XNAS", at("2026-11-02T14:30:00.000Z"));
  assert.equal(spring.status, "open");
  assert.equal(spring.session?.id, "us-trading");
  assert.equal(autumn.status, "open");
  assert.equal(autumn.session?.id, "us-trading");
});

test("NYSE Arca models its overnight, early, core, late, and daily closed windows separately", () => {
  const beforeOpen = evaluateVenueMarketSession("ARCX", at("2026-03-09T13:29:00.000Z"));
  const overnight = evaluateVenueMarketSession("ARCX", at("2026-12-07T02:00:00.000Z"));
  const early = evaluateVenueMarketSession("ARCX", at("2026-12-07T09:00:00.000Z"));
  const late = evaluateVenueMarketSession("ARCX", at("2026-11-20T21:30:00.000Z"));
  const gap = evaluateVenueMarketSession("ARCX", at("2026-11-21T01:00:00.000Z"));
  const fridayNight = evaluateVenueMarketSession("ARCX", at("2026-11-21T02:00:00.000Z"));
  assert.equal(beforeOpen.status, "open");
  assert.equal(beforeOpen.session?.id, "early");
  assert.equal(overnight.session?.kind, "overnight");
  assert.equal(early.session?.id, "early");
  assert.equal(late.session?.id, "late");
  assert.equal(gap.status, "closed");
  assert.equal(fridayNight.status, "closed");
});

test("NYSE Arca closes the overnight that ends on a holiday and resumes on the holiday evening", () => {
  const holidayEve = evaluateVenueMarketSession("ARCX", at("2026-01-19T02:00:00.000Z"));
  const holidayCore = evaluateVenueMarketSession("ARCX", at("2026-01-19T16:00:00.000Z"));
  const holidayEvening = evaluateVenueMarketSession("ARCX", at("2026-01-20T02:00:00.000Z"));
  assert.equal(holidayEve.status, "closed");
  assert.equal(holidayCore.status, "closed");
  assert.equal(holidayEvening.status, "open");
  assert.equal(holidayEvening.session?.kind, "overnight");
});

test("NYSE Arca applies only verified 2026 early-close session boundaries", () => {
  const coreBefore = evaluateVenueMarketSession("ARCX", at("2026-11-27T17:59:00.000Z"));
  const afterCore = evaluateVenueMarketSession("ARCX", at("2026-11-27T18:00:00.000Z"));
  const late = evaluateVenueMarketSession("ARCX", at("2026-11-27T21:00:00.000Z"));
  const afterLate = evaluateVenueMarketSession("ARCX", at("2026-11-27T22:00:00.000Z"));
  assert.equal(coreBefore.session?.id, "core");
  assert.equal(afterCore.status, "closed");
  assert.equal(late.session?.id, "late");
  assert.equal(afterLate.status, "closed");
});

test("Nasdaq GTS has its own overnight and evening transitions, with a daily closed gap", () => {
  const saturday = evaluateVenueMarketSession("XNAS", at("2026-11-15T01:00:00.000Z"));
  const sundayBefore = evaluateVenueMarketSession("XNAS", at("2026-11-16T01:59:00.000Z"));
  const sundayOpen = evaluateVenueMarketSession("XNAS", at("2026-11-16T02:00:00.000Z"));
  const globalMorning = evaluateVenueMarketSession("XNAS", at("2026-11-16T09:00:00.000Z"));
  const regular = evaluateVenueMarketSession("XNAS", at("2026-11-16T14:30:00.000Z"));
  const globalEvening = evaluateVenueMarketSession("XNAS", at("2026-11-16T21:00:00.000Z"));
  const closedGap = evaluateVenueMarketSession("XNAS", at("2026-11-17T01:00:00.000Z"));
  const night = evaluateVenueMarketSession("XNAS", at("2026-11-17T02:00:00.000Z"));
  assert.equal(saturday.status, "closed");
  assert.equal(sundayBefore.status, "closed");
  assert.equal(sundayOpen.session?.kind, "overnight");
  assert.equal(globalMorning.session?.id, "global-overnight");
  assert.equal(globalMorning.session?.startsOn, "2026-11-15");
  assert.equal(regular.session?.kind, "regular");
  assert.equal(globalEvening.session?.kind, "extended");
  assert.equal(closedGap.status, "closed");
  assert.equal(night.session?.kind, "overnight");
});

test("Nasdaq keeps holiday extended hours and early-close system hours unknown", () => {
  const holidayCore = evaluateVenueMarketSession("XNAS", at("2026-01-19T15:00:00.000Z"));
  const holidayNonCore = evaluateVenueMarketSession("XNAS", at("2026-01-19T22:00:00.000Z"));
  const holidayEveNight = evaluateVenueMarketSession("XNAS", at("2026-01-19T02:00:00.000Z"));
  const earlyCore = evaluateVenueMarketSession("XNAS", at("2026-11-27T17:59:00.000Z"));
  const earlyRemainder = evaluateVenueMarketSession("XNAS", at("2026-11-27T18:00:00.000Z"));
  assert.equal(holidayCore.status, "closed");
  assert.equal(holidayNonCore.status, "unknown");
  assert.equal(holidayNonCore.reason, "hours-unverified");
  assert.equal(holidayEveNight.status, "unknown");
  assert.equal(earlyCore.session?.id, "us-trading");
  assert.equal(earlyRemainder.status, "unknown");
});

test("maintenance windows are first-class when a venue publishes one", () => {
  const calendar = getVenueMarketSessionCalendar("ARCX");
  assert.ok(calendar);
  const fixture = {
    ...calendar,
    calendarId: "maintenance-engine-fixture",
    weeklySessions: [{ id: "scheduled-maintenance", label: "Scheduled maintenance", kind: "maintenance", start: "12:00", end: "12:05", startDays: [1, 2, 3, 4, 5] }],
    holidays: {},
    earlyCloses: {},
  };
  const result = evaluateCalendarSession(fixture, at("2026-11-16T17:02:00.000Z"));
  assert.equal(result.status, "maintenance");
  assert.equal(result.session?.kind, "maintenance");
});
