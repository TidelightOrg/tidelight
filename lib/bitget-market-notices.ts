import { createHash } from "node:crypto";

const endpoint = "https://api.bitget.com/api/v3/public/annoucements";
const officialDocs = "https://www.bitget.com/docs/catalog/market/market-data#get-announcements";
const dayMs = 86_400_000;
const pageSize = 10;
const pageLimit = 4;
const bodyLimit = 256 * 1024;
const maxClockSkewMs = 5 * 60 * 1000;

const scopes = {
  listing: { type: "coin_listings", subtype: null, accepted: ["futures", "spot"], kind: "listing_announcement" },
  delisting: { type: "symbol_delisting", subtype: "trading_pair_delisting", accepted: ["trading_pair_delisting"], kind: "delisting_announcement" },
  stock_futures_updates: { type: "product_updates", subtype: "stock_futures", accepted: ["stock_futures"], kind: "stock_futures_update_announcement" },
} as const;

export type BitgetMarketNoticeScope = keyof typeof scopes;
type ScopeSpec = { type: string; subtype: string | null; accepted: readonly string[]; kind: typeof scopes[BitgetMarketNoticeScope]["kind"] };

type BitgetMarketNotice = {
  provider: "Bitget";
  noticeId: string;
  kind: ScopeSpec["kind"];
  title: string;
  mentionedContracts: string[];
  providerType: string;
  providerSubtype: string;
  source: { url: string; endpoint: string; documentation: string; bodySha256: string; providerResponseAt: string; observedAt: string };
  publishedAt: string | null;
  reportedTimeMs: number;
  timeBasis: "provider_reported_release" | "unverified_display_clock";
  effectiveAt: null;
  state: "announcement_only";
  currentListingStatus: "unverified";
};

type NoticeScan = {
  scope: BitgetMarketNoticeScope;
  status: "available" | "partial" | "no_matching_notices" | "unavailable";
  coverage: "bounded_query_only";
  window: { from: string; through: string } | null;
  reason: "invalid_window" | "provider_unavailable" | "rate_limited" | "invalid_response" | "page_limit_reached" | "cursor_loop_or_missing" | null;
  checkedPages: number;
  omitted: { invalid: number; outOfScope: number; conflicting: number };
  notices: BitgetMarketNotice[];
};

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === "string" && /^\d{1,30}$/.test(value);
const marketTitle = /\b(?:stock\s+(?:perps?|perpetuals?|futures|tokens?)|tradfi\s+perpetuals?|tokeni[sz]ed\s+(?:stocks?|equit(?:y|ies)|ETFs?)|rtokens?)\b/i;

function epoch(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d{13}$/.test(value))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 946_684_800_000 && n < 4_102_444_800_000 ? n : null;
}

function reportedNoticeTime(official: unknown, liveAlias: unknown) {
  const declared = epoch(official);
  const actual = epoch(liveAlias);
  if ((official != null && declared === null) || (liveAlias != null && actual === null)) return null;
  if (declared !== null && actual !== null && declared !== actual) return null;
  if (declared !== null) return { ms: declared, basis: "provider_reported_release" } as const;
  return actual === null ? null : { ms: actual, basis: "unverified_display_clock" } as const;
}

function sourceUrl(value: unknown, noticeId: string): string | null {
  if (typeof value !== "string" || value.length > 250) return null;
  try {
    const u = new URL(value);
    if (u.origin !== "https://www.bitget.com" || u.username || u.password || u.search || u.hash) return null;
    const article = u.pathname.match(/^\/(?:[a-z]{2}(?:[-_][A-Za-z]{2})?\/|asia\/|centralasia\/)?support\/articles\/(\d{1,30})\/?$/);
    return article?.[1] === noticeId ? u.href : null;
  } catch {
    return null;
  }
}

async function readBytes(response: Response) {
  if (!response.body || !response.headers.get("content-type")?.toLowerCase().includes("application/json")) return null;
  if (Number(response.headers.get("content-length")) > bodyLimit) {
    await response.body.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    while (true) {
      const read = await reader.read();
      if (read.done) return Buffer.concat(chunks, bytes);
      bytes += read.value.byteLength;
      if (bytes > bodyLimit) {
        await reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(read.value));
    }
  } finally {
    reader.releaseLock();
  }
}

function candidate(value: unknown, spec: ScopeSpec, startMs: number, endMs: number, context: { requestTime: number; observedAt: number; bodySha256: string }) {
  if (!isRecord(value) || !id(value.annId) || typeof value.annType !== "string" || typeof value.annSubType !== "string") return { outcome: "invalid" } as const;
  if (value.annType !== spec.type || !spec.accepted.includes(value.annSubType) || value.language !== "en_US") return { outcome: "outOfScope" } as const;
  if (typeof value.annTitle !== "string" || !value.annTitle.trim() || value.annTitle.length > 360 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value.annTitle)) return { outcome: "invalid" } as const;
  if (spec.kind !== "stock_futures_update_announcement" && !marketTitle.test(value.annTitle)) return { outcome: "outOfScope" } as const;
  const noticeClock = reportedNoticeTime(value.createdTime, value.cTime);
  const url = sourceUrl(value.annUrl, value.annId);
  if (!url || !noticeClock || noticeClock.ms < startMs || noticeClock.ms > endMs
    || (noticeClock.basis === "provider_reported_release" && (noticeClock.ms > context.requestTime || noticeClock.ms > context.observedAt))) return { outcome: "invalid" } as const;
  const notice: BitgetMarketNotice = {
    provider: "Bitget", noticeId: value.annId, kind: spec.kind, title: value.annTitle.trim(),
    providerType: value.annType, providerSubtype: value.annSubType,
    mentionedContracts: [...new Set(value.annTitle.match(/\b[A-Z0-9]{1,26}USDT\b/g) ?? [])],
    source: {
      url, endpoint, documentation: officialDocs, bodySha256: context.bodySha256,
      providerResponseAt: new Date(context.requestTime).toISOString(),
      observedAt: new Date(context.observedAt).toISOString(),
    },
    publishedAt: noticeClock.basis === "provider_reported_release" ? new Date(noticeClock.ms).toISOString() : null,
    reportedTimeMs: noticeClock.ms, timeBasis: noticeClock.basis, effectiveAt: null,
    state: "announcement_only", currentListingStatus: "unverified",
  };
  return { outcome: "notice", notice } as const;
}

function sameNotice(left: BitgetMarketNotice, right: BitgetMarketNotice) {
  return left.noticeId === right.noticeId && left.title === right.title
    && left.kind === right.kind && left.providerType === right.providerType && left.providerSubtype === right.providerSubtype
    && left.reportedTimeMs === right.reportedTimeMs && left.timeBasis === right.timeBasis;
}

export async function scanBitgetMarketNotices({
  scope, startMs, endMs, fetcher = fetch, now = Date.now,
}: {
  scope: BitgetMarketNoticeScope;
  startMs: number;
  endMs: number;
  fetcher?: typeof fetch;
  now?: () => number;
}): Promise<NoticeScan> {
  const observedAt = now();
  const scan: NoticeScan = {
    scope, status: "unavailable", coverage: "bounded_query_only", window: null, reason: null,
    checkedPages: 0, omitted: { invalid: 0, outOfScope: 0, conflicting: 0 }, notices: [],
  };
  const spec: ScopeSpec | null = Object.hasOwn(scopes, scope) ? scopes[scope] : null;
  if (!spec || epoch(startMs) === null || epoch(endMs) === null || epoch(observedAt) === null
    || startMs >= endMs || endMs - startMs > 14 * dayMs || endMs > observedAt) return { ...scan, reason: "invalid_window" };
  scan.window = { from: new Date(startMs).toISOString(), through: new Date(endMs).toISOString() };
  const found = new Map<string, BitgetMarketNotice>();
  const conflicts = new Set<string>();
  const malformedInScope = new Set<string>();
  const usedCursors = new Set<string>();
  const signal = AbortSignal.timeout(18_000);
  let cursor: string | null = null;
  let lastReceiptTime = observedAt;
  let lastProviderTime = 0;
  for (let page = 0; page < pageLimit; page++) {
    const query = new URLSearchParams({ language: "en_US", annType: spec.type });
    if (spec.subtype) query.set("annSubType", spec.subtype);
    query.set("startTime", String(startMs));
    query.set("endTime", String(endMs));
    query.set("limit", String(pageSize));
    if (cursor) query.set("cursor", cursor);
    try {
      const response = await fetcher(endpoint + "?" + query, {
        method: "GET", headers: { Accept: "application/json" }, redirect: "error", signal, cache: "no-store",
      });
      if (!response.ok || response.status !== 200) {
        scan.reason = response.status === 429 ? "rate_limited" : response.ok ? "invalid_response" : "provider_unavailable";
        await response.body?.cancel();
        break;
      }
      const body = await readBytes(response);
      let envelope: unknown;
      try { envelope = body ? JSON.parse(body.toString("utf8")) : null; } catch { envelope = null; }
      if (isRecord(envelope) && (envelope.code === "429" || envelope.code === "30005")) {
        scan.reason = "rate_limited";
        break;
      }
      const requestTime = isRecord(envelope) ? epoch(envelope.requestTime) : null;
      const receiptTime = now();
      if (!body || !isRecord(envelope) || envelope.code !== "00000" || !Array.isArray(envelope.data)
        || envelope.data.length > pageSize || requestTime === null || epoch(receiptTime) === null || receiptTime < lastReceiptTime
        || requestTime < lastProviderTime
        || requestTime > receiptTime + maxClockSkewMs || requestTime < receiptTime - maxClockSkewMs) {
        scan.reason = "invalid_response";
        break;
      }
      const bodySha256 = createHash("sha256").update(body).digest("hex");
      lastReceiptTime = receiptTime;
      lastProviderTime = requestTime;
      scan.checkedPages += 1;
      for (const raw of envelope.data) {
        const parsed = candidate(raw, spec, startMs, endMs, { requestTime, observedAt: receiptTime, bodySha256 });
        if (parsed.outcome !== "notice") {
          scan.omitted[parsed.outcome] += 1;
          if (parsed.outcome === "invalid" && isRecord(raw) && id(raw.annId) && raw.annType === spec.type
            && typeof raw.annSubType === "string" && spec.accepted.includes(raw.annSubType) && raw.language === "en_US") {
            malformedInScope.add(raw.annId);
            if (found.delete(raw.annId) && !conflicts.has(raw.annId)) {
              conflicts.add(raw.annId);
              scan.omitted.conflicting += 1;
            }
          }
          continue;
        }
        const notice = parsed.notice;
        if (conflicts.has(notice.noticeId)) continue;
        const previous = found.get(notice.noticeId);
        if (malformedInScope.has(notice.noticeId) || (previous && !sameNotice(previous, notice))) {
          found.delete(notice.noticeId);
          conflicts.add(notice.noticeId);
          scan.omitted.conflicting += 1;
        } else if (!previous) {
          found.set(notice.noticeId, notice);
        }
      }
      if (envelope.data.length < pageSize) break;
      const lastRaw: unknown = envelope.data.at(-1);
      if (!isRecord(lastRaw) || !id(lastRaw.annId) || usedCursors.has(lastRaw.annId)) {
        scan.reason = "cursor_loop_or_missing";
        break;
      }
      cursor = lastRaw.annId;
      usedCursors.add(cursor);
      if (page + 1 === pageLimit) scan.reason = "page_limit_reached";
    } catch {
      scan.reason = "provider_unavailable";
      break;
    }
  }
  scan.notices = [...found.values()].sort((a, b) => b.reportedTimeMs - a.reportedTimeMs || a.noticeId.localeCompare(b.noticeId));
  if (scan.checkedPages > 0) {
    scan.status = scan.reason !== null || scan.omitted.invalid > 0 || scan.omitted.conflicting > 0 ? "partial"
      : scan.notices.length > 0 ? "available" : "no_matching_notices";
  }
  return scan;
}
