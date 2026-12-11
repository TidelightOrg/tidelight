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
  assert.equal(beyondCoverage.calendarId, "nasdaq-stock-market-us-2026-overnight-launch");
});

test("the 2026 venue holiday and early-close fixtures match the cited calendars", () => {
  const arcx = getVenueMarketSessionCalendar("ARCX", at("2026-12-24T17:00:00.000Z"));
  const xnas = getVenueMarketSessionCalendar("XNAS", at("2026-12-24T17:00:00.000Z"));
  assert.ok(arcx);
  assert.ok(xnas);
  assert.deepEqual(Object.keys(arcx.holidays), ["2026-12-25"]);
  assert.deepEqual(Object.keys(arcx.earlyCloses), ["2026-12-24"]);
  assert.deepEqual(Object.keys(xnas.holidays), ["2026-12-25"]);
  assert.deepEqual(Object.keys(xnas.earlyCloses), ["2026-12-24"]);
  assert.equal(arcx.effectiveFrom, "2026-12-06");
  assert.equal(xnas.effectiveFrom, "2026-12-06");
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

test("NYSE Arca local-time conversion works across DST in an extended-date fixture", () => {
  const calendar = getVenueMarketSessionCalendar("ARCX");
  assert.ok(calendar);
  const fixture = { ...calendar, effectiveFrom: "2026-01-01" };
  const spring = evaluateCalendarSession(fixture, at("2026-03-09T13:30:00.000Z"));
  const autumn = evaluateCalendarSession(fixture, at("2026-11-02T14:30:00.000Z"));
  assert.equal(spring.status, "open");
  assert.equal(spring.session?.id, "core");
  assert.equal(autumn.status, "open");
  assert.equal(autumn.session?.id, "core");
  assert.equal(spring.timeZone, "America/New_York");
  assert.deepEqual(spring.sourceUrls, [
    "https://www.nyse.com/trade/hours-calendars",
    "https://www.nyse.com/trade/equities/extended-hours-trading",
    "https://www.nyse.com/publicdocs/nyse/NYSE_Extended_Hours_Trading_FAQ.pdf",
    "https://www.nyse.com/publicdocs/nyse/markets/nyse-arca/rule-interpretations/2026/Extended_Hours_Trading_(Arca_Equities)_(11.10.2026).pdf",
  ]);
});

test("Nasdaq local-time conversion works across DST in an extended-date fixture", () => {
  const calendar = getVenueMarketSessionCalendar("XNAS");
  assert.ok(calendar);
  const fixture = { ...calendar, effectiveFrom: "2026-01-01" };
  const spring = evaluateCalendarSession(fixture, at("2026-03-09T13:30:00.000Z"));
  const autumn = evaluateCalendarSession(fixture, at("2026-11-02T14:30:00.000Z"));
  assert.equal(spring.status, "open");
  assert.equal(spring.session?.id, "us-trading");
  assert.equal(autumn.status, "open");
  assert.equal(autumn.session?.id, "us-trading");
});

test("NYSE Arca models its overnight, early, core, late, and daily closed windows separately", () => {
  const overnight = evaluateVenueMarketSession("ARCX", at("2026-12-07T02:00:00.000Z"));
  const early = evaluateVenueMarketSession("ARCX", at("2026-12-07T09:00:00.000Z"));
  const core = evaluateVenueMarketSession("ARCX", at("2026-12-07T14:30:00.000Z"));
  const late = evaluateVenueMarketSession("ARCX", at("2026-12-07T21:30:00.000Z"));
  const maintenance = evaluateVenueMarketSession("ARCX", at("2026-12-08T01:00:00.000Z"));
  const fridayNight = evaluateVenueMarketSession("ARCX", at("2026-12-12T02:00:00.000Z"));
  assert.equal(overnight.session?.kind, "overnight");
  assert.equal(early.session?.id, "early");
  assert.equal(core.session?.id, "core");
  assert.equal(late.session?.id, "late");
  assert.equal(maintenance.status, "maintenance");
  assert.equal(maintenance.session?.id, "system-maintenance");
  assert.equal(fridayNight.status, "closed");
});

test("both expanded overnight schedules start on December 6 from their own venue evidence", () => {
  const beforeLaunch = evaluateVenueMarketSession("ARCX", at("2026-11-16T02:00:00.000Z"));
  const nasdaqBeforeLaunch = evaluateVenueMarketSession("XNAS", at("2026-11-16T02:00:00.000Z"));
  const firstOvernight = evaluateVenueMarketSession("ARCX", at("2026-12-07T02:00:00.000Z"));
  const nasdaqFirstOvernight = evaluateVenueMarketSession("XNAS", at("2026-12-07T02:00:00.000Z"));
  assert.equal(beforeLaunch.status, "unknown");
  assert.equal(beforeLaunch.reason, "outside-effective-dates");
  assert.equal(beforeLaunch.calendarId, "nyse-arca-equities-us-2026-overnight-launch");
  assert.equal(nasdaqBeforeLaunch.status, "unknown");
  assert.equal(nasdaqBeforeLaunch.reason, "outside-effective-dates");
  assert.equal(nasdaqBeforeLaunch.calendarId, "nasdaq-stock-market-us-2026-overnight-launch");
  assert.equal(firstOvernight.status, "open");
  assert.equal(firstOvernight.calendarId, "nyse-arca-equities-us-2026-overnight-launch");
  assert.equal(firstOvernight.session?.startsOn, "2026-12-06");
  assert.equal(nasdaqFirstOvernight.status, "open");
  assert.equal(nasdaqFirstOvernight.calendarId, "nasdaq-stock-market-us-2026-overnight-launch");
  assert.equal(nasdaqFirstOvernight.session?.id, "global-overnight");
});

test("NYSE Arca closes a holiday-ending overnight session and follows the next published restart", () => {
  const outsideCoverage = evaluateVenueMarketSession("ARCX", at("2026-01-19T16:00:00.000Z"));
  const postlaunchHolidayEve = evaluateVenueMarketSession("ARCX", at("2026-12-25T02:00:00.000Z"));
  const resumedSunday = evaluateVenueMarketSession("ARCX", at("2026-12-28T02:00:00.000Z"));
  assert.equal(outsideCoverage.status, "unknown");
  assert.equal(postlaunchHolidayEve.status, "closed");
  assert.equal(resumedSunday.status, "open");
  assert.equal(resumedSunday.session?.kind, "overnight");
});

test("NYSE Arca applies only verified 2026 early-close session boundaries", () => {
  const outsideCoverage = evaluateVenueMarketSession("ARCX", at("2026-11-27T18:00:00.000Z"));
  const coreBefore = evaluateVenueMarketSession("ARCX", at("2026-12-24T17:59:00.000Z"));
  const lateAtStart = evaluateVenueMarketSession("ARCX", at("2026-12-24T18:00:00.000Z"));
  const lateBeforeNormalStart = evaluateVenueMarketSession("ARCX", at("2026-12-24T20:00:00.000Z"));
  const late = evaluateVenueMarketSession("ARCX", at("2026-12-24T21:00:00.000Z"));
  const afterLate = evaluateVenueMarketSession("ARCX", at("2026-12-24T22:00:00.000Z"));
  const christmasEveLate = evaluateVenueMarketSession("ARCX", at("2026-12-24T19:00:00.000Z"));
  const afterChristmasEveLate = evaluateVenueMarketSession("ARCX", at("2026-12-24T22:00:00.000Z"));
  const nasdaqChristmasEve = evaluateVenueMarketSession("XNAS", at("2026-12-24T19:00:00.000Z"));
  assert.equal(outsideCoverage.status, "unknown");
  assert.equal(coreBefore.session?.id, "core");
  assert.equal(lateAtStart.session?.id, "late");
  assert.equal(lateBeforeNormalStart.session?.id, "late");
  assert.equal(late.session?.id, "late");
  assert.equal(afterLate.status, "closed");
  assert.equal(christmasEveLate.status, "open");
  assert.equal(christmasEveLate.session?.id, "late");
  assert.equal(christmasEveLate.session?.kind, "extended");
  assert.equal(afterChristmasEveLate.status, "closed");
  assert.equal(nasdaqChristmasEve.status, "unknown");
  assert.equal(nasdaqChristmasEve.reason, "hours-unverified");
});

test("Nasdaq GTS has its own overnight and evening transitions, with a daily closed gap", () => {
  const saturday = evaluateVenueMarketSession("XNAS", at("2026-12-13T01:00:00.000Z"));
  const sundayBefore = evaluateVenueMarketSession("XNAS", at("2026-12-07T01:59:00.000Z"));
  const sundayOpen = evaluateVenueMarketSession("XNAS", at("2026-12-07T02:00:00.000Z"));
  const globalMorning = evaluateVenueMarketSession("XNAS", at("2026-12-07T09:00:00.000Z"));
  const regular = evaluateVenueMarketSession("XNAS", at("2026-12-07T14:30:00.000Z"));
  const globalEvening = evaluateVenueMarketSession("XNAS", at("2026-12-07T21:00:00.000Z"));
  const closedGap = evaluateVenueMarketSession("XNAS", at("2026-12-08T01:00:00.000Z"));
  const night = evaluateVenueMarketSession("XNAS", at("2026-12-08T02:00:00.000Z"));
  assert.equal(saturday.status, "closed");
  assert.equal(sundayBefore.status, "closed");
  assert.equal(sundayOpen.session?.kind, "overnight");
  assert.equal(globalMorning.session?.id, "global-overnight");
  assert.equal(globalMorning.session?.startsOn, "2026-12-06");
  assert.equal(regular.session?.kind, "regular");
  assert.equal(globalEvening.session?.kind, "extended");
  assert.equal(closedGap.status, "closed");
  assert.equal(night.session?.kind, "overnight");
});

test("Nasdaq keeps holiday extended hours and early-close system hours unknown", () => {
  const holidayCore = evaluateVenueMarketSession("XNAS", at("2026-12-25T15:00:00.000Z"));
  const holidayNonCore = evaluateVenueMarketSession("XNAS", at("2026-12-25T22:00:00.000Z"));
  const holidayEveNight = evaluateVenueMarketSession("XNAS", at("2026-12-25T02:00:00.000Z"));
  const earlyCore = evaluateVenueMarketSession("XNAS", at("2026-12-24T17:59:00.000Z"));
  const earlyRemainder = evaluateVenueMarketSession("XNAS", at("2026-12-24T18:00:00.000Z"));
  assert.equal(holidayCore.status, "closed");
  assert.equal(holidayNonCore.status, "unknown");
  assert.equal(holidayNonCore.reason, "hours-unverified");
  assert.equal(holidayEveNight.status, "unknown");
  assert.equal(earlyCore.session?.id, "us-trading");
  assert.equal(earlyRemainder.status, "unknown");
});

test("maintenance windows are first-class when a venue publishes one", () => {
  const calendar = getVenueMarketSessionCalendar("ARCX", at("2026-12-08T01:30:00.000Z"));
  assert.ok(calendar);
  const fixture = {
    ...calendar,
    calendarId: "maintenance-engine-fixture",
    weeklySessions: [{ id: "scheduled-maintenance", label: "Scheduled maintenance", kind: "maintenance", start: "12:00", end: "12:05", startDays: [1, 2, 3, 4, 5] }],
    holidays: {},
    earlyCloses: {},
  };
  const result = evaluateCalendarSession(fixture, at("2026-12-07T17:02:00.000Z"));
  assert.equal(result.status, "maintenance");
  assert.equal(result.session?.kind, "maintenance");
  const scheduledPause = evaluateVenueMarketSession("ARCX", at("2026-12-08T01:30:00.000Z"));
  const overnightRestart = evaluateVenueMarketSession("ARCX", at("2026-12-08T02:00:00.000Z"));
  const sundayBeforeLaunchTime = evaluateVenueMarketSession("ARCX", at("2026-12-07T01:30:00.000Z"));
  assert.equal(scheduledPause.status, "maintenance");
  assert.equal(scheduledPause.session?.id, "system-maintenance");
  assert.equal(overnightRestart.session?.kind, "overnight");
  assert.equal(sundayBeforeLaunchTime.status, "closed");
});
