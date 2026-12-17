import { buildMarketInstrumentId, isMarketInstrumentDescriptorV1 } from "./market-instrument-schema.ts";

const catalogEndpoint = "https://api.bitget.com/api/v3/market/instruments";
const noticeEndpoint = "https://api.bitget.com/api/v3/public/annoucements";
const docs = "https://www.bitget.com/docs/catalog/market/market-data#get-announcements";
const knownScopes = {
  listing: ["coin_listings", "listing_announcement", ["spot", "futures"]],
  delisting: ["symbol_delisting", "delisting_announcement", ["trading_pair_delisting"]],
  stock_futures_updates: ["product_updates", "stock_futures_update_announcement", ["stock_futures"]],
} as const;
const scanStates = ["available", "partial", "no_matching_notices", "unavailable"] as const;
const statuses = { listed: "listed_not_open", online: "online", limit_open: "opening_restricted",
  limit_close: "closing_restricted", offline: "offline_or_maintenance", restrictedapi: "api_restricted" } as const;
const maxCatalogAge = 30 * 60_000;
const maxProviderSkew = 5 * 60_000;
const futuresTitle = /\b(?:futures|perpetuals?|perps?)\b/i;
const spotTitle = /\b(?:spot|stock tokens?|rtokens?|tokeni[sz]ed (?:stocks?|equit(?:y|ies)|ETFs?))\b/i;
const usdtMargined = /\b(?:USDT[- ]M|USDT[- ](?:margined|settled))\b/i;
const nativeSymbol = /^[A-Z0-9]{1,26}USDT$/;
const otherMargin = /\b(?:coin|USDC|USDE|BUSD|USD1|FDUSD|USD|BTC|ETH|EUR|HKD)[- ](?:M|margined|settled)\b/i;
const otherQuote = /\b[A-Z0-9]{1,26}(?:USDC|USDE|BUSD|USD1|FDUSD|USD|BTC|ETH|EUR|HKD)\b/;
const otherSettlement = /\b(?:(?:settled|margined)\s+(?:in|with)|(?:margin|settlement) (?:asset|currency)\s*(?:is|:))\s*(?!USDT\b)[A-Z0-9]{2,12}\b|\bUSDT\s*(?:and|or|\/)\s*(?:coin|USDC|USDE|USD|BTC|ETH|EUR|HKD)\b/i;
const conflictingFuturesTitle = (title: string) => otherMargin.test(title) || otherQuote.test(title) || otherSettlement.test(title);

type ScanScope = keyof typeof knownScopes;
type ScanStatus = typeof scanStates[number];
type NoticeKind = typeof knownScopes[ScanScope][1];
type Category = "SPOT" | "USDT-FUTURES";
type ReportNotice = {
  id: string; kind: NoticeKind; title: string; sourceUrl: string; captureBodySha256: string;
  publishedAt: string | null; displayTime: string | null; capturedAt: string; providerResponseAt: string; effectiveAt: null;
};
type Notice = { notice: ReportNotice; symbols: string[]; scope: Category | null; sourceType: string; subtype: string };
type CatalogRecord = {
  instrumentId: string; nativeSymbol: string; category: Category; sourceUrl: string;
  status: typeof statuses[keyof typeof statuses]; observedAt: string; providerAt: string;
  reportedLaunchAt: string | null; recency: "current_captured_scope" | "last_known_only";
};

type JoinResult = { catalog: CatalogRecord | null; match: "exact_catalog_identity" | "no_catalog_observation" | "catalog_entry_rejected" };
type LocalArticleScope = {
  id: string; title: string; url: string; reviewedAt: string; bodyNativeSymbols: string[];
};
type ArticleEvidence = Pick<LocalArticleScope, "url" | "reviewedAt"> & { provenance: "operator_supplied_not_independently_authenticated" };

type ReportRecord = {
  scopeBasis: "notice_product_scope" | "supplied_public_article_terms" | null; scopeEvidence: ArticleEvidence | null;
  notice: ReportNotice; symbol: string | null; scope: Category | null; catalog: CatalogRecord | null;
  match: JoinResult["match"] | "no_exact_native_symbol" | "notice_scope_unresolved";
  temporalRelation: "catalog_observation_on_or_after_release" | "catalog_observation_before_release" | "source_clocks_disagree" | "notice_release_clock_unverified" | "no_catalog_clock";
  listingOutcome: "unverified"; delistingOutcome: "unverified"; executionEligibility: "unverified";
};

const record = (value: unknown): Record<string, unknown> | null => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
function clock(value: unknown): number | null {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : null;
}

function exactNoticeUrl(value: unknown, id: string): value is string {
  if (typeof value !== "string" || value.length > 250) return false;
  try {
    const parsed = new URL(value);
    const articleId = /^\/(?:[a-z]{2}(?:[-_][A-Za-z]{2})?\/|asia\/|centralasia\/)?support\/articles\/(\d{1,30})\/?$/.exec(parsed.pathname)?.[1];
    return value === parsed.href && parsed.origin === "https://www.bitget.com" && !parsed.username && !parsed.password
      && !/[?#]/.test(value) && articleId === id;
  } catch { return false; }
}

function readNotice(value: unknown, scope: ScanScope, asOf: number): Notice | null {
  const row = record(value), src = record(row?.source);
  const [type, kind, subtypes] = knownScopes[scope];
  if (row?.provider !== "Bitget" || row.kind !== kind || row.state !== "announcement_only"
      || row.currentListingStatus !== "unverified" || row.effectiveAt !== null
      || typeof row.noticeId !== "string" || !/^\d{1,30}$/.test(row.noticeId)
      || typeof row.title !== "string" || !row.title.length || row.title.length > 360 || row.title.trim() !== row.title
      || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(row.title)
      || !src || !exactNoticeUrl(src.url, row.noticeId) || src.endpoint !== noticeEndpoint || src.documentation !== docs
      || typeof src.bodySha256 !== "string" || !/^[a-f0-9]{64}$/.test(src.bodySha256)) return null;
  const gotMetadata = row.providerType !== undefined || row.providerSubtype !== undefined;
  const subtype = typeof row.providerSubtype === "string" ? row.providerSubtype : "";
  if (gotMetadata && (row.providerType !== type || !(subtypes as readonly string[]).includes(subtype))) return null;
  const local = clock(src.observedAt), provider = clock(src.providerResponseAt);
  if (local === null || provider === null || local > asOf || provider > asOf || Math.abs(provider - local) > maxProviderSkew) return null;
  if (typeof row.reportedTimeMs !== "number" || !Number.isSafeInteger(row.reportedTimeMs) || row.reportedTimeMs < Date.UTC(2000, 0, 1)
      || row.reportedTimeMs >= Date.UTC(2100, 0, 1) || row.reportedTimeMs > local) return null;
  const reportedClock = new Date(row.reportedTimeMs).toISOString();
  if (row.timeBasis === "provider_reported_release") {
    if (row.publishedAt !== reportedClock || row.reportedTimeMs > provider) return null;
  } else if (row.timeBasis !== "unverified_display_clock" || row.publishedAt !== null) return null;
  const found = [...new Set(row.title.match(/\b[A-Z0-9]{1,26}USDT\b/g) ?? [])];
  const mentioned = row.mentionedContracts;
  if (!Array.isArray(mentioned) || mentioned.length !== found.length || found.some((symbol, i) => mentioned[i] !== symbol)) return null;
  let market: Category | null = null;
  const futures = futuresTitle.test(row.title), spot = spotTitle.test(row.title);
  if (gotMetadata && !(futures && spot)) {
    if (subtype === "spot" && !futures) market = "SPOT";
    if ((subtype === "stock_futures" || subtype === "futures" || subtype === "trading_pair_delisting") && futures && !spot && usdtMargined.test(row.title) && !conflictingFuturesTitle(row.title)) market = "USDT-FUTURES";
    if (subtype === "trading_pair_delisting" && !futures && /\bspot\b/i.test(row.title)) market = "SPOT";
  }
  return { notice: { id: row.noticeId, kind, title: row.title, sourceUrl: src.url, captureBodySha256: src.bodySha256,
    publishedAt: row.timeBasis === "provider_reported_release" ? reportedClock : null,
    displayTime: row.timeBasis === "unverified_display_clock" ? reportedClock : null,
    capturedAt: new Date(local).toISOString(), providerResponseAt: new Date(provider).toISOString(), effectiveAt: null },
    symbols: found, scope: market, sourceType: gotMetadata ? type : "", subtype };
}

function sameSymbols(a: string[], b: string[]) {
  return a.length === b.length && a.every(symbol => b.includes(symbol));
}

function readLocalArticleScopes(input: unknown, asOf: number) {
  if (!Array.isArray(input) || input.length > 12) throw new Error("Supply up to 12 reviewed article scope captures.");
  const reviewed = new Map<string, LocalArticleScope>(), conflicts = new Set<string>(), rejected = new Set<string>();
  let invalid = 0;
  for (const raw of input) {
    const entry = record(raw);
    const id = typeof entry?.articleId === "string" && /^\d{1,30}$/.test(entry.articleId) ? entry.articleId : null;
    const stamp = clock(entry?.reviewedAt);
    const refs = entry?.bodyNativeSymbols, roots = entry?.tableRootSymbols, title = entry?.title;
    const valid = entry?.schema === "tidelight.bitget-listing-article-scope/v1" && id !== null
      && exactNoticeUrl(entry.url, id) && stamp !== null && stamp <= asOf && typeof title === "string" && title.length <= 360
      && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(title)
      && /\bstock (?:perps|perpetuals|futures)\b/i.test(title) && /\b(?:listing|list|launched)\b/i.test(title) && !conflictingFuturesTitle(title)
      && entry.market === "stock_perpetual" && entry.settlementAsset === "USDT";
    const rawTitleSymbols = typeof title === "string" && title.length <= 360 ? [...new Set(title.match(/\b[A-Z0-9]{1,26}USDT\b/g) ?? [])] : [];
    if (!valid || stamp === null || id === null || typeof title !== "string" || !Array.isArray(refs) || !Array.isArray(roots)
        || refs.length < 1 || refs.length > 16 || roots.length !== refs.length || new Set(roots).size !== roots.length || new Set(refs).size !== refs.length
        || refs.some(ref => typeof ref !== "string" || !nativeSymbol.test(ref))
        || roots.some(root => typeof root !== "string" || !/^[A-Z0-9]{1,26}$/.test(root))
        || !sameSymbols(roots.map(root => root + "USDT"), refs) || !sameSymbols(rawTitleSymbols, refs)) {
      invalid++;
      if (id !== null && exactNoticeUrl(entry?.url, id)) {
        rejected.add(id);
        if (reviewed.delete(id)) conflicts.add(id);
      }
      continue;
    }
    if (conflicts.has(id)) continue;
    const url = String(entry?.url);
    const previous = reviewed.get(id), normalizedTitle = title.replace(/\s+/g, " ").trim();
    if (rejected.has(id) || (previous && (previous.title !== normalizedTitle || !sameSymbols(previous.bodyNativeSymbols, refs)))) {
      reviewed.delete(id);
      conflicts.add(id);
      continue;
    }
    const incoming = { id, title: normalizedTitle, url, reviewedAt: new Date(stamp).toISOString(), bodyNativeSymbols: refs };
    if (!previous || incoming.reviewedAt < previous.reviewedAt
      || (incoming.reviewedAt === previous.reviewedAt && incoming.url < previous.url)) reviewed.set(id, incoming);
  }
  return { reviewed, invalid, conflictingArticleIds: conflicts.size };
}

function sameNotice(a: Notice, b: Notice) {
  return a.notice.kind === b.notice.kind && a.notice.title === b.notice.title && a.notice.sourceUrl === b.notice.sourceUrl
    && a.notice.publishedAt === b.notice.publishedAt && a.notice.displayTime === b.notice.displayTime
    && a.sourceType === b.sourceType && a.subtype === b.subtype;
}

function catalogFor(state: Record<string, unknown> | null, category: Category, symbol: string, asOf: number): JoinResult {
  const id = buildMarketInstrumentId({ providerId: "bitget", venueId: "bitget", venueProductId: category, nativeInstrumentId: symbol });
  const entries = record(state?.lastGoodEntries), clocks = record(state?.clocks);
  const entry = entries && Object.hasOwn(entries, id) ? record(entries[id]) : null;
  if (!entry) return { catalog: null, match: "no_catalog_observation" };
  const rejected: JoinResult = { catalog: null, match: "catalog_entry_rejected" };
  const inst = entry.instrument;
  if (!isMarketInstrumentDescriptorV1(inst) || inst.providerId !== "bitget" || inst.venueId !== "bitget"
      || inst.venueProductId !== category || inst.nativeInstrumentId !== symbol || inst.id !== id || inst.quoteCurrency !== "USDT"
      || !(category === "SPOT" ? ["reality_token", "stock_token"] : ["us_stock_perpetual", "us_etf_perpetual"]).includes(inst.instrumentType)
      || entry.sourceId !== "bitget-catalog:" + category) return rejected;
  const status = inst.venueStatus?.toLowerCase() ?? "";
  if (!Object.hasOwn(statuses, status)) return rejected;
  const scope = record(clocks?.[category]);
  const local = clock(entry.observedAt), provider = clock(entry.providerTimestamp);
  const scopeLocal = clock(scope?.observedAt), scopeProvider = clock(scope?.providerTimestamp);
  if (local === null || provider === null || scopeLocal === null || scopeProvider === null || provider > asOf || local > asOf
      || scopeLocal > asOf || scopeProvider > asOf || local > scopeLocal || provider > scopeProvider
      || provider > local + maxProviderSkew || scopeProvider > scopeLocal + maxProviderSkew
      || entry.snapshotId !== `bitget-catalog:${category}:${String(entry.providerTimestamp)}`) return rejected;
  const candidates = inst.evidence.filter(x => x.kind === "catalog");
  const exact = candidates.length === 1 ? candidates[0] : null;
  const url = catalogEndpoint + "?" + new URLSearchParams({ category, symbol });
  if (!exact || exact.sourceUrl !== url || exact.publisher !== "Bitget" || exact.recordId !== `${category}:${symbol}`
      || exact.observedAt !== entry.observedAt || exact.providerTimestamp !== entry.providerTimestamp) return rejected;
  return { match: "exact_catalog_identity", catalog: { instrumentId: id, category, nativeSymbol: symbol, sourceUrl: url,
    observedAt: new Date(local).toISOString(), providerAt: new Date(provider).toISOString(),
    reportedLaunchAt: clock(exact.effectiveAt) === null ? null : exact.effectiveAt,
    recency: local === scopeLocal && provider === scopeProvider && asOf - Math.min(local, provider) <= maxCatalogAge
      ? "current_captured_scope" : "last_known_only", status: statuses[status as keyof typeof statuses] } };
}

export function buildBitgetListingEvidenceReport({ scans, state: inputState, asOfMs, articleScopes = [] }: {
  scans: unknown; state: unknown; asOfMs: number; articleScopes?: unknown;
}) {
  if (!Number.isSafeInteger(asOfMs) || asOfMs < Date.UTC(2000, 0, 1) || asOfMs >= Date.UTC(2100, 0, 1)
      || !Array.isArray(scans) || scans.length < 1 || scans.length > 6) throw new Error("Provide 1–6 bounded notice scans and a valid UTC cutoff.");
  const state = record(inputState);
  if (inputState !== null && (state?.schemaVersion !== "tidelight.bitget-listing-observation/v1" || !record(state.lastGoodEntries) || !record(state.clocks)))
    throw new Error("The catalog file is not a Tidelight Bitget observation state.");
  const byId = new Map<string, Notice>(), conflicting = new Set<string>(), malformed = new Set<string>();
  let invalidNotices = 0;
  const coverage = scans.map(value => {
    const scan = record(value);
    if (typeof scan?.scope !== "string" || !Object.hasOwn(knownScopes, scan.scope) || scan.coverage !== "bounded_query_only"
        || !(scanStates as readonly unknown[]).includes(scan.status) || !Array.isArray(scan.notices) || scan.notices.length > 40
        || ((scan.status === "unavailable" || scan.status === "no_matching_notices") && scan.notices.length !== 0))
      throw new Error("The report only accepts bounded Bitget notice scanner exports.");
    const scope = scan.scope as ScanScope;
    const w = record(scan.window);
    const from = clock(w?.from), through = clock(w?.through);
    const windowMs = from !== null && through !== null && through <= asOfMs && from < through
      && through - from <= 14 * 86_400_000 ? { from, through } : null;
    const window = windowMs ? { from: new Date(windowMs.from).toISOString(), through: new Date(windowMs.through).toISOString() } : null;
    if (scan.window != null && !window) throw new Error("A supplied scan window is invalid or falls after the replay cutoff.");
    for (const rawNotice of scan.notices) {
      const n = readNotice(rawNotice, scope, asOfMs);
      const listedAt = n ? clock(n.notice.publishedAt ?? n.notice.displayTime) : null;
      if (!n || (windowMs && (listedAt === null || windowMs.from > listedAt || windowMs.through < listedAt))) {
        invalidNotices++;
        const rejected = record(rawNotice);
        if (rejected?.kind === knownScopes[scope][1] && rejected.provider === "Bitget" && typeof rejected.noticeId === "string"
            && /^\d{1,30}$/.test(rejected.noticeId)) {
          malformed.add(rejected.noticeId);
          if (byId.delete(rejected.noticeId)) conflicting.add(rejected.noticeId);
        }
        continue;
      }
      const id = n.notice.id;
      if (conflicting.has(id)) continue;
      const existing = byId.get(id);
      if (malformed.has(id) || (existing && !sameNotice(existing, n))) { byId.delete(id); conflicting.add(id); }
      else if (!existing || n.notice.capturedAt < existing.notice.capturedAt) byId.set(id, n);
    }
    return { scope, status: scan.status as ScanStatus, inputNoticeCount: scan.notices.length, window };
  });
  const review = readLocalArticleScopes(articleScopes, asOfMs);
  const usedArticleIds = new Set<string>();
  const records: ReportRecord[] = [];
  for (const row of [...byId.values()].sort((a, b) => a.notice.id.localeCompare(b.notice.id))) {
    const { notice, symbols } = row;
    let scope = row.scope;
    let scopeBasis: ReportRecord["scopeBasis"] = scope ? "notice_product_scope" : null;
    let scopeEvidence: ArticleEvidence | null = null;
    const reviewed = review.reviewed.get(notice.id);
    if (reviewed && !scope && row.sourceType === "coin_listings" && row.subtype === "futures"
      && notice.kind === "listing_announcement" && futuresTitle.test(notice.title) && !spotTitle.test(notice.title) && !conflictingFuturesTitle(notice.title)
      && (notice.publishedAt === null || reviewed.reviewedAt >= notice.publishedAt)
      && reviewed.title === notice.title.replace(/\s+/g, " ").trim() && sameSymbols(reviewed.bodyNativeSymbols, symbols)) {
      scope = "USDT-FUTURES";
      scopeBasis = "supplied_public_article_terms";
      scopeEvidence = { url: reviewed.url, reviewedAt: reviewed.reviewedAt, provenance: "operator_supplied_not_independently_authenticated" };
      usedArticleIds.add(notice.id);
    }
    for (const symbol of symbols.length ? symbols : [null]) {
      const join = symbol && nativeSymbol.test(symbol) && scope ? catalogFor(state, scope, symbol, asOfMs) : null;
      const catalog = join?.catalog ?? null;
      const match = join?.match ?? (symbol ? "notice_scope_unresolved" : "no_exact_native_symbol");
      let temporalRelation: ReportRecord["temporalRelation"] = !notice.publishedAt ? "notice_release_clock_unverified" : "no_catalog_clock";
      if (catalog && notice.publishedAt) {
        const receivedAfter = catalog.observedAt >= notice.publishedAt, providerAfter = catalog.providerAt >= notice.publishedAt;
        temporalRelation = receivedAfter !== providerAfter ? "source_clocks_disagree"
          : receivedAfter ? "catalog_observation_on_or_after_release" : "catalog_observation_before_release";
      }
      records.push({ notice, symbol, scope, scopeBasis, scopeEvidence, catalog, match, temporalRelation,
        listingOutcome: "unverified", delistingOutcome: "unverified", executionEligibility: "unverified" });
    }
  }
  return { schema: "tidelight.bitget-listing-evidence-report/v1", asOf: new Date(asOfMs).toISOString(), evidenceBasis: "local_captures_only",
    coverage, records, omitted: { invalidNotices, conflictingNoticeIds: conflicting.size },
    articleScopeValidation: { invalid: review.invalid, conflictingArticleIds: review.conflictingArticleIds,
      used: usedArticleIds.size, unmatched: review.reviewed.size - usedArticleIds.size },
    confirmedListings: 0, confirmedDelistings: 0 } as const;
}
