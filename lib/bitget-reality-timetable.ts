export const REALITY_TEMPLATE_SOURCE = "https://www.bitget.com/docs/catalog/reality/market-data";

const windowLabels = {
  pre_market: "Pre-market",
  regular: "Regular hours",
  after_hours: "After-hours",
  overnight: "Overnight",
};

type WindowRow = { state: string; timeZone: string; startTime: string; endTime: string };
type Timetable = { market: string; daylightType: string | null; schedule: WindowRow[] };
type BitgetTemplate = { label: string; periods: (WindowRow & { label: string })[] };

function validTime(value: string) {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function realityTimetable(template: Timetable | null | undefined, status: string | undefined): BitgetTemplate {
  const missing = { label: "Timetable unavailable", periods: [] };
  if (status !== "available") return status === "empty" ? { ...missing, label: "No published timetable" } : missing;
  if (!template || template.market !== "US" || !Array.isArray(template.schedule) || !template.schedule.length) return missing;
  const invalid = { ...missing, label: "Timetable unverified" };
  if (template.daylightType !== "standard" && template.daylightType !== "dst") return invalid;
  const periods: BitgetTemplate["periods"] = [];
  const ranges: [string, string][] = [];
  for (const row of template.schedule) {
    if (!row || typeof row.state !== "string" || !Object.hasOwn(windowLabels, row.state)
      || periods.some(previous => previous.state === row.state)
      || (row.timeZone !== "ET" && row.timeZone !== "America/New_York")
      || !validTime(row.startTime) || !validTime(row.endTime) || row.startTime === row.endTime
      || (row.state === "overnight" ? row.startTime < row.endTime : row.startTime > row.endTime)) return invalid;
    const spans: [string, string][] = row.startTime > row.endTime
      ? [[row.startTime, "24:00"], ["00:00", row.endTime]] : [[row.startTime, row.endTime]];
    if (spans.some(([start, end]) => ranges.some(([left, right]) => start < right && left < end))) return invalid;
    ranges.push(...spans);
    periods.push({ ...row, label: windowLabels[row.state as keyof typeof windowLabels] });
  }
  return { label: template.daylightType === "dst" ? "US · Daylight saving" : "US · Standard time", periods };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function selectRealityMarketState(data: unknown) {
  const records = Array.isArray(data) ? data : [data];
  if (!records.every(row => isRecord(row) && typeof row.market === "string" && /^[A-Z]{2}$/.test(row.market))) return null;
  const us = records.filter(row => row.market === "US");
  if (us.length !== 1 || !isRecord(us[0])) return null;
  const { daylightType, stateList } = us[0];
  if (typeof daylightType !== "string" || !Array.isArray(stateList)) return null;
  const result = realityTimetable({ market: "US", daylightType, schedule: stateList }, "available");
  if (!result.periods.length) return null;
  return {
    market: "US",
    daylightType,
    stateList: result.periods.map(({ state, timeZone, startTime, endTime }) => ({ state, timeZone, startTime, endTime })),
  };
}
