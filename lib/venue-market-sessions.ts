export type VenueSessionKind = "regular" | "extended" | "overnight" | "maintenance";
export type VenueSessionStatus = "open" | "closed" | "maintenance" | "unknown";

type WeeklySession = {
  id: string;
  label: string;
  kind: VenueSessionKind;
  start: string;
  end: string;
  startDays: readonly number[];
};

type Holiday = { name: string };
type EarlyClose = {
  endBySessionId: Readonly<Record<string, string>>;
  unknownRemainderFrom?: string;
};

export type VenueMarketSessionCalendar = {
  calendarId: string;
  venueId: string;
  name: string;
  timeZone: string;
  effectiveFrom: string;
  effectiveThrough: string;
  evidenceObservedOn: string;
  sourceUrls: readonly string[];
  weeklySessions: readonly WeeklySession[];
  holidays: Readonly<Record<string, Holiday>>;
  earlyCloses: Readonly<Record<string, EarlyClose>>;
  overnightEndingOnHoliday: "closed" | "unknown";
  sessionOnHoliday: Readonly<Partial<Record<VenueSessionKind, "closed" | "unknown" | "open">>>;
};

export type VenueSessionEvaluation = {
  calendarId: string | null;
  venueId: string | null;
  status: VenueSessionStatus;
  evaluatedAt: string;
  timeZone: string | null;
  sourceUrls: readonly string[];
  session: null | {
    id: string;
    label: string;
    kind: VenueSessionKind;
    startsOn: string;
    endsOn: string;
  };
  reason?: "unsupported-venue" | "outside-effective-dates" | "hours-unverified";
};

const NYSE_HOLIDAYS_2026: Readonly<Record<string, Holiday>> = {
  "2026-01-01": { name: "New Year's Day" },
  "2026-01-19": { name: "Martin Luther King, Jr. Day" },
  "2026-02-16": { name: "Washington's Birthday" },
  "2026-04-03": { name: "Good Friday" },
  "2026-05-25": { name: "Memorial Day" },
  "2026-06-19": { name: "Juneteenth National Independence Day" },
  "2026-07-03": { name: "Independence Day observed" },
  "2026-09-07": { name: "Labor Day" },
  "2026-11-26": { name: "Thanksgiving Day" },
  "2026-12-25": { name: "Christmas Day" },
};

const NASDAQ_HOLIDAYS_2026: Readonly<Record<string, Holiday>> = {
  "2026-01-01": { name: "New Year's Day" },
  "2026-01-19": { name: "Martin Luther King, Jr. Day" },
  "2026-02-16": { name: "Presidents Day" },
  "2026-04-03": { name: "Good Friday" },
  "2026-05-25": { name: "Memorial Day" },
  "2026-06-19": { name: "Juneteenth" },
  "2026-07-03": { name: "Independence Day observed" },
  "2026-09-07": { name: "Labor Day" },
  "2026-11-26": { name: "Thanksgiving Day" },
  "2026-12-25": { name: "Christmas Day" },
};

const NYSE_ARCA_2026_EARLY_CLOSES: Readonly<Record<string, EarlyClose>> = {
  "2026-11-27": { endBySessionId: { "core": "13:00", "late": "17:00" } },
  "2026-12-24": { endBySessionId: { "core": "13:00", "late": "17:00" } },
};

const NASDAQ_2026_EARLY_CLOSES: Readonly<Record<string, EarlyClose>> = {
  "2026-11-27": { endBySessionId: { "us-trading": "13:00" }, unknownRemainderFrom: "13:00" },
  "2026-12-24": { endBySessionId: { "us-trading": "13:00" }, unknownRemainderFrom: "13:00" },
};

const NYSE_ARCA_SOURCE = "https://www.nyse.com/trade/hours-calendars";
const NASDAQ_SOURCE = "https://www.nasdaq.com/market-activity/stock-market-holiday-schedule";
const NASDAQ_HOLIDAY_ALERT_SOURCE = "https://www.nasdaq.com/holiday-trading-hours";

export const SUPPORTED_MARKET_SESSION_CALENDARS: readonly VenueMarketSessionCalendar[] = [
  {
    calendarId: "nyse-arca-equities-us-2026",
    venueId: "ARCX",
    name: "NYSE Arca Equities",
    timeZone: "America/New_York",
    effectiveFrom: "2026-01-01",
    effectiveThrough: "2026-12-31",
    evidenceObservedOn: "2026-12-11",
    sourceUrls: [NYSE_ARCA_SOURCE],
    weeklySessions: [
      { id: "overnight", label: "Overnight", kind: "overnight", start: "21:00", end: "04:00", startDays: [0, 1, 2, 3, 4] },
      { id: "early", label: "Early trading", kind: "extended", start: "04:00", end: "09:30", startDays: [1, 2, 3, 4, 5] },
      { id: "core", label: "Core trading", kind: "regular", start: "09:30", end: "16:00", startDays: [1, 2, 3, 4, 5] },
      { id: "late", label: "Late trading", kind: "extended", start: "16:00", end: "20:00", startDays: [1, 2, 3, 4, 5] },
    ],
    holidays: NYSE_HOLIDAYS_2026,
    earlyCloses: NYSE_ARCA_2026_EARLY_CLOSES,
    overnightEndingOnHoliday: "closed",
    sessionOnHoliday: { regular: "closed", extended: "closed", overnight: "open", maintenance: "closed" },
  },
  {
    calendarId: "nasdaq-stock-market-us-2026",
    venueId: "XNAS",
    name: "Nasdaq Stock Market",
    timeZone: "America/New_York",
    effectiveFrom: "2026-01-01",
    effectiveThrough: "2026-12-31",
    evidenceObservedOn: "2026-12-11",
    sourceUrls: [NASDAQ_SOURCE, NASDAQ_HOLIDAY_ALERT_SOURCE],
    weeklySessions: [
      { id: "global-overnight", label: "Global trading session", kind: "overnight", start: "21:00", end: "09:30", startDays: [0, 1, 2, 3, 4] },
      { id: "us-trading", label: "U.S. trading session", kind: "regular", start: "09:30", end: "16:00", startDays: [1, 2, 3, 4, 5] },
      { id: "global-evening", label: "Global trading session", kind: "extended", start: "16:00", end: "20:00", startDays: [1, 2, 3, 4, 5] },
    ],
    holidays: NASDAQ_HOLIDAYS_2026,
    earlyCloses: NASDAQ_2026_EARLY_CLOSES,
    overnightEndingOnHoliday: "unknown",
    sessionOnHoliday: { regular: "closed", extended: "unknown", overnight: "unknown", maintenance: "unknown" },
  },
];

const calendarByVenue = new Map(SUPPORTED_MARKET_SESSION_CALENDARS.map(calendar => [calendar.venueId, calendar]));
const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function localParts(at: Date, timeZone: string) {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    partsFormatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(at).map(part => [part.type, part.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function minuteOfDay(time: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) throw new Error(`Invalid market session time: ${time}`);
  const hours = Number(match[1]), minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) throw new Error(`Invalid market session time: ${time}`);
  return hours * 60 + minutes;
}

function addCalendarDays(date: string, amount: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + amount));
  return value.toISOString().slice(0, 10);
}

function withinEffectiveDates(calendar: VenueMarketSessionCalendar, date: string): boolean {
  return date >= calendar.effectiveFrom && date <= calendar.effectiveThrough;
}

function resultBase(calendar: VenueMarketSessionCalendar | null, at: Date): VenueSessionEvaluation {
  return {
    calendarId: calendar?.calendarId ?? null,
    venueId: calendar?.venueId ?? null,
    status: "unknown",
    evaluatedAt: Number.isFinite(at.getTime()) ? at.toISOString() : "invalid-date",
    timeZone: calendar?.timeZone ?? null,
    sourceUrls: calendar?.sourceUrls ?? [],
    session: null,
  };
}

function weekdayForDate(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
}

function sessionMatches(session: WeeklySession, date: string, minute: number) {
  const start = minuteOfDay(session.start), end = minuteOfDay(session.end);
  if (start === end) throw new Error(`Market session ${session.id} has a zero-length window.`);
  const overnight = end < start;
  const startsOn = overnight && minute < end ? addCalendarDays(date, -1) : date;
  const weekday = weekdayForDate(startsOn);
  if (!session.startDays.includes(weekday)) return null;
  if (overnight ? minute < end || minute >= start : minute >= start && minute < end) {
    return { startsOn, endsOn: overnight ? addCalendarDays(startsOn, 1) : startsOn };
  }
  return null;
}

function statusForHoliday(calendar: VenueMarketSessionCalendar, kind: VenueSessionKind): VenueSessionStatus {
  return calendar.sessionOnHoliday[kind] ?? "unknown";
}

export function evaluateCalendarSession(calendar: VenueMarketSessionCalendar, at: Date): VenueSessionEvaluation {
  const base = resultBase(calendar, at);
  if (!Number.isFinite(at.getTime())) return { ...base, reason: "outside-effective-dates" };

  const local = localParts(at, calendar.timeZone);
  if (!withinEffectiveDates(calendar, local.date)) return { ...base, reason: "outside-effective-dates" };

  for (const session of calendar.weeklySessions) {
    const range = sessionMatches(session, local.date, local.minute);
    if (!range) continue;
    if (!withinEffectiveDates(calendar, range.startsOn) || !withinEffectiveDates(calendar, range.endsOn)) {
      return { ...base, reason: "outside-effective-dates" };
    }

    const startHoliday = calendar.holidays[range.startsOn];
    const endHoliday = session.kind === "overnight" ? calendar.holidays[range.endsOn] : undefined;
    let specialStatus: VenueSessionStatus | null = null;

    if (endHoliday) specialStatus = calendar.overnightEndingOnHoliday;
    else if (startHoliday) specialStatus = statusForHoliday(calendar, session.kind);

    const earlyClose = calendar.earlyCloses[range.startsOn];
    const endMinute = earlyClose?.endBySessionId[session.id]
      ? minuteOfDay(earlyClose.endBySessionId[session.id])
      : minuteOfDay(session.end);
    const startMinute = minuteOfDay(session.start);
    const activeByEarlyClose = startMinute < endMinute
      ? local.minute >= startMinute && local.minute < endMinute
      : local.minute >= startMinute || local.minute < endMinute;

    if (specialStatus === "closed") continue;
    if (specialStatus === "unknown") return { ...base, reason: "hours-unverified" };
    if (earlyClose?.unknownRemainderFrom && local.minute >= minuteOfDay(earlyClose.unknownRemainderFrom) && session.kind !== "regular") {
      return { ...base, reason: "hours-unverified" };
    }
    if (!activeByEarlyClose) continue;

    return {
      ...base,
      status: session.kind === "maintenance" ? "maintenance" : "open",
      session: { id: session.id, label: session.label, kind: session.kind, startsOn: range.startsOn, endsOn: range.endsOn },
    };
  }

  if (calendar.holidays[local.date]) {
    const coreStart = minuteOfDay("09:30"), coreEnd = minuteOfDay("16:00");
    const coreEarlyClose = calendar.earlyCloses[local.date]?.endBySessionId.core
      ?? calendar.earlyCloses[local.date]?.endBySessionId["us-trading"];
    const close = coreEarlyClose ? minuteOfDay(coreEarlyClose) : coreEnd;
    const coreIsPublishedClosed = local.minute >= coreStart && local.minute < close;
    if (coreIsPublishedClosed) return { ...base, status: "closed" };
    const status = calendar.sessionOnHoliday.extended ?? "unknown";
    return status === "closed" ? { ...base, status: "closed" } : { ...base, reason: "hours-unverified" };
  }

  const earlyClose = calendar.earlyCloses[local.date];
  if (earlyClose?.unknownRemainderFrom && local.minute >= minuteOfDay(earlyClose.unknownRemainderFrom)) {
    return { ...base, reason: "hours-unverified" };
  }

  return { ...base, status: "closed" };
}

export function evaluateVenueMarketSession(venueId: string, at: Date): VenueSessionEvaluation {
  const calendar = calendarByVenue.get(venueId) ?? null;
  if (!calendar) return { ...resultBase(null, at), reason: "unsupported-venue" };
  return evaluateCalendarSession(calendar, at);
}

export function getVenueMarketSessionCalendar(venueId: string): VenueMarketSessionCalendar | null {
  return calendarByVenue.get(venueId) ?? null;
}
