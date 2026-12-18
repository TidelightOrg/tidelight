export const OKX_PUBLIC_FUNDING_RATE_ENDPOINT = "https://www.okx.com/api/v5/public/funding-rate";
export const OKX_PUBLIC_FUNDING_RATE_HISTORY_ENDPOINT = "https://www.okx.com/api/v5/public/funding-rate-history";
export const OKX_PUBLIC_FUNDING_RATE_DOCS = "https://www.okx.com/docs-v5/en/#public-data-rest-api-get-funding-rate";
export const OKX_PUBLIC_FUNDING_RATE_HISTORY_DOCS = "https://www.okx.com/docs-v5/en/#public-data-rest-api-get-funding-rate-history";
export const OKX_FUNDING_STALE_AFTER_MS = 60_000;
export const OKX_FUNDING_REQUEST_TIMEOUT_MS = 12_000;
export const OKX_FUNDING_DATA_RIGHTS_STATUS = "review_required" as const;
export const OKX_FUNDING_PUBLIC_DISTRIBUTION_ALLOWED = false as const;

export type OkxFundingRateType = "indicative_current" | "indicative_next_period" | "indicative_historical" | "historical_realized";
export type OkxFundingFreshness = "fresh" | "stale" | "unknown" | "historical";
export type OkxFundingStatus = "available" | "partial" | "empty" | "rate_limited" | "stale" | "unavailable";
export type OkxFundingSchedule = {
  fundingTime: string | null;
  nextFundingTime: string | null;
  scheduleStatus: "explicit" | "unknown";
  intervalMs: number | null;
  intervalStatus: "explicit" | "unknown";
};

export type OkxFundingObservation = {
  instrumentId: string;
  instrumentType: "SWAP" | "unknown";
  rateType: OkxFundingRateType;
  rateField: "fundingRate" | "nextFundingRate" | "realizedRate";
  rate: string;
  settlementTime: string | null;
  schedule: OkxFundingSchedule;
  method: string | null;
  formulaType: string | null;
  settlementState: string | null;
  providerTimestamp: string | null;
  retrievedAt: string;
  freshness: OkxFundingFreshness;
  sourceUrl: string;
};

export type OkxFundingMetadataResult = {
  provider: "OKX";
  endpoint: "current" | "history";
  instrumentId: string;
  status: OkxFundingStatus;
  freshness: OkxFundingFreshness;
  sourceUrl: string;
  retrievedAt: string;
  providerTimestamp: string | null;
  dataRightsStatus: typeof OKX_FUNDING_DATA_RIGHTS_STATUS;
  publicDistributionAllowed: typeof OKX_FUNDING_PUBLIC_DISTRIBUTION_ALLOWED;
  observations: OkxFundingObservation[];
  sourceRecords: Record<string, unknown>[];
  rejectedRowCount: number;
  warnings: string[];
};

type Endpoint = "current" | "history";
type Row = Record<string, unknown>;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isoAt(value: number): string {
  if (!Number.isSafeInteger(value) || value <= 0 || !Number.isFinite(new Date(value).getTime())) throw new Error("OKX funding observation time must be a positive UTC timestamp.");
  return new Date(value).toISOString();
}

function timestamp(value: unknown): { iso: string | null; ms: number | null } {
  if (typeof value !== "string" || !/^\d{13}$/.test(value)) return { iso: null, ms: null };
  const ms = Number(value);
  if (!Number.isSafeInteger(ms) || !Number.isFinite(new Date(ms).getTime())) return { iso: null, ms: null };
  return { iso: new Date(ms).toISOString(), ms };
}

function providerString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function rateString(value: unknown): string | null | "invalid" {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) ? value : "invalid";
}

function checkedInstrumentId(value: string): string {
  if (!value?.trim() || value !== value.trim() || value.toUpperCase() === "ANY") throw new Error("OKX funding requests need one exact native instrument ID.");
  return value;
}

function requestUrl(endpoint: Endpoint, instrumentId: string, limit?: number): string {
  const base = endpoint === "current" ? OKX_PUBLIC_FUNDING_RATE_ENDPOINT : OKX_PUBLIC_FUNDING_RATE_HISTORY_ENDPOINT;
  const url = new URL(base);
  url.searchParams.set("instId", instrumentId);
  if (endpoint === "history") url.searchParams.set("limit", String(limit ?? 1));
  return url.toString();
}

function result(input: {
  endpoint: Endpoint; instrumentId: string; retrievedAt: string; sourceUrl: string;
  status?: OkxFundingStatus; freshness?: OkxFundingFreshness; providerTimestamp?: string | null;
}): OkxFundingMetadataResult {
  return {
    provider: "OKX", endpoint: input.endpoint, instrumentId: input.instrumentId,
    status: input.status ?? "partial", freshness: input.freshness ?? "unknown",
    sourceUrl: input.sourceUrl, retrievedAt: input.retrievedAt, providerTimestamp: input.providerTimestamp ?? null,
    dataRightsStatus: OKX_FUNDING_DATA_RIGHTS_STATUS,
    publicDistributionAllowed: OKX_FUNDING_PUBLIC_DISTRIBUTION_ALLOWED,
    observations: [], sourceRecords: [], rejectedRowCount: 0, warnings: [],
  };
}

function apiFailure(payload: unknown): "rate_limited" | "unavailable" {
  return isRecord(payload) && payload.code === "50011" ? "rate_limited" : "unavailable";
}

function schedule(fundingValue: unknown, nextValue: unknown): { value: OkxFundingSchedule; complete: boolean } {
  const funding = timestamp(fundingValue);
  const next = timestamp(nextValue);
  const intervalValid = funding.ms !== null && next.ms !== null && next.ms > funding.ms;
  const complete = intervalValid;
  return {
    value: {
      fundingTime: funding.iso,
      nextFundingTime: next.iso,
      scheduleStatus: funding.iso || next.iso ? "explicit" : "unknown",
      intervalMs: intervalValid ? next.ms! - funding.ms! : null,
      intervalStatus: intervalValid ? "explicit" : "unknown",
    },
    complete,
  };
}

function observation(input: Omit<OkxFundingObservation, "instrumentId" | "sourceUrl" | "retrievedAt"> & {
  instrumentId: string; sourceUrl: string; retrievedAt: string;
}): OkxFundingObservation {
  return input;
}

export function parseOkxCurrentFundingPayload(input: {
  instrumentId: string; payload: unknown; retrievedAtMs: number; staleAfterMs?: number; sourceUrl?: string;
}): OkxFundingMetadataResult {
  const instrumentId = checkedInstrumentId(input.instrumentId);
  const retrievedAt = isoAt(input.retrievedAtMs);
  const staleAfterMs = input.staleAfterMs ?? OKX_FUNDING_STALE_AFTER_MS;
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs <= 0) throw new Error("OKX funding stale window must be positive.");
  const sourceUrl = input.sourceUrl ?? requestUrl("current", instrumentId);
  const out = result({ endpoint: "current", instrumentId, retrievedAt, sourceUrl });
  if (!isRecord(input.payload) || input.payload.code !== "0" || !Array.isArray(input.payload.data)) {
    out.status = apiFailure(input.payload);
    out.warnings.push(out.status === "rate_limited" ? "OKX public funding endpoint rate limited the request." : "OKX public funding response was invalid or returned an API error.");
    return out;
  }
  const rows = input.payload.data;
  if (!rows.length) { out.status = "empty"; return out; }
  out.sourceRecords = rows.filter(isRecord);
  if (rows.length !== 1 || out.sourceRecords.length !== 1) {
    out.warnings.push("OKX returned an ambiguous funding result for one exact instrument ID.");
    out.rejectedRowCount = rows.length - out.sourceRecords.length;
    return out;
  }

  const row = out.sourceRecords[0];
  if (row.instId !== instrumentId || row.instType !== "SWAP") {
    out.rejectedRowCount = 1;
    out.warnings.push("OKX funding row did not confirm the exact requested native ID as a SWAP.");
    return out;
  }
  const ts = timestamp(row.ts);
  const ageMs = ts.ms === null ? null : input.retrievedAtMs - ts.ms;
  out.providerTimestamp = ts.iso;
  out.freshness = ageMs === null ? "unknown" : ageMs > staleAfterMs ? "stale" : ageMs < -MAX_FUTURE_SKEW_MS ? "unknown" : "fresh";
  if (out.freshness !== "fresh") {
    out.status = out.freshness === "stale" ? "stale" : "partial";
    out.warnings.push(out.freshness === "stale"
      ? "OKX current funding provider timestamp was stale; no current rate was accepted."
      : ageMs !== null && ageMs < -MAX_FUTURE_SKEW_MS
        ? "OKX current funding provider timestamp was implausibly far in the future; no current rate was accepted."
        : "OKX current funding provider timestamp was missing or invalid; no current rate was accepted.");
    return out;
  }

  const scheduleResult = schedule(row.fundingTime, row.nextFundingTime);
  if (!scheduleResult.complete) out.warnings.push("OKX funding schedule timestamps were incomplete or invalid; schedule or interval remains unknown.");
  const forecastCutoffMs = Math.max(input.retrievedAtMs, ts.ms ?? input.retrievedAtMs);
  const { fundingTime, nextFundingTime } = scheduleResult.value;
  const candidates = [
    { field: "fundingRate", rateType: "indicative_current", settlementTime: fundingTime },
    { field: "nextFundingRate", rateType: "indicative_next_period", settlementTime: nextFundingTime },
  ] as const;
  for (const candidate of candidates) {
    const rate = rateString(row[candidate.field]);
    if (rate === "invalid") { out.rejectedRowCount += 1; out.warnings.push(`OKX ${candidate.field} was not a valid decimal string.`); continue; }
    if (rate === null) {
      if (candidate.field === "fundingRate") out.warnings.push("OKX omitted the predicted upcoming fundingRate.");
      continue;
    }
    if (candidate.settlementTime !== null && Date.parse(candidate.settlementTime) <= forecastCutoffMs) {
      out.warnings.push(`OKX ${candidate.field} targeted a settlement that was no longer upcoming; no forecast was accepted for it.`);
      continue;
    }
    if (candidate.field === "nextFundingRate" && fundingTime !== null && nextFundingTime !== null
      && Date.parse(nextFundingTime) <= Date.parse(fundingTime)) {
      out.warnings.push("OKX nextFundingRate did not target a settlement after fundingTime; no next-period forecast was accepted.");
      continue;
    }
    out.observations.push(observation({
      instrumentId, instrumentType: "SWAP", rateType: candidate.rateType, rateField: candidate.field, rate,
      settlementTime: candidate.settlementTime, schedule: scheduleResult.value,
      method: providerString(row.method), formulaType: providerString(row.formulaType),
      settlementState: providerString(row.settState), providerTimestamp: ts.iso, retrievedAt,
      freshness: "fresh", sourceUrl,
    }));
  }
  out.status = out.warnings.length || !out.observations.length ? "partial" : "available";
  return out;
}

export function parseOkxFundingHistoryPayload(input: {
  instrumentId: string; payload: unknown; retrievedAtMs: number; sourceUrl?: string;
}): OkxFundingMetadataResult {
  const instrumentId = checkedInstrumentId(input.instrumentId);
  const retrievedAt = isoAt(input.retrievedAtMs);
  const sourceUrl = input.sourceUrl ?? requestUrl("history", instrumentId);
  const out = result({ endpoint: "history", instrumentId, retrievedAt, sourceUrl, freshness: "historical" });
  if (!isRecord(input.payload) || input.payload.code !== "0" || !Array.isArray(input.payload.data)) {
    out.status = apiFailure(input.payload);
    out.warnings.push(out.status === "rate_limited" ? "OKX public funding endpoint rate limited the request." : "OKX public funding response was invalid or returned an API error.");
    return out;
  }
  const rows = input.payload.data;
  if (!rows.length) { out.status = "empty"; return out; }
  const candidates = [
    { field: "fundingRate", rateType: "indicative_historical" },
    { field: "realizedRate", rateType: "historical_realized" },
  ] as const;
  const bySettlement = new Map<string, Row[]>();
  for (const value of rows) {
    if (!isRecord(value)) { out.rejectedRowCount += 1; continue; }
    out.sourceRecords.push(value);
    const time = timestamp(value.fundingTime);
    const hasType = typeof value.instType === "string" && value.instType.trim() !== "";
    if (value.instId !== instrumentId || (hasType && value.instType !== "SWAP")
      || time.ms === null || time.iso === null || time.ms > input.retrievedAtMs) {
      out.rejectedRowCount += 1;
      continue;
    }
    const group = bySettlement.get(time.iso);
    if (group) group.push(value);
    else bySettlement.set(time.iso, [value]);
  }
  for (const [settlementTime, group] of bySettlement) {
    if (group.length !== 1) {
      out.rejectedRowCount += group.length;
      out.warnings.push("OKX returned multiple history rows for the same settlement; none were accepted for it.");
      continue;
    }
    const value = group[0];
    if (value.instType !== "SWAP") out.warnings.push("OKX historical funding row omitted instType; contract type remains unknown.");
    const scheduleValue: OkxFundingSchedule = {
      fundingTime: settlementTime, nextFundingTime: null, scheduleStatus: "explicit", intervalMs: null, intervalStatus: "unknown",
    };
    let hasRealizedRate = false;
    for (const candidate of candidates) {
      const rate = rateString(value[candidate.field]);
      if (rate === "invalid") { out.rejectedRowCount += 1; continue; }
      if (rate === null) continue;
      if (candidate.field === "realizedRate") hasRealizedRate = true;
      out.observations.push(observation({
        instrumentId, instrumentType: value.instType === "SWAP" ? "SWAP" : "unknown",
        rateType: candidate.rateType, rateField: candidate.field, rate, settlementTime,
        schedule: scheduleValue, method: providerString(value.method), formulaType: providerString(value.formulaType),
        settlementState: null, providerTimestamp: null, retrievedAt, freshness: "historical", sourceUrl,
      }));
    }
    if (!hasRealizedRate) out.warnings.push("OKX history row did not include a valid realizedRate.");
  }
  if (out.rejectedRowCount) out.warnings.push("One or more OKX historical funding rows were rejected; accepted rows remain separately identified.");
  out.status = out.rejectedRowCount || out.warnings.length || !out.observations.some(item => item.rateType === "historical_realized") ? "partial" : "available";
  return out;
}

async function getFunding(input: {
  endpoint: Endpoint; instrumentId: string; limit?: number; fetcher?: typeof fetch; now?: () => number;
  staleAfterMs?: number; timeoutMs?: number;
}): Promise<OkxFundingMetadataResult> {
  const instrumentId = checkedInstrumentId(input.instrumentId);
  const now = input.now ?? Date.now;
  isoAt(now());
  const staleAfterMs = input.staleAfterMs ?? OKX_FUNDING_STALE_AFTER_MS;
  const timeoutMs = input.timeoutMs ?? OKX_FUNDING_REQUEST_TIMEOUT_MS;
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs <= 0) throw new Error("OKX funding stale window must be positive.");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error("OKX funding timeout must be positive.");
  if (input.endpoint === "history" && input.limit !== undefined && (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 400)) {
    throw new Error("OKX funding history limit must be between 1 and 400.");
  }
  const sourceUrl = requestUrl(input.endpoint, instrumentId, input.limit);
  const failure = (status: OkxFundingStatus, warning: string) => {
    const out = result({ endpoint: input.endpoint, instrumentId, retrievedAt: isoAt(now()), sourceUrl, status });
    out.warnings.push(warning);
    return out;
  };
  let response: Response;
  try {
    response = await (input.fetcher ?? fetch)(sourceUrl, {
      headers: { Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return failure("unavailable", "OKX public funding request failed before a response was received.");
  }
  if (response.status === 429) return failure("rate_limited", "OKX public funding endpoint rate limited the request.");
  if (response.redirected) return failure("unavailable", "OKX public funding endpoint redirected; no funding evidence was accepted.");
  if (response.status !== 200) return failure("unavailable", `OKX public funding endpoint returned HTTP ${response.status}.`);
  let payload: unknown;
  try { payload = await response.json(); }
  catch { return failure("unavailable", "OKX public funding endpoint returned invalid JSON."); }
  const retrievedAtMs = now();
  isoAt(retrievedAtMs);
  return input.endpoint === "current"
    ? parseOkxCurrentFundingPayload({ instrumentId, payload, retrievedAtMs, staleAfterMs, sourceUrl })
    : parseOkxFundingHistoryPayload({ instrumentId, payload, retrievedAtMs, sourceUrl });
}

export function getOkxCurrentFundingMetadata(input: Omit<Parameters<typeof getFunding>[0], "endpoint" | "limit"> & { instrumentId: string }) {
  return getFunding({ ...input, endpoint: "current" });
}

export function getOkxFundingHistoryMetadata(input: Omit<Parameters<typeof getFunding>[0], "endpoint"> & { instrumentId: string }) {
  return getFunding({ ...input, endpoint: "history" });
}
