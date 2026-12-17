import {
  buildMarketInstrumentId,
  isMarketInstrumentDescriptorV1,
  type MarketAssetClass,
  type MarketInstrumentDescriptorV1,
  type MarketInstrumentRiskFlag,
} from "./market-instrument-schema.ts";
import { dedupeMarketInstrumentDescriptors } from "./market-instrument-registry.ts";
import { BITGET_SPOT_LISTING_PATH, readBitgetSpotListingJson } from "./bitget-spot-listing-cache.ts";
import { BITGET_CATALOG_MAX_AGE_MS } from "./bitget-catalog-clock.ts";

const API = "https://api.bitget.com/api/v3";
const API_DOCS = "https://www.bitget.com/docs/catalog/market/market-data";
const REALITY_DOCS = "https://www.bitget.com/docs/catalog/reality/market-data";
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_STALE_MS = 7 * 24 * 60 * 60 * 1000;
const FUTURE_SKEW_MS = 5 * 60 * 1000;

type InstrumentType = MarketInstrumentDescriptorV1["instrumentType"];
type AssetClass = MarketAssetClass;
type RiskFlag = MarketInstrumentRiskFlag;

export type BitgetCatalogDescriptor = MarketInstrumentDescriptorV1;

export type BitgetCatalogSourceRecord = {
  category: string;
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  fullName: string | null;
  instrumentType: string | null;
  symbolType: string | null;
  marketRegion: string | null;
  isin: string | null;
  isReality: string | null;
  isRwa: string | null;
  status: string | null;
  type: string | null;
  minLeverage: string | null;
  maxLeverage: string | null;
  launchTime: string | null;
  underlyingCode: string | null;
  underlyingExposure: { dailyTarget: string; direction: "long" | "inverse"; sourceUrl: string; publisher: string } | null;
  rawProviderRecord: Record<string, unknown>;
};

export type BitgetCatalogFeedStatus = "available" | "stale" | "empty" | "rate_limited" | "unavailable";

export type BitgetInstrumentCatalog = {
  provider: "Bitget";
  status: "available" | "partial" | "stale" | "empty" | "unavailable";
  observedAt: string;
  providerTimestamp: string | null;
  staleAfterMs: number;
  sourceStatus: { spot: BitgetCatalogFeedStatus; usdtFutures: BitgetCatalogFeedStatus; reality: BitgetCatalogFeedStatus };
  sourceUrls: { instruments: string; realityStockInfo: string; docs: string; realityDocs: string };
  coverage: {
    total: number;
    realityTokens: number;
    stockTokens: number;
    stockPerpetuals: number;
    etfPerpetuals: number;
    online: number;
    leveraged: number;
    inverse: number;
    unclassified: number;
    underlyingUnverified: number;
    sectorUnavailable: number;
  };
  instruments: Array<{ instrument: BitgetCatalogDescriptor; sourceRecord: BitgetCatalogSourceRecord }>;
  warnings: string[];
};

type BitgetApiEnvelope<T> = { code: string; msg?: string; requestTime?: number | string; data: T };
type InstrumentRow = {
  [key: string]: unknown;
  category?: unknown;
  symbol?: unknown;
  baseCoin?: unknown;
  quoteCoin?: unknown;
  fullName?: unknown;
  instrumentType?: unknown;
  symbolType?: unknown;
  marketRegion?: unknown;
  isin?: unknown;
  isReality?: unknown;
  isRwa?: unknown;
  status?: unknown;
  type?: unknown;
  minLeverage?: unknown;
  maxLeverage?: unknown;
  launchTime?: unknown;
};
type RealityStockInfo = { symbol?: unknown; code?: unknown };
type InstrumentCategory = "SPOT" | "USDT-FUTURES";
export type BitgetCatalogObservationIntegrity = Readonly<Record<InstrumentCategory, "clear" | "identity_conflict" | "invalid_evidence">>;
const catalogObservationIntegrity = new WeakMap<BitgetInstrumentCatalog, BitgetCatalogObservationIntegrity>();
type FeedValue<T> = { rows: T[]; providerTimestamp: number | null; observedAt: number; requestStartedAt: number; requestOrder: number };
type CacheState = { spot?: FeedValue<InstrumentRow>; futures?: FeedValue<InstrumentRow>; reality?: FeedValue<RealityStockInfo> };

const lastGood: CacheState = {};
let moduleCache: { value: BitgetInstrumentCatalog; expiresAt: number; requestStartedAt: number; requestOrder: number } | null = null;
let lastRequestOrder = 0;
let normalCatalogRefresh: Promise<BitgetInstrumentCatalog> | null = null;

const verifiedEtfExposureByIdentity: Record<string, { dailyTarget: string; direction: "long" | "inverse"; sourceUrl: string; publisher: string }> = {
  "USDT-FUTURES:NVDUSDT:US38747R6291": { dailyTarget: "−2x daily", direction: "inverse", sourceUrl: "https://graniteshares.com/etfs/nvd/", publisher: "GraniteShares" },
  "USDT-FUTURES:NVDLUSDT:US38747R8271": { dailyTarget: "2x daily", direction: "long", sourceUrl: "https://graniteshares.com/etfs/nvdl/", publisher: "GraniteShares" },
  "USDT-FUTURES:TSLLUSDT:US25460G2865": { dailyTarget: "2x daily", direction: "long", sourceUrl: "https://www.direxion.com/product/daily-tsla-bull-and-bear-leveraged-single-stock-etfs", publisher: "Direxion" },
  "USDT-FUTURES:GGLLUSDT:US25461A8412": { dailyTarget: "2x daily", direction: "long", sourceUrl: "https://www.direxion.com/product/daily-googl-bull-and-bear-leveraged-single-stock-etfs", publisher: "Direxion" },
  "USDT-FUTURES:AMZUUSDT:US25461A8586": { dailyTarget: "2x daily", direction: "long", sourceUrl: "https://www.direxion.com/single-stock-etfs", publisher: "Direxion" },
  "USDT-FUTURES:METUUSDT:US25461A8099": { dailyTarget: "2x daily", direction: "long", sourceUrl: "https://www.direxion.com/single-stock-etfs", publisher: "Direxion" },
  "USDT-FUTURES:AAPUUSDT:US25461A8743": { dailyTarget: "2x daily", direction: "long", sourceUrl: "https://www.direxion.com/single-stock-etfs", publisher: "Direxion" },
  "USDT-FUTURES:MSFUUSDT:US25461A8669": { dailyTarget: "2x daily", direction: "long", sourceUrl: "https://www.direxion.com/single-stock-etfs", publisher: "Direxion" },
  "USDT-FUTURES:TZAUSDT:US25461H3259": { dailyTarget: "3x daily", direction: "inverse", sourceUrl: "https://www.direxion.com/product/daily-small-cap-bull-bear-3x-etfs", publisher: "Direxion" },
};

export function resetBitgetInstrumentCatalogCache(): void {
  delete lastGood.spot;
  delete lastGood.futures;
  delete lastGood.reality;
  moduleCache = null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function exactNativeSymbol(value: unknown): string | null {
  return typeof value === "string" && value !== "" && value.trim() === value ? value : null;
}

function upper(value: unknown): string | null {
  return text(value)?.toUpperCase() ?? null;
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const numeric = Number(value);
  return Number.isSafeInteger(numeric) && numeric > 0 && Number.isFinite(new Date(numeric).getTime()) ? numeric : null;
}

function iso(value: number | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

function validIsin(value: unknown): string | null {
  const isin = upper(value);
  return isin && /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin) ? isin : null;
}

class BitgetCatalogError extends Error {
  readonly feedStatus: BitgetCatalogFeedStatus;

  constructor(message: string, feedStatus: BitgetCatalogFeedStatus) {
    super(message);
    this.feedStatus = feedStatus;
  }
}

async function fetchEnvelope<T>(path: string, fetcher: typeof fetch): Promise<BitgetApiEnvelope<T>> {
  const isBulkSpot = path === BITGET_SPOT_LISTING_PATH;
  let response: Response;
  try {
    response = await fetcher(`${API}${path}`, {
      headers: { Accept: "application/json" },
      ...(isBulkSpot ? { cache: "no-store" as const } : { next: { revalidate: CACHE_TTL_MS / 1000 } }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new BitgetCatalogError("Bitget catalog request failed before a response was received.", "unavailable");
  }
  if (response.status === 429) throw new BitgetCatalogError("Bitget catalog endpoint rate limited the request.", "rate_limited");
  if (!response.ok || (isBulkSpot && response.status !== 200)) throw new BitgetCatalogError(`Bitget catalog endpoint returned HTTP ${response.status}.`, "unavailable");
  let body: BitgetApiEnvelope<T>;
  try {
    body = (isBulkSpot ? await readBitgetSpotListingJson(response) : await response.json()) as BitgetApiEnvelope<T>;
  } catch {
    throw new BitgetCatalogError("Bitget catalog endpoint returned invalid JSON.", "unavailable");
  }
  if (!body || body.code !== "00000" || !Array.isArray(body.data)) {
    const code = text(body?.code) ?? "invalid";
    const status = code === "429" || code === "30005" ? "rate_limited" : "unavailable";
    throw new BitgetCatalogError(`Bitget catalog response ${code} was not a successful data array.`, status);
  }
  return body;
}

async function loadFeed<T>(path: string, fetcher: typeof fetch, clock: () => number, requestStartedAt: number, requestOrder: number): Promise<FeedValue<T>> {
  const body = await fetchEnvelope<T[]>(path, fetcher);
  const observedAt = clock();
  if (!Number.isSafeInteger(observedAt) || observedAt < requestStartedAt) {
    throw new BitgetCatalogError("Bitget catalog receipt time precedes the request or is unavailable.", "unavailable");
  }
  const providerTimestamp = parseTimestamp(body.requestTime);
  return { rows: body.data, providerTimestamp, observedAt, requestStartedAt, requestOrder };
}

async function loadInstrumentFeed(path: string, category: InstrumentCategory, fetcher: typeof fetch, clock: () => number, requestStartedAt: number, requestOrder: number) {
  const response = await loadFeed<InstrumentRow>(path, fetcher, clock, requestStartedAt, requestOrder);
  const rows = response.rows.filter(row => Boolean(row) && typeof row === "object" && !Array.isArray(row) && upper(row.category) === category);
  return { ...response, rows, categoryMismatchCount: response.rows.length - rows.length };
}

function wrongCategoryOnly(feed: Awaited<ReturnType<typeof loadInstrumentFeed>> | null) {
  return Boolean(feed?.categoryMismatchCount && feed.rows.length === 0);
}

function feedAgeStatus<T>(value: FeedValue<T> | undefined, now: number): BitgetCatalogFeedStatus {
  if (!value) return "unavailable";
  if (!value.rows.length) return "empty";
  if (value.providerTimestamp === null || value.providerTimestamp > now + FUTURE_SKEW_MS || now - value.providerTimestamp > BITGET_CATALOG_MAX_AGE_MS) return "stale";
  return "available";
}

function withinStaleLimit<T>(value: FeedValue<T>, now: number): boolean {
  const timestamp = value.providerTimestamp ?? value.observedAt;
  return timestamp <= now + FUTURE_SKEW_MS && now - timestamp <= MAX_STALE_MS;
}

function startedEarlier<T>(incoming: FeedValue<T>, current: FeedValue<T>) {
  return incoming.requestStartedAt < current.requestStartedAt
    || (incoming.requestStartedAt === current.requestStartedAt && incoming.requestOrder < current.requestOrder);
}

function preserveOrLoad<T>(fresh: FeedValue<T> | null, cached: FeedValue<T> | undefined, now: number, error: unknown): { value?: FeedValue<T>; status: BitgetCatalogFeedStatus; warning?: string } {
  if (fresh && fresh.rows.length > 0) {
    const status = feedAgeStatus(fresh, now);
    if (cached && withinStaleLimit(cached, now) && (startedEarlier(fresh, cached)
      || (cached.providerTimestamp !== null && (fresh.providerTimestamp === null || cached.providerTimestamp > fresh.providerTimestamp)))) {
      return { value: cached, status: "stale", warning: "Bitget returned an older or unclocked catalog snapshot; the newest prior observation is retained." };
    }
    if (status === "available") return { value: fresh, status };
    if (!withinStaleLimit(fresh, now)) {
      if (cached && withinStaleLimit(cached, now)) return { value: cached, status: "stale", warning: "Bitget returned a catalog older than seven days; the newest prior observation is retained." };
      return { status: "unavailable", warning: "Bitget returned a catalog older than seven days; no stale instruments are shown." };
    }
    if (!cached || !withinStaleLimit(cached, now)) return { value: fresh, status, warning: "Bitget catalog response is older than the six-hour freshness window." };
    return { value: fresh, status: "stale", warning: "Bitget catalog response is older than the six-hour freshness window." };
  }
  if (fresh && !fresh.rows.length) {
    if (cached && withinStaleLimit(cached, now)) return { value: cached, status: "stale", warning: "Bitget returned an empty catalog; the prior non-empty observation is retained." };
    return { status: "empty", warning: "Bitget returned an empty catalog feed." };
  }
  const feedStatus = error instanceof BitgetCatalogError ? error.feedStatus : "unavailable";
  const message = error instanceof Error ? error.message : "Bitget catalog request failed.";
  if (cached && withinStaleLimit(cached, now)) return { value: cached, status: "stale", warning: `${message} The prior catalog observation is retained.` };
  return { status: feedStatus, warning: message };
}

function stockInfoMap(rows: RealityStockInfo[]) {
  const records = new Map<string, RealityStockInfo>();
  const conflicting = new Set<string>();
  for (const row of rows) {
    const symbol = exactNativeSymbol(row?.symbol);
    const code = upper(row?.code);
    if (!symbol || !code || !/^[A-Z0-9][A-Z0-9._-]{0,23}$/.test(code) || conflicting.has(symbol)) continue;
    const prior = records.get(symbol);
    if (prior && upper(prior.code) !== code) {
      records.delete(symbol);
      conflicting.add(symbol);
    } else if (!prior) {
      records.set(symbol, row);
    }
  }
  return { records, conflictingCount: conflicting.size };
}

function typeFor(row: InstrumentRow): InstrumentType {
  const category = upper(row.category);
  const instrumentType = text(row.instrumentType)?.toLowerCase();
  const reality = text(row.isReality)?.toLowerCase();
  const region = upper(row.marketRegion);
  if (category === "SPOT" && instrumentType === "crypto") return "crypto_spot";
  if (category === "USDT-FUTURES" && instrumentType === "crypto") return "crypto_perpetual";
  if (category === "SPOT" && (instrumentType === "stock" || instrumentType === "etf") && reality === "yes") return "reality_token";
  if (category === "SPOT" && (instrumentType === "stock" || instrumentType === "etf") && reality === "no") return "stock_token";
  if (category === "USDT-FUTURES" && instrumentType === "stock" && region === "US" && text(row.type)?.toLowerCase() === "perpetual") return "us_stock_perpetual";
  if (category === "USDT-FUTURES" && instrumentType === "etf" && region === "US" && text(row.type)?.toLowerCase() === "perpetual") return "us_etf_perpetual";
  return "unknown";
}

function riskFlagsFor(instrumentType: InstrumentType, underlyingVerified: boolean, underlyingExposure: BitgetCatalogSourceRecord["underlyingExposure"], isPerpetual: boolean): RiskFlag[] {
  const flags: RiskFlag[] = ["eligibility_unverified"];
  if (instrumentType === "reality_token" || instrumentType === "stock_token") flags.push("tokenized");
  if (isPerpetual || (underlyingExposure && underlyingExposure.dailyTarget !== "1x daily")) flags.push("leveraged");
  if (underlyingExposure?.direction === "inverse") flags.push("inverse");
  if (!underlyingVerified) flags.push("underlying_unverified");
  return flags;
}

function evidenceUrl(category: string, symbol: string): string {
  return `${API}/market/instruments?${new URLSearchParams({ category, symbol }).toString()}`;
}

function mapInstrument(row: InstrumentRow, info: RealityStockInfo | undefined, observedAt: number, providerTimestamp: number | null, realityObservedAt: number | null, realityProviderTimestamp: number | null): { instrument: BitgetCatalogDescriptor; sourceRecord: BitgetCatalogSourceRecord } | null {
  const category = upper(row.category);
  const symbol = exactNativeSymbol(row.symbol);
  const baseCoin = text(row.baseCoin);
  const quoteCoin = text(row.quoteCoin);
  if (!category || !symbol || !baseCoin || !quoteCoin) return null;
  const instrumentType = typeFor(row);
  const rawInstrumentType = text(row.instrumentType)?.toLowerCase();
  const stockOrEtf = rawInstrumentType === "stock" || rawInstrumentType === "etf";
  const recognizedProduct = (category === "SPOT" && stockOrEtf)
    || (category === "USDT-FUTURES" && stockOrEtf && text(row.type)?.toLowerCase() === "perpetual");
  if (!recognizedProduct) return null;

  const isin = validIsin(row.isin);
  const realityBacked = instrumentType === "reality_token";
  const realityCode = realityBacked ? text(info?.code)?.toUpperCase() ?? null : null;
  const isPerpetual = category === "USDT-FUTURES" && text(row.type)?.toLowerCase() === "perpetual";
  const underlyingSymbol = realityBacked ? realityCode : isPerpetual ? upper(baseCoin) : null;
  const underlyingClass: AssetClass = rawInstrumentType === "etf" ? "etf" : "equity";
  const underlying = isin && underlyingSymbol
    ? { assetId: `isin:${isin}`, symbol: underlyingSymbol, assetClass: underlyingClass }
    : null;
  const underlierVerified = underlying !== null;
  const providerTimestampIso = iso(providerTimestamp);
  const observedAtIso = new Date(observedAt).toISOString();
  const rawStatus = text(row.status);
  const rawLeverage = text(row.maxLeverage);
  const maxLeverage = rawLeverage && /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rawLeverage) ? rawLeverage : null;
  const launchTime = parseTimestamp(row.launchTime);
  const exposureIdentity = `${category}:${upper(symbol)}:${isin ?? ""}`;
  const underlyingExposure = rawInstrumentType === "etf" && isPerpetual && isin ? verifiedEtfExposureByIdentity[exposureIdentity] ?? null : null;
  const identity = { providerId: "bitget", venueId: "bitget", venueProductId: category, nativeInstrumentId: symbol };
  let id: string;
  try {
    id = buildMarketInstrumentId(identity);
  } catch {
    return null;
  }
  const descriptor: BitgetCatalogDescriptor = {
    schemaVersion: "tidelight.market-instrument/v1",
    id,
    instrumentType,
    providerId: "bitget",
    venueId: "bitget",
    venueProductId: category,
    nativeInstrumentId: symbol,
    underlying,
    quoteCurrency: quoteCoin,
    baseUnit: baseCoin,
    priceUnit: quoteCoin,
    settlementCurrency: category === "USDT-FUTURES" ? quoteCoin : null,
    venueStatus: rawStatus,
    contract: category === "USDT-FUTURES" ? {
      multiplier: null,
      settlementType: "cash",
      expiryDate: null,
      strikePrice: null,
      optionType: null,
      maxLeverage,
      isInverse: null,
    } : null,
    riskFlags: riskFlagsFor(instrumentType, underlierVerified, underlyingExposure, isPerpetual),
    sector: null,
    evidence: [
      {
        kind: "catalog",
        sourceUrl: evidenceUrl(category, symbol),
        observedAt: observedAtIso,
        providerTimestamp: providerTimestampIso,
        effectiveAt: iso(launchTime),
        publisher: "Bitget",
        recordId: `${category}:${symbol}`,
      },
      ...(realityBacked && info ? [{
        kind: "reference" as const,
        sourceUrl: `${API}/reality/market/stock-info?${new URLSearchParams({ symbol }).toString()}`,
        observedAt: realityObservedAt === null ? observedAtIso : new Date(realityObservedAt).toISOString(),
        providerTimestamp: iso(realityProviderTimestamp),
        effectiveAt: null,
        publisher: "Bitget",
        recordId: `reality-stock-info:${symbol}`,
      }] : []),
      ...(underlyingExposure ? [{
        kind: "reference" as const,
        sourceUrl: underlyingExposure.sourceUrl,
        observedAt: observedAtIso,
        providerTimestamp: null,
        effectiveAt: null,
        publisher: underlyingExposure.publisher,
        recordId: `issuer-etf-risk:${isin}`,
      }] : []),
    ],
  };
  const sourceRecord: BitgetCatalogSourceRecord = {
    category,
    symbol,
    baseCoin,
    quoteCoin,
    fullName: text(row.fullName),
    instrumentType: text(row.instrumentType),
    symbolType: text(row.symbolType),
    marketRegion: text(row.marketRegion),
    isin,
    isReality: text(row.isReality),
    isRwa: text(row.isRwa),
    status: rawStatus,
    type: text(row.type),
    minLeverage: text(row.minLeverage),
    maxLeverage: rawLeverage,
    launchTime: text(row.launchTime),
    underlyingCode: realityCode,
    underlyingExposure,
    rawProviderRecord: { ...row },
  };
  if (!isMarketInstrumentDescriptorV1(descriptor)) return null;
  return { instrument: descriptor, sourceRecord };
}

function asFeedValue<T>(resolved: { value?: FeedValue<T>; status: BitgetCatalogFeedStatus; warning?: string }): FeedValue<T> | undefined {
  return resolved.value;
}

function combineStatus(statuses: BitgetCatalogFeedStatus[], instrumentCount: number): BitgetInstrumentCatalog["status"] {
  const instrumentStatuses = statuses.slice(0, 2);
  if (instrumentCount === 0 && instrumentStatuses.every(status => status === "empty")) return "empty";
  if (instrumentCount === 0 && instrumentStatuses.every(status => status === "unavailable" || status === "rate_limited" || status === "empty") && instrumentStatuses.some(status => status === "unavailable" || status === "rate_limited")) return "unavailable";
  if (statuses.every(status => status === "available")) return "available";
  if (statuses.every(status => status === "stale" || status === "empty")) return "stale";
  return "partial";
}

type CatalogOptions = { fetcher?: typeof fetch; now?: () => number; forceRefresh?: boolean };

export function getBitgetInstrumentCatalog(options: CatalogOptions = {}): Promise<BitgetInstrumentCatalog> {
  if (options.forceRefresh || options.fetcher || options.now) return loadBitgetInstrumentCatalog(options);
  if (!normalCatalogRefresh) normalCatalogRefresh = loadBitgetInstrumentCatalog(options).finally(() => { normalCatalogRefresh = null; });
  return normalCatalogRefresh;
}

export async function getBitgetCatalogObservation(options: CatalogOptions = {}) {
  const catalog = await getBitgetInstrumentCatalog(options);
  return {
    instruments: catalog.instruments,
    sourceStatus: catalog.sourceStatus,
    integrity: catalogObservationIntegrity.get(catalog) ?? { SPOT: "invalid_evidence", "USDT-FUTURES": "invalid_evidence" } as const,
  };
}

async function loadBitgetInstrumentCatalog(options: CatalogOptions): Promise<BitgetInstrumentCatalog> {
  const fetcher = options.fetcher ?? fetch;
  const clock = options.now ?? Date.now;
  const requestStartedAt = clock();
  if (!options.forceRefresh && moduleCache && requestStartedAt < moduleCache.expiresAt) return moduleCache.value;
  const requestOrder = ++lastRequestOrder;

  const spotPath = BITGET_SPOT_LISTING_PATH;
  const futuresPath = "/market/instruments?category=USDT-FUTURES";
  const realityPath = "/reality/market/stock-info";
  const [spotResult, futuresResult, realityResult] = await Promise.allSettled([
    loadInstrumentFeed(spotPath, "SPOT", fetcher, clock, requestStartedAt, requestOrder),
    loadInstrumentFeed(futuresPath, "USDT-FUTURES", fetcher, clock, requestStartedAt, requestOrder),
    loadFeed<RealityStockInfo>(realityPath, fetcher, clock, requestStartedAt, requestOrder),
  ]);
  const spotFresh = spotResult.status === "fulfilled" ? spotResult.value : null;
  const futuresFresh = futuresResult.status === "fulfilled" ? futuresResult.value : null;
  const realityFresh = realityResult.status === "fulfilled" ? realityResult.value : null;
  const completedAt = clock();
  const now = Math.max(requestStartedAt, spotFresh?.observedAt ?? requestStartedAt,
    futuresFresh?.observedAt ?? requestStartedAt, realityFresh?.observedAt ?? requestStartedAt,
    Number.isSafeInteger(completedAt) ? completedAt : requestStartedAt);
  const wrongSpot = wrongCategoryOnly(spotFresh);
  const wrongFutures = wrongCategoryOnly(futuresFresh);
  const wrongCategoryError = new BitgetCatalogError("Bitget catalog response contained no rows from the requested category.", "unavailable");
  const spot = preserveOrLoad(wrongSpot ? null : spotFresh, lastGood.spot, now, wrongSpot ? wrongCategoryError : spotResult.status === "rejected" ? spotResult.reason : null);
  const futures = preserveOrLoad(wrongFutures ? null : futuresFresh, lastGood.futures, now, wrongFutures ? wrongCategoryError : futuresResult.status === "rejected" ? futuresResult.reason : null);
  const reality = preserveOrLoad(realityFresh, lastGood.reality, now, realityResult.status === "rejected" ? realityResult.reason : null);

  if (spot.value && (!lastGood.spot || !startedEarlier(spot.value, lastGood.spot))) lastGood.spot = spot.value;
  if (futures.value && (!lastGood.futures || !startedEarlier(futures.value, lastGood.futures))) lastGood.futures = futures.value;
  if (reality.value && (!lastGood.reality || !startedEarlier(reality.value, lastGood.reality))) lastGood.reality = reality.value;
  const spotValue = asFeedValue(spot);
  const futuresValue = asFeedValue(futures);
  const realityValue = asFeedValue(reality);
  const { records: stockInfoBySymbol, conflictingCount: conflictingRealityCount } = stockInfoMap(realityValue?.rows ?? []);
  const categoryMismatchCount = (spotFresh?.categoryMismatchCount ?? 0) + (futuresFresh?.categoryMismatchCount ?? 0);
  const providerTimestamp = [spotValue?.providerTimestamp, futuresValue?.providerTimestamp, realityValue?.providerTimestamp]
    .filter((value): value is number => value !== null && value !== undefined)
    .sort((left, right) => right - left)[0] ?? null;
  const recordsForFeed = (value: FeedValue<InstrumentRow> | undefined, includeReality: boolean) => (value?.rows ?? []).map(row => {
    const symbol = exactNativeSymbol(row.symbol);
    const info = includeReality && symbol ? stockInfoBySymbol.get(symbol) : undefined;
    return mapInstrument(row, info, value?.observedAt ?? now, value?.providerTimestamp ?? null, realityValue?.observedAt ?? null, realityValue?.providerTimestamp ?? null);
  }).filter((item): item is NonNullable<typeof item> => item !== null);
  const mappedInstruments = [...recordsForFeed(spotValue, true), ...recordsForFeed(futuresValue, false)];
  const deduplicated = dedupeMarketInstrumentDescriptors(mappedInstruments.map(item => item.instrument));
  const sourceRowsById = new Map<string, typeof mappedInstruments>();
  for (const item of mappedInstruments) sourceRowsById.set(item.instrument.id, [...(sourceRowsById.get(item.instrument.id) ?? []), item]);
  const instruments = deduplicated.instruments
    .map(instrument => {
      const matchingRows = sourceRowsById.get(instrument.id) ?? [];
      const primary = matchingRows[0];
      if (!primary) return null;
      const duplicateProviderRecords = matchingRows.slice(1).map(item => item.sourceRecord.rawProviderRecord);
      return {
        instrument,
        sourceRecord: duplicateProviderRecords.length === 0
          ? primary.sourceRecord
          : {
            ...primary.sourceRecord,
            rawProviderRecord: { ...primary.sourceRecord.rawProviderRecord, duplicateProviderRecords },
          },
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((left, right) => {
      const order = (type: InstrumentType) => type === "reality_token" ? 0 : type === "stock_token" ? 1 : type === "us_stock_perpetual" ? 2 : type === "us_etf_perpetual" ? 3 : 4;
      return order(left.instrument.instrumentType) - order(right.instrument.instrumentType) || left.instrument.nativeInstrumentId.localeCompare(right.instrument.nativeInstrumentId);
    });
  const feedStatuses = [spot.status, futures.status, reality.status];
  const warnings = [...new Set([spot.warning, futures.warning, reality.warning].filter((item): item is string => Boolean(item)))];
  if (categoryMismatchCount > 0) warnings.push(`${categoryMismatchCount} Bitget instrument row(s) with a missing or mismatched endpoint category were omitted.`);
  if (conflictingRealityCount > 0) warnings.push(`Conflicting Reality reference rows left ${conflictingRealityCount} exact instrument identity/identities unverified.`);
  if (deduplicated.duplicates.length > 0) warnings.push("Duplicate Bitget product identities were merged; duplicate raw provider records are retained for audit.");
  for (const conflict of deduplicated.conflicts) warnings.push(`Conflicting Bitget records for ${conflict.instrumentId} were omitted: ${conflict.reason}.`);
  if (deduplicated.invalidCount > 0) warnings.push(`${deduplicated.invalidCount} invalid Bitget instrument descriptor(s) were omitted.`);
  if (reality.status === "empty" || reality.status === "unavailable" || reality.status === "rate_limited") warnings.push("Reality identity lookup is unavailable; affected token underlyings remain unverified.");
  const coverage = {
    total: instruments.length,
    realityTokens: instruments.filter(item => item.instrument.instrumentType === "reality_token").length,
    stockTokens: instruments.filter(item => item.instrument.instrumentType === "stock_token").length,
    stockPerpetuals: instruments.filter(item => item.instrument.instrumentType === "us_stock_perpetual").length,
    etfPerpetuals: instruments.filter(item => item.instrument.instrumentType === "us_etf_perpetual").length,
    online: instruments.filter(item => item.instrument.venueStatus?.toLowerCase() === "online").length,
    leveraged: instruments.filter(item => item.instrument.riskFlags.includes("leveraged")).length,
    inverse: instruments.filter(item => item.instrument.riskFlags.includes("inverse")).length,
    unclassified: instruments.filter(item => item.instrument.instrumentType === "unknown").length,
    underlyingUnverified: instruments.filter(item => item.instrument.underlying === null).length,
    sectorUnavailable: instruments.filter(item => item.instrument.sector === null).length,
  };
  let status = combineStatus(feedStatuses, instruments.length);
  if (status === "available" && (categoryMismatchCount > 0 || conflictingRealityCount > 0 || deduplicated.conflicts.length > 0 || deduplicated.invalidCount > 0)) status = "partial";
  if (status === "empty" && (spotResult.status === "rejected" || futuresResult.status === "rejected")) status = "unavailable";
  const observedAt = Math.max(spotValue?.observedAt ?? 0, futuresValue?.observedAt ?? 0, realityValue?.observedAt ?? 0) || now;
  const result: BitgetInstrumentCatalog = {
    provider: "Bitget",
    status,
    observedAt: new Date(observedAt).toISOString(),
    providerTimestamp: iso(providerTimestamp),
    staleAfterMs: BITGET_CATALOG_MAX_AGE_MS,
    sourceStatus: { spot: spot.status, usdtFutures: futures.status, reality: reality.status },
    sourceUrls: {
      instruments: `${API}/market/instruments`,
      realityStockInfo: `${API}/reality/market/stock-info`,
      docs: API_DOCS,
      realityDocs: REALITY_DOCS,
    },
    coverage,
    instruments,
    warnings,
  };
  const conflictingIds = new Set(deduplicated.conflicts.map(item => item.instrumentId));
  const scopeIntegrity = (category: InstrumentCategory, mismatches = 0): BitgetCatalogObservationIntegrity[InstrumentCategory] =>
    mappedInstruments.some(item => item.instrument.venueProductId === category && conflictingIds.has(item.instrument.id))
      ? "identity_conflict" : mismatches > 0 ? "invalid_evidence" : "clear";
  catalogObservationIntegrity.set(result, Object.freeze({
    SPOT: scopeIntegrity("SPOT", spotFresh?.categoryMismatchCount),
    "USDT-FUTURES": scopeIntegrity("USDT-FUTURES", futuresFresh?.categoryMismatchCount),
  }));
  if (instruments.length > 0 && status !== "unavailable" && (!moduleCache || requestStartedAt > moduleCache.requestStartedAt
    || (requestStartedAt === moduleCache.requestStartedAt && requestOrder > moduleCache.requestOrder))) {
    moduleCache = { value: result, expiresAt: requestStartedAt + CACHE_TTL_MS, requestStartedAt, requestOrder };
  }
  return result;
}
