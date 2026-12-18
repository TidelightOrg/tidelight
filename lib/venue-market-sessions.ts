export type VenueSessionKind = "regular" | "extended" | "overnight" | "maintenance";
export type VenueSessionStatus = "open" | "closed" | "maintenance" | "unknown";

type WeeklySession = {
  id: string;
  label: string;
  kind: VenueSessionKind;
  start: string;
  end: string;
  startDays: readonly number[];
  ordinaryTransitionOnly?: boolean;
};

type Holiday = { name: string };
type VerifiedClosure = { startsAt: string; endsAt: string };
type EarlyClose = {
  startBySessionId?: Readonly<Record<string, string>>;
  endBySessionId: Readonly<Record<string, string>>;
  unknownRemainderFrom?: string;
  unknownRemainderUntil?: string;
  verifiedSessionIds?: readonly string[];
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
  unknownSessionBeforeHolidayKinds?: readonly VenueSessionKind[];
  verifiedClosures?: readonly VerifiedClosure[];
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

const NYSE_ARCA_POSTLAUNCH_HOLIDAYS: Readonly<Record<string, Holiday>> = {
  "2026-12-25": { name: "Christmas Day" },
  "2027-01-01": { name: "New Year's Day" },
  "2027-01-18": { name: "Martin Luther King Jr. Day" },
  "2027-02-15": { name: "Washington's Birthday" },
  "2027-03-26": { name: "Good Friday" },
  "2027-05-31": { name: "Memorial Day" },
  "2027-06-18": { name: "Juneteenth (observed)" },
  "2027-07-05": { name: "Independence Day (observed)" },
  "2027-09-06": { name: "Labor Day" },
  "2027-11-25": { name: "Thanksgiving Day" },
  "2027-12-24": { name: "Christmas Day (observed)" },
};

const NYSE_ARCA_POSTLAUNCH_EARLY_CLOSES: Readonly<Record<string, EarlyClose>> = {
  "2026-12-24": { startBySessionId: { "late": "13:00" }, endBySessionId: { "core": "13:00", "late": "17:00" } },
  "2027-11-26": { startBySessionId: { "late": "13:00" }, endBySessionId: { "core": "13:00", "late": "17:00" } },
};

const NASDAQ_POSTLAUNCH_HOLIDAYS: Readonly<Record<string, Holiday>> = {
  "2026-12-25": { name: "Christmas Day" },
  "2027-01-01": { name: "New Year's Day" },
  "2027-01-18": { name: "Martin Luther King Jr. Day" },
  "2027-02-15": { name: "Presidents Day" },
  "2027-03-26": { name: "Good Friday" },
  "2027-05-31": { name: "Memorial Day" },
  "2027-06-18": { name: "Juneteenth" },
  "2027-07-05": { name: "Independence Day (observed)" },
  "2027-09-06": { name: "Labor Day" },
  "2027-11-25": { name: "Thanksgiving Day" },
  "2027-12-24": { name: "Christmas Eve" },
};

const NASDAQ_POSTLAUNCH_EARLY_CLOSES: Readonly<Record<string, EarlyClose>> = {
  "2026-12-24": {
    endBySessionId: { "us-trading": "13:00", "global-evening": "17:00" },
    unknownRemainderFrom: "13:00",
    unknownRemainderUntil: "16:00",
    // Equity 1 gives the normal 16:00 business-day start; the dated alert gives the 17:00 cutoff.
    // This confirms the overlap, not a 13:00 handoff or the earliest holiday extended trading.
    verifiedSessionIds: ["global-evening"],
  },
  "2027-11-26": { endBySessionId: { "us-trading": "13:00" }, unknownRemainderFrom: "13:00" },
};

const NYSE_ARCA_SOURCE = "https://www.nyse.com/trade/hours-calendars";
const NYSE_ARCA_LAUNCH_SOURCE = "https://www.nyse.com/trade/equities/extended-hours-trading";
const NYSE_ARCA_EXTENDED_HOURS_FAQ = "https://www.nyse.com/publicdocs/nyse/NYSE_Extended_Hours_Trading_FAQ.pdf";
const NYSE_ARCA_REGULATORY_MEMO = "https://www.nyse.com/publicdocs/nyse/markets/nyse-arca/rule-interpretations/2026/Extended_Hours_Trading_(Arca_Equities)_(11.10.2026).pdf";
const NASDAQ_SOURCE = "https://www.nasdaq.com/market-activity/stock-market-holiday-schedule";
const NASDAQ_HOLIDAY_ALERT_SOURCE = "https://www.nasdaq.com/holiday-trading-hours";
const NASDAQ_2027_CALENDAR_SOURCE = "https://www.nasdaq.com/docs/2027-trading-calendar";
const NASDAQ_LAUNCH_SOURCE = "https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-77";
const NASDAQ_CHRISTMAS_2026_SOURCE = "https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-79";
const NASDAQ_EQUITY_HOURS_SOURCE = "https://listingcenter.nasdaq.com/rulebook/nasdaq/rules/nasdaq-equity-1";

export const VENUE_SESSION_SOURCE_RECORDS = [
  { id: "nyse-hours-calendars", url: NYSE_ARCA_SOURCE, label: "NYSE Holidays & Trading Hours" },
  { id: "nyse-arca-extended-hours", url: NYSE_ARCA_LAUNCH_SOURCE, label: "NYSE Arca Extended-Hours Trading" },
  { id: "nyse-arca-extended-hours-faq", url: NYSE_ARCA_EXTENDED_HOURS_FAQ, label: "NYSE Arca Extended-Hours FAQ" },
  { id: "nyse-arca-regulatory-interpretation", url: NYSE_ARCA_REGULATORY_MEMO, label: "NYSE Arca Regulatory Interpretation" },
  { id: "nasdaq-trading-schedule", url: NASDAQ_SOURCE, label: "Nasdaq Trading Schedule" },
  { id: "nasdaq-holiday-hours", url: NASDAQ_HOLIDAY_ALERT_SOURCE, label: "Nasdaq U.S. Holiday & Trading Hours" },
  { id: "nasdaq-2027-calendar", url: NASDAQ_2027_CALENDAR_SOURCE, label: "Nasdaq 2027 Trading Calendar" },
  { id: "nasdaq-launch-alert", url: NASDAQ_LAUNCH_SOURCE, label: "Nasdaq 23/5 Launch Alert" },
  { id: "nasdaq-christmas-2026-alert", url: NASDAQ_CHRISTMAS_2026_SOURCE, label: "Nasdaq Christmas 2026 Equity Hours Alert" },
  { id: "nasdaq-equity-hours-rule", url: NASDAQ_EQUITY_HOURS_SOURCE, label: "Nasdaq Equity 1 Trading Hours Rule" },
] as const;

export function labelVenueSessionSources(sourceUrls: readonly string[]) {
  let fallbackIndex = 0;
  return sourceUrls.map((url) => {
    const known = VENUE_SESSION_SOURCE_RECORDS.find((source) => source.url === url);
    const label = known?.label ?? `Additional venue-session source ${++fallbackIndex}`;
    return {
      id: known?.id ?? `additional-venue-session-source-${fallbackIndex}`,
      url,
      label,
      accessibleName: `${label}, opens in a new tab`,
    };
  });
}

const US_EXPANDED_TRADING_PAUSE: WeeklySession = {
  id: "daily-trading-pause", label: "Scheduled trading pause", kind: "maintenance",
  start: "20:00", end: "21:00", startDays: [1, 2, 3, 4], ordinaryTransitionOnly: true,
};

export const SUPPORTED_MARKET_SESSION_CALENDARS: readonly VenueMarketSessionCalendar[] = [
  {
    calendarId: "nyse-arca-equities-us-verified-2026-2027",
    venueId: "ARCX",
    name: "NYSE Arca Equities",
    timeZone: "America/New_York",
    effectiveFrom: "2026-12-06",
    effectiveThrough: "2027-12-31",
    evidenceObservedOn: "2026-12-14",
    sourceUrls: [NYSE_ARCA_SOURCE, NYSE_ARCA_LAUNCH_SOURCE, NYSE_ARCA_EXTENDED_HOURS_FAQ, NYSE_ARCA_REGULATORY_MEMO],
    weeklySessions: [
      { id: "overnight", label: "Overnight", kind: "overnight", start: "21:00", end: "04:00", startDays: [0, 1, 2, 3, 4] },
      { id: "early", label: "Early trading", kind: "extended", start: "04:00", end: "09:30", startDays: [1, 2, 3, 4, 5] },
      { id: "core", label: "Core trading", kind: "regular", start: "09:30", end: "16:00", startDays: [1, 2, 3, 4, 5] },
      { id: "late", label: "Late trading", kind: "extended", start: "16:00", end: "20:00", startDays: [1, 2, 3, 4, 5] },
      US_EXPANDED_TRADING_PAUSE,
    ],
    holidays: NYSE_ARCA_POSTLAUNCH_HOLIDAYS,
    earlyCloses: NYSE_ARCA_POSTLAUNCH_EARLY_CLOSES,
    overnightEndingOnHoliday: "closed",
    sessionOnHoliday: { regular: "closed", extended: "closed", overnight: "open", maintenance: "closed" },
  },
  {
    calendarId: "nasdaq-stock-market-us-verified-2026-2027",
    venueId: "XNAS",
    name: "Nasdaq Stock Market",
    timeZone: "America/New_York",
    effectiveFrom: "2026-12-06",
    effectiveThrough: "2027-12-31",
    evidenceObservedOn: "2026-12-18",
    sourceUrls: [NASDAQ_SOURCE, NASDAQ_HOLIDAY_ALERT_SOURCE, NASDAQ_2027_CALENDAR_SOURCE, NASDAQ_LAUNCH_SOURCE, NASDAQ_CHRISTMAS_2026_SOURCE, NASDAQ_EQUITY_HOURS_SOURCE],
    // Alert 2026-79: extended close Thursday at 17:00 ET; equities resume Sunday at 21:00 ET.
    verifiedClosures: [{ startsAt: "2026-12-24T22:00:00.000Z", endsAt: "2026-12-28T02:00:00.000Z" }],
    weeklySessions: [
      { id: "global-overnight", label: "Global trading session", kind: "overnight", start: "21:00", end: "09:30", startDays: [0, 1, 2, 3, 4] },
      { id: "us-trading", label: "U.S. trading session", kind: "regular", start: "09:30", end: "16:00", startDays: [1, 2, 3, 4, 5] },
      { id: "global-evening", label: "Global trading session", kind: "extended", start: "16:00", end: "20:00", startDays: [1, 2, 3, 4, 5] },
      US_EXPANDED_TRADING_PAUSE,
    ],
    holidays: NASDAQ_POSTLAUNCH_HOLIDAYS,
    earlyCloses: NASDAQ_POSTLAUNCH_EARLY_CLOSES,
    overnightEndingOnHoliday: "unknown",
    sessionOnHoliday: { regular: "closed", extended: "unknown", overnight: "unknown", maintenance: "unknown" },
    unknownSessionBeforeHolidayKinds: ["extended"],
  },
];

const calendarsByVenue = SUPPORTED_MARKET_SESSION_CALENDARS.reduce((calendars, calendar) => {
  const venueCalendars = calendars.get(calendar.venueId) ?? [];
  calendars.set(calendar.venueId, [...venueCalendars, calendar]);
  return calendars;
}, new Map<string, VenueMarketSessionCalendar[]>());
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

function sessionMatches(calendar: VenueMarketSessionCalendar, session: WeeklySession, date: string, minute: number) {
  const scheduledStart = minuteOfDay(session.start), scheduledEnd = minuteOfDay(session.end);
  if (scheduledStart === scheduledEnd) throw new Error(`Market session ${session.id} has a zero-length window.`);
  const overnight = scheduledEnd < scheduledStart;
  const startsOn = overnight && minute < scheduledEnd ? addCalendarDays(date, -1) : date;
  const weekday = weekdayForDate(startsOn);
  if (!session.startDays.includes(weekday)) return null;
  const earlyClose = calendar.earlyCloses[startsOn];
  const start = earlyClose?.startBySessionId?.[session.id]
    ? minuteOfDay(earlyClose.startBySessionId[session.id])
    : scheduledStart;
  const end = earlyClose?.endBySessionId[session.id]
    ? minuteOfDay(earlyClose.endBySessionId[session.id])
    : scheduledEnd;
  if (end < start ? minute < end || minute >= start : minute >= start && minute < end) {
    return { startsOn, endsOn: overnight ? addCalendarDays(startsOn, 1) : startsOn };
  }
  return null;
}

function calendarForVenueDate(venueId: string, date: string): VenueMarketSessionCalendar | null {
  const calendars = calendarsByVenue.get(venueId);
  if (!calendars?.length) return null;
  return calendars.find(calendar => withinEffectiveDates(calendar, date))
    ?? (date < calendars[0].effectiveFrom ? calendars[0] : calendars[calendars.length - 1]);
}

function statusForHoliday(calendar: VenueMarketSessionCalendar, kind: VenueSessionKind): VenueSessionStatus {
  return calendar.sessionOnHoliday[kind] ?? "unknown";
}

function isUnverifiedEarlyCloseWindow(earlyClose: EarlyClose | undefined, minute: number): boolean {
  return !!earlyClose?.unknownRemainderFrom
    && minute >= minuteOfDay(earlyClose.unknownRemainderFrom)
    && (!earlyClose.unknownRemainderUntil || minute < minuteOfDay(earlyClose.unknownRemainderUntil));
}

export function evaluateCalendarSession(calendar: VenueMarketSessionCalendar, at: Date): VenueSessionEvaluation {
  const base = resultBase(calendar, at);
  if (!Number.isFinite(at.getTime())) return { ...base, reason: "outside-effective-dates" };

  const local = localParts(at, calendar.timeZone);
  if (!withinEffectiveDates(calendar, local.date)) return { ...base, reason: "outside-effective-dates" };

  const asOf = at.getTime();
  if (calendar.verifiedClosures?.some(({ startsAt, endsAt }) => asOf >= Date.parse(startsAt) && asOf < Date.parse(endsAt))) {
    return { ...base, status: "closed" };
  }

  for (const session of calendar.weeklySessions) {
    const range = sessionMatches(calendar, session, local.date, local.minute);
    if (!range) continue;
    if (!withinEffectiveDates(calendar, range.startsOn) || !withinEffectiveDates(calendar, range.endsOn)) {
      return { ...base, reason: "outside-effective-dates" };
    }

    const startHoliday = calendar.holidays[range.startsOn];
    const endHoliday = session.kind === "overnight" ? calendar.holidays[range.endsOn] : undefined;
    const upcomingDate = addCalendarDays(range.startsOn, 1);
    const nextDayHoliday = calendar.holidays[upcomingDate];
    const earlyClose = calendar.earlyCloses[range.startsOn];
    if (session.ordinaryTransitionOnly && (startHoliday || nextDayHoliday || earlyClose || !withinEffectiveDates(calendar, upcomingDate))) continue;
    let specialStatus: VenueSessionStatus | null = null;

    if (nextDayHoliday && calendar.unknownSessionBeforeHolidayKinds?.includes(session.kind)
      && !earlyClose?.verifiedSessionIds?.includes(session.id)) {
      return { ...base, reason: "hours-unverified" };
    }
    if (endHoliday) specialStatus = calendar.overnightEndingOnHoliday;
    else if (startHoliday) specialStatus = statusForHoliday(calendar, session.kind);

    if (specialStatus === "closed") continue;
    if (specialStatus === "unknown") return { ...base, reason: "hours-unverified" };
    if (session.kind !== "regular" && isUnverifiedEarlyCloseWindow(earlyClose, local.minute)) {
      return { ...base, reason: "hours-unverified" };
    }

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
  if (isUnverifiedEarlyCloseWindow(earlyClose, local.minute)) {
    return { ...base, reason: "hours-unverified" };
  }

  return { ...base, status: "closed" };
}

export function evaluateVenueMarketSession(venueId: string, at: Date): VenueSessionEvaluation {
  const calendars = calendarsByVenue.get(venueId);
  const calendar = calendars?.at(-1) ?? null;
  if (!calendar) return { ...resultBase(null, at), reason: "unsupported-venue" };
  if (!Number.isFinite(at.getTime())) return evaluateCalendarSession(calendar, at);
  const local = localParts(at, calendar.timeZone);
  const effectiveCalendar = calendarForVenueDate(venueId, local.date) ?? calendar;
  return evaluateCalendarSession(effectiveCalendar, at);
}

export function getVenueMarketSessionCalendar(venueId: string, at?: Date): VenueMarketSessionCalendar | null {
  const calendars = calendarsByVenue.get(venueId);
  if (!calendars?.length) return null;
  if (!at || !Number.isFinite(at.getTime())) return calendars.at(-1) ?? null;
  const local = localParts(at, calendars[0].timeZone);
  return calendarForVenueDate(venueId, local.date);
}
