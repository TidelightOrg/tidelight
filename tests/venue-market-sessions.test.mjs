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
  const beyondCoverage = evaluateVenueMarketSession("XNAS", at("2028-01-04T15:00:00.000Z"));
  assert.equal(beyondCoverage.status, "unknown");
  assert.equal(beyondCoverage.reason, "outside-effective-dates");
  assert.equal(beyondCoverage.calendarId, "nasdaq-stock-market-us-verified-2026-2027");
});

test("the 2026 venue holiday and early-close fixtures match the cited calendars", () => {
  const arcx = getVenueMarketSessionCalendar("ARCX", at("2026-12-24T17:00:00.000Z"));
  const xnas = getVenueMarketSessionCalendar("XNAS", at("2026-12-24T17:00:00.000Z"));
  assert.ok(arcx);
  assert.ok(xnas);
  assert.deepEqual(Object.keys(arcx.holidays).filter(date => date.startsWith("2026-")), ["2026-12-25"]);
  assert.deepEqual(Object.keys(arcx.earlyCloses).filter(date => date.startsWith("2026-")), ["2026-12-24"]);
  assert.deepEqual(Object.keys(xnas.holidays).filter(date => date.startsWith("2026-")), ["2026-12-25"]);
  assert.deepEqual(Object.keys(xnas.earlyCloses).filter(date => date.startsWith("2026-")), ["2026-12-24"]);
  assert.equal(arcx.effectiveFrom, "2026-12-06");
  assert.equal(xnas.effectiveFrom, "2026-12-06");
});

test("2027 holiday dates and early closes are sourced separately for Arca and Nasdaq", () => {
  const arcx = getVenueMarketSessionCalendar("ARCX");
  const xnas = getVenueMarketSessionCalendar("XNAS");
  assert.ok(arcx);
  assert.ok(xnas);
  const expectedHolidays = [
    "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
    "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
  ];
  assert.deepEqual(Object.keys(arcx.holidays).filter(date => date.startsWith("2027-")), expectedHolidays);
  assert.deepEqual(Object.keys(xnas.holidays).filter(date => date.startsWith("2027-")), expectedHolidays);
  assert.deepEqual(Object.keys(arcx.earlyCloses), ["2026-12-24", "2027-11-26"]);
  assert.deepEqual(Object.keys(xnas.earlyCloses), ["2026-12-24", "2027-11-26"]);
  assert.equal(arcx.effectiveThrough, "2027-12-31");
  assert.equal(xnas.effectiveThrough, "2027-12-31");
  assert.equal(xnas.evidenceObservedOn, "2026-12-18");
  assert.deepEqual(xnas.sourceUrls, [
    "https://www.nasdaq.com/market-activity/stock-market-holiday-schedule",
    "https://www.nasdaq.com/holiday-trading-hours",
    "https://www.nasdaq.com/docs/2027-trading-calendar",
    "https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-77",
    "https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-79",
    "https://listingcenter.nasdaq.com/rulebook/nasdaq/rules/nasdaq-equity-1",
  ]);
});

test("the verified 2026-to-2027 boundary handles New Year's Eve and New Year's Day per venue", () => {
  const arcaNewYearsEveLate = evaluateVenueMarketSession("ARCX", at("2027-01-01T00:00:00.000Z"));
  const nasdaqNewYearsEveLate = evaluateVenueMarketSession("XNAS", at("2027-01-01T00:00:00.000Z"));
  const arcaHolidayOvernight = evaluateVenueMarketSession("ARCX", at("2027-01-01T02:00:00.000Z"));
  const nasdaqHolidayOvernight = evaluateVenueMarketSession("XNAS", at("2027-01-01T02:00:00.000Z"));
  const arcaHolidayCore = evaluateVenueMarketSession("ARCX", at("2027-01-01T14:30:00.000Z"));
  const nasdaqHolidayCore = evaluateVenueMarketSession("XNAS", at("2027-01-01T14:30:00.000Z"));
  const arcaFirstResume = evaluateVenueMarketSession("ARCX", at("2027-01-04T02:00:00.000Z"));
  const nasdaqFirstResume = evaluateVenueMarketSession("XNAS", at("2027-01-04T02:00:00.000Z"));
  const arca2028Boundary = evaluateVenueMarketSession("ARCX", at("2028-01-01T14:30:00.000Z"));
  const nasdaq2028Boundary = evaluateVenueMarketSession("XNAS", at("2028-01-01T14:30:00.000Z"));

  assert.equal(arcaNewYearsEveLate.session?.id, "late");
  assert.equal(nasdaqNewYearsEveLate.status, "unknown");
  assert.equal(nasdaqNewYearsEveLate.reason, "hours-unverified");
  assert.equal(arcaHolidayOvernight.status, "closed");
  assert.equal(nasdaqHolidayOvernight.status, "unknown");
  assert.equal(nasdaqHolidayOvernight.reason, "hours-unverified");
  assert.equal(arcaHolidayCore.status, "closed");
  assert.equal(nasdaqHolidayCore.status, "closed");
  assert.equal(arcaFirstResume.session?.kind, "overnight");
  assert.equal(nasdaqFirstResume.session?.kind, "overnight");
  assert.equal(arca2028Boundary.status, "unknown");
  assert.equal(arca2028Boundary.reason, "outside-effective-dates");
  assert.equal(nasdaq2028Boundary.status, "unknown");
  assert.equal(nasdaq2028Boundary.reason, "outside-effective-dates");
});

test("2027 holiday and early-close windows preserve Arca hours and fail closed for Nasdaq extras", () => {
  const arcaGoodFridayCore = evaluateVenueMarketSession("ARCX", at("2027-03-26T14:30:00.000Z"));
  const nasdaqGoodFridayCore = evaluateVenueMarketSession("XNAS", at("2027-03-26T14:30:00.000Z"));
  const arcaThanksgivingLate = evaluateVenueMarketSession("ARCX", at("2027-11-26T18:30:00.000Z"));
  const arcaThanksgivingAfterLate = evaluateVenueMarketSession("ARCX", at("2027-11-26T22:00:00.000Z"));
  const nasdaqThanksgivingLate = evaluateVenueMarketSession("XNAS", at("2027-11-26T18:30:00.000Z"));
  const nasdaqChristmasEveAfterClose = evaluateVenueMarketSession("XNAS", at("2027-12-24T22:00:00.000Z"));
  const arcaChristmasEveLate = evaluateVenueMarketSession("ARCX", at("2027-12-24T00:00:00.000Z"));
  const nasdaqChristmasEveLate = evaluateVenueMarketSession("XNAS", at("2027-12-24T00:00:00.000Z"));
  const arcaEveOvernight = evaluateVenueMarketSession("ARCX", at("2027-12-24T02:00:00.000Z"));
  const nasdaqEveOvernight = evaluateVenueMarketSession("XNAS", at("2027-12-24T02:00:00.000Z"));
  const nasdaqHolidayNight = evaluateVenueMarketSession("XNAS", at("2027-12-25T02:00:00.000Z"));
  assert.equal(arcaGoodFridayCore.status, "closed");
  assert.equal(nasdaqGoodFridayCore.status, "closed");
  assert.equal(arcaThanksgivingLate.session?.id, "late");
  assert.equal(arcaThanksgivingAfterLate.status, "closed");
  assert.equal(nasdaqThanksgivingLate.status, "unknown");
  assert.equal(nasdaqChristmasEveAfterClose.status, "unknown");
  assert.equal(arcaChristmasEveLate.session?.id, "late");
  assert.equal(nasdaqChristmasEveLate.status, "unknown");
  assert.equal(arcaEveOvernight.status, "closed");
  assert.equal(nasdaqEveOvernight.status, "unknown");
  assert.equal(nasdaqHolidayNight.status, "unknown");
});

test("2027 daylight-saving changes keep each venue's local session wall time", () => {
  const springXnasOpen = evaluateVenueMarketSession("XNAS", at("2027-03-15T13:30:00.000Z"));
  const autumnXnasOpen = evaluateVenueMarketSession("XNAS", at("2027-11-08T14:30:00.000Z"));
  const springArcaOpen = evaluateVenueMarketSession("ARCX", at("2027-03-15T13:30:00.000Z"));
  const autumnArcaOpen = evaluateVenueMarketSession("ARCX", at("2027-11-08T14:30:00.000Z"));
  const springBeforeXnasOpen = evaluateVenueMarketSession("XNAS", at("2027-03-15T13:29:00.000Z"));
  const autumnBeforeXnasOpen = evaluateVenueMarketSession("XNAS", at("2027-11-08T14:29:00.000Z"));
  assert.equal(springXnasOpen.session?.id, "us-trading");
  assert.equal(autumnXnasOpen.session?.id, "us-trading");
  assert.equal(springBeforeXnasOpen.session?.id, "global-overnight");
  assert.equal(autumnBeforeXnasOpen.session?.id, "global-overnight");
  assert.equal(springArcaOpen.session?.id, "core");
  assert.equal(autumnArcaOpen.session?.id, "core");
  assert.equal(springArcaOpen.session?.startsOn, "2027-03-15");
  assert.equal(autumnArcaOpen.session?.startsOn, "2027-11-08");
  assert.equal(springXnasOpen.timeZone, "America/New_York");
  assert.equal(autumnXnasOpen.timeZone, "America/New_York");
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

test("NYSE Arca distinguishes regular windows, the scheduled pause, and weekend closure", () => {
  const overnight = evaluateVenueMarketSession("ARCX", at("2026-12-07T02:00:00.000Z"));
  const early = evaluateVenueMarketSession("ARCX", at("2026-12-07T09:00:00.000Z"));
  const core = evaluateVenueMarketSession("ARCX", at("2026-12-07T14:30:00.000Z"));
  const late = evaluateVenueMarketSession("ARCX", at("2026-12-07T21:30:00.000Z"));
  const closedGap = evaluateVenueMarketSession("ARCX", at("2026-12-08T01:00:00.000Z"));
  const fridayNight = evaluateVenueMarketSession("ARCX", at("2026-12-12T02:00:00.000Z"));
  assert.equal(overnight.session?.kind, "overnight");
  assert.equal(early.session?.id, "early");
  assert.equal(core.session?.id, "core");
  assert.equal(late.session?.id, "late");
  assert.equal(closedGap.status, "maintenance");
  assert.equal(closedGap.session?.id, "daily-trading-pause");
  assert.equal(fridayNight.status, "closed");
});

test("both expanded overnight schedules start on December 6 from their own venue evidence", () => {
  const beforeLaunch = evaluateVenueMarketSession("ARCX", at("2026-11-16T02:00:00.000Z"));
  const nasdaqBeforeLaunch = evaluateVenueMarketSession("XNAS", at("2026-11-16T02:00:00.000Z"));
  const firstOvernight = evaluateVenueMarketSession("ARCX", at("2026-12-07T02:00:00.000Z"));
  const nasdaqFirstOvernight = evaluateVenueMarketSession("XNAS", at("2026-12-07T02:00:00.000Z"));
  assert.equal(beforeLaunch.status, "unknown");
  assert.equal(beforeLaunch.reason, "outside-effective-dates");
  assert.equal(beforeLaunch.calendarId, "nyse-arca-equities-us-verified-2026-2027");
  assert.equal(nasdaqBeforeLaunch.status, "unknown");
  assert.equal(nasdaqBeforeLaunch.reason, "outside-effective-dates");
  assert.equal(nasdaqBeforeLaunch.calendarId, "nasdaq-stock-market-us-verified-2026-2027");
  assert.equal(firstOvernight.status, "open");
  assert.equal(firstOvernight.calendarId, "nyse-arca-equities-us-verified-2026-2027");
  assert.equal(firstOvernight.session?.startsOn, "2026-12-06");
  assert.equal(nasdaqFirstOvernight.status, "open");
  assert.equal(nasdaqFirstOvernight.calendarId, "nasdaq-stock-market-us-verified-2026-2027");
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

test("Nasdaq GTS preserves its distinct sessions and scheduled pause", () => {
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
  assert.equal(closedGap.status, "maintenance");
  assert.equal(closedGap.session?.id, "daily-trading-pause");
  assert.equal(night.session?.kind, "overnight");
});

test("Nasdaq's 23/5 week closes Friday at 20:00 ET and resumes Sunday at 21:00 ET", () => {
  const fixtures = [
    { at: "2026-12-12T00:59:00.000Z", status: "open", sessionId: "global-evening" },
    { at: "2026-12-12T01:00:00.000Z", status: "closed", sessionId: null },
    { at: "2026-12-12T02:00:00.000Z", status: "closed", sessionId: null },
    { at: "2026-12-13T01:59:00.000Z", status: "closed", sessionId: null },
    { at: "2026-12-14T01:59:00.000Z", status: "closed", sessionId: null },
    { at: "2026-12-14T02:00:00.000Z", status: "open", sessionId: "global-overnight", startsOn: "2026-12-13" },
  ];
  for (const fixture of fixtures) {
    const result = evaluateVenueMarketSession("XNAS", at(fixture.at));
    assert.equal(result.status, fixture.status, fixture.at);
    assert.equal(result.session?.id ?? null, fixture.sessionId, fixture.at);
    if (fixture.startsOn) assert.equal(result.session?.startsOn, fixture.startsOn);
  }
});

test("Nasdaq Christmas 2026 applies only the published close and restart boundaries", () => {
  const fixtures = [
    ["2026-12-24T17:59:59.999Z", "open", "us-trading"],
    ["2026-12-24T18:00:00.000Z", "unknown", null],
    ["2026-12-24T20:59:59.999Z", "unknown", null],
    ["2026-12-24T21:00:00.000Z", "open", "global-evening"],
    ["2026-12-24T21:59:59.999Z", "open", "global-evening"],
    ["2026-12-24T22:00:00.000Z", "closed", null],
    ["2026-12-25T02:00:00.000Z", "closed", null],
    ["2026-12-25T15:00:00.000Z", "closed", null],
    ["2026-12-25T22:00:00.000Z", "closed", null],
    ["2026-12-28T01:59:59.999Z", "closed", null],
    ["2026-12-28T02:00:00.000Z", "open", "global-overnight"],
  ];
  for (const [instant, status, sessionId] of fixtures) {
    const result = evaluateVenueMarketSession("XNAS", at(instant));
    assert.equal(result.status, status, instant);
    assert.equal(result.session?.id ?? null, sessionId, instant);
    assert.equal(result.reason, status === "unknown" ? "hours-unverified" : undefined, instant);
    assert.ok(result.sourceUrls.includes("https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-79"));
  }
});

test("the engine can report a maintenance interval when a calendar provides one", () => {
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
  const overnightRestart = evaluateVenueMarketSession("ARCX", at("2026-12-08T02:00:00.000Z"));
  assert.equal(overnightRestart.session?.kind, "overnight");
});

test("the normal exchange pause begins at 20:00 ET, ends at 21:00, and follows DST", () => {
  for (const venue of ["ARCX", "XNAS"]) {
    for (const [before, atStart, atLast, atEnd] of [
      ["2026-12-15T00:59:59Z", "2026-12-15T01:00:00Z", "2026-12-15T01:59:59Z", "2026-12-15T02:00:00Z"],
      ["2027-06-14T23:59:59Z", "2027-06-15T00:00:00Z", "2027-06-15T00:59:59Z", "2027-06-15T01:00:00Z"],
    ]) {
      assert.equal(evaluateVenueMarketSession(venue, at(before)).status, "open");
      for (const clock of [atStart, atLast]) {
        const result = evaluateVenueMarketSession(venue, at(clock));
        assert.equal(result.status, "maintenance");
        assert.equal(result.session?.kind, "maintenance");
        assert.equal(result.session?.id, "daily-trading-pause");
      }
      assert.equal(evaluateVenueMarketSession(venue, at(atEnd)).session?.kind, "overnight");
    }
  }
});

test("does not extrapolate a normal weekday pause to a holiday, early close, or Friday shutdown", () => {
  for (const venue of ["ARCX", "XNAS"]) {
    assert.equal(evaluateVenueMarketSession(venue, at("2026-12-12T01:30:00Z")).status, "closed");
    for (const clock of ["2026-12-25T01:30:00Z", "2027-01-01T01:30:00Z", "2027-01-19T01:30:00Z"]) {
      assert.notEqual(evaluateVenueMarketSession(venue, at(clock)).status, "maintenance");
    }
  }
});
