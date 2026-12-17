const types = [
  "us_equity", "us_etf", "reality_token", "stock_token", "us_stock_perpetual", "us_etf_perpetual",
  "crypto_spot", "crypto_perpetual", "stock_option", "index", "unknown",
] as const;
const assetClasses = ["equity", "etf", "crypto", "index", "other", "unknown"] as const;
const flags = [
  "leveraged", "inverse", "tokenized", "synthetic", "limited_liquidity", "settlement_uncertain",
  "underlying_unverified", "eligibility_unverified", "session_unverified",
] as const;
const sourceKinds = ["catalog", "quote", "reference", "session", "corporate_action", "options_chain"] as const;

function member<T extends string>(value: unknown, choices: readonly T[]): T {
  const key = choices.find(choice => choice === value);
  if (!key) throw new TypeError("Expected a recognized v1 instrument field.");
  return key;
}

export type MarketInstrumentIdentity = Readonly<{
  providerId: string;
  venueId: string | null;
  venueProductId: string | null;
  nativeInstrumentId: string;
}>;

export type MarketInstrumentSource = Readonly<{
  kind: (typeof sourceKinds)[number];
  sourceUrl: string;
  observedAt: string;
  providerTimestamp: string | null;
  effectiveAt: string | null;
  publisher?: string | null;
  recordId?: string | null;
  contentDigest?: string | null;
}>;

export type MarketInstrumentReference = MarketInstrumentIdentity & Readonly<{
  id: string;
  instrumentType: (typeof types)[number];
  underlying: Readonly<{ assetId: string; symbol: string; assetClass: (typeof assetClasses)[number] }> | null;
  quoteCurrency: string | null;
  settlementCurrency: string | null;
  baseUnit: string | null;
  priceUnit: string | null;
  venueStatus: string | null;
  riskFlags: readonly (typeof flags)[number][];
  evidence: readonly MarketInstrumentSource[];
}>;

export type MarketInstrumentIndex = Readonly<{
  size: number;
  get(identity: MarketInstrumentIdentity): MarketInstrumentReference | null;
  forUnderlying(assetId: string): readonly MarketInstrumentReference[];
}>;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Expected an instrument record.");
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new TypeError("Expected a nonempty instrument field.");
  return value;
}

function nullable(value: unknown): string | null {
  return value === null ? null : text(value);
}

function identityOf(row: Record<string, unknown>): MarketInstrumentIdentity {
  return {
    providerId: text(row.providerId), venueId: nullable(row.venueId),
    venueProductId: nullable(row.venueProductId), nativeInstrumentId: text(row.nativeInstrumentId),
  };
}

export function marketInstrumentId(identity: MarketInstrumentIdentity): string {
  const { providerId, venueId, venueProductId, nativeInstrumentId } = identityOf(record(identity));
  const segments = [providerId.trim().toLowerCase(), venueId?.trim().toLowerCase() ?? "", venueProductId?.trim() ?? "", nativeInstrumentId];
  try {
    return segments.map(encodeURIComponent).join(":");
  } catch {
    throw new TypeError("Instrument identity must be valid Unicode.");
  }
}

function underlyingId(value: unknown): string {
  const id = text(value);
  if (id !== id.trim() || !/^[a-z][a-z\d._-]*:.+$/i.test(id)) throw new TypeError("Expected a namespaced asset ID, not a ticker.");
  return id;
}

function clock(value: unknown): string {
  const stamp = text(value);
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(stamp);
  if (!match || stamp.startsWith("0000-") || !Number.isFinite(Date.parse(stamp))
    || new Date(match[1]).toISOString().slice(0, 10) !== match[1]) {
    throw new TypeError("Expected a dated source clock with a timezone.");
  }
  return stamp;
}

function sourceAddress(value: unknown): string {
  const address = text(value);
  try {
    const url = new URL(address);
    if (/^https:\/\//i.test(address) && url.protocol === "https:" && !url.username && !url.password) return address;
  } catch {
    throw new TypeError("Expected a valid instrument source URL.");
  }
  throw new TypeError("Expected an HTTPS source URL without credentials.");
}

function source(value: unknown): MarketInstrumentSource {
  const { kind, sourceUrl, observedAt, providerTimestamp, effectiveAt, publisher, recordId, contentDigest } = record(value);
  if (contentDigest != null && (typeof contentDigest !== "string" || !/^[a-f0-9]{64}$/i.test(contentDigest))) {
    throw new TypeError("Expected a SHA-256 source digest.");
  }
  return Object.freeze({
    kind: member(kind, sourceKinds), sourceUrl: sourceAddress(sourceUrl), observedAt: clock(observedAt),
    providerTimestamp: providerTimestamp === null ? null : clock(providerTimestamp),
    effectiveAt: effectiveAt === null ? null : clock(effectiveAt),
    ...(publisher !== undefined && { publisher: nullable(publisher) }),
    ...(recordId !== undefined && { recordId: nullable(recordId) }),
    ...(contentDigest !== undefined && { contentDigest }),
  });
}

function project(value: unknown): MarketInstrumentReference {
  const row = record(value);
  const identity = identityOf(row);
  const id = marketInstrumentId(identity);
  if (row.schemaVersion !== "tidelight.market-instrument/v1" || row.id !== id) {
    throw new TypeError("Expected a v1 descriptor with a matching instrument ID.");
  }
  const asset = row.underlying === null ? null : record(row.underlying);
  if (!Array.isArray(row.riskFlags) || new Set(row.riskFlags).size !== row.riskFlags.length) throw new TypeError("Expected distinct risk flags.");
  if (!Array.isArray(row.evidence) || !row.evidence.length) throw new TypeError("Expected instrument evidence.");
  return Object.freeze({
    ...identity, id, instrumentType: member(row.instrumentType, types),
    underlying: asset && Object.freeze({ assetId: underlyingId(asset.assetId), symbol: text(asset.symbol), assetClass: member(asset.assetClass, assetClasses) }),
    quoteCurrency: nullable(row.quoteCurrency), settlementCurrency: nullable(row.settlementCurrency),
    baseUnit: nullable(row.baseUnit ?? null), priceUnit: nullable(row.priceUnit ?? null), venueStatus: nullable(row.venueStatus),
    riskFlags: Object.freeze(Array.from(row.riskFlags, flag => member(flag, flags))),
    evidence: Object.freeze(Array.from(row.evidence, source)),
  });
}

export function indexMarketInstruments(descriptors: readonly unknown[]): MarketInstrumentIndex {
  if (!Array.isArray(descriptors)) throw new TypeError("Expected an array of instrument descriptors.");
  const byId = new Map<string, MarketInstrumentReference>();
  const byAsset = new Map<string, MarketInstrumentReference[]>();
  for (const descriptor of descriptors) {
    const ref = project(descriptor);
    if (byId.has(ref.id)) throw new TypeError("Duplicate market instrument ID. Resolve conflicting snapshots before indexing.");
    byId.set(ref.id, ref);
    if (!ref.underlying || ref.riskFlags.includes("underlying_unverified")) continue;
    const key = ref.underlying.assetId;
    const group = byAsset.get(key) ?? [];
    group.push(ref);
    byAsset.set(key, group);
  }
  return Object.freeze({
    size: byId.size,
    get: (identity: MarketInstrumentIdentity) => byId.get(marketInstrumentId(identity)) ?? null,
    forUnderlying: (assetId: string) => Object.freeze(byAsset.get(underlyingId(assetId)) ?? []),
  });
}
