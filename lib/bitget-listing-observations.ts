import type { BitgetInstrumentCatalog, BitgetCatalogFeedStatus, BitgetCatalogObservationIntegrity } from "./bitget-instrument-catalog.ts";
import { applyMarketInstrumentSnapshot, type MarketInstrumentRegistryEntry } from "./market-instrument-registry.ts";
import { isMarketInstrumentDescriptorV1, type MarketInstrumentDescriptorV1 } from "./market-instrument-schema.ts";

const API = "https://api.bitget.com/api/v3/market/instruments";
const categories = ["SPOT", "USDT-FUTURES"] as const;
type Category = typeof categories[number];
type ExactClock = { observedAt: string; providerTimestamp: string };
type SourceResult = BitgetCatalogFeedStatus | "invalid_evidence" | "out_of_order" | "identity_conflict";
const MAX_SNAPSHOT_AGE_MS = 30 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const bitgetStatuses = {
  listed: "listed_not_open",
  online: "online",
  limit_open: "opening_restricted",
  limit_close: "closing_restricted",
  offline: "offline_or_maintenance",
  restrictedapi: "api_restricted",
} as const;

export type BitgetObservedVenueStatus = typeof bitgetStatuses[keyof typeof bitgetStatuses];
export type BitgetListingObservationState = {
  schemaVersion: "tidelight.bitget-listing-observation/v1";
  clocks: Partial<Record<Category, ExactClock>>;
  lastGoodEntries: Record<string, MarketInstrumentRegistryEntry>;
};
type ListingStatusEvent = ExactClock & {
  id: string;
  kind: "first_seen" | "venue_status_changed";
  category: Category;
  instrumentId: string;
  nativeSymbol: string;
  status: BitgetObservedVenueStatus;
  previousStatus: BitgetObservedVenueStatus | null;
  delistingStatus: "unverified";
  sourceUrl: string;
};
type Result = {
  state: BitgetListingObservationState;
  sources: Record<Category, SourceResult>;
  events: ListingStatusEvent[];
};
type ObservationCatalog = Pick<BitgetInstrumentCatalog, "sourceStatus"> & {
  instruments: ReadonlyArray<{ instrument: unknown }>;
  integrity: BitgetCatalogObservationIntegrity;
};

function canonicalClock(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value ? parsed : null;
}

function statusFor(instrument: MarketInstrumentDescriptorV1 | undefined): BitgetObservedVenueStatus | null {
  const status = instrument?.venueStatus?.toLowerCase() ?? "";
  return Object.hasOwn(bitgetStatuses, status) ? bitgetStatuses[status as keyof typeof bitgetStatuses] : null;
}

function sourceUrlFor(category: Category, symbol?: string) {
  return API + "?" + new URLSearchParams({ category, ...(symbol === undefined ? {} : { symbol }) });
}

function exactProof(instrument: MarketInstrumentDescriptorV1, category: Category) {
  if (instrument.providerId !== "bitget" || instrument.venueId !== "bitget" || instrument.venueProductId !== category
      || instrument.nativeInstrumentId.trim() !== instrument.nativeInstrumentId) return null;
  const records = instrument.evidence.filter(value => value.kind === "catalog");
  const record = records.length === 1 ? records[0] : null;
  if (!record || record.publisher !== "Bitget" || record.recordId !== category + ":" + instrument.nativeInstrumentId
      || record.sourceUrl !== sourceUrlFor(category, instrument.nativeInstrumentId)) return null;
  const observedAtMs = canonicalClock(record.observedAt);
  const providerMs = canonicalClock(record.providerTimestamp);
  return observedAtMs !== null && providerMs !== null && record.providerTimestamp !== null
    ? { observedAt: record.observedAt, providerTimestamp: record.providerTimestamp, observedAtMs, providerMs }
    : null;
}

export function isBackedBitgetListingEntry(id: string, value: unknown): value is MarketInstrumentRegistryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<MarketInstrumentRegistryEntry>;
  const instrument = entry.instrument;
  if (!isMarketInstrumentDescriptorV1(instrument) || instrument.id !== id || statusFor(instrument) === null) return false;
  const category = instrument.venueProductId;
  if (category !== "SPOT" && category !== "USDT-FUTURES") return false;
  const proof = exactProof(instrument, category);
  if (!proof || proof.providerMs > proof.observedAtMs + MAX_FUTURE_SKEW_MS) return false;
  const sourceId = "bitget-catalog:" + category;
  return entry.observedAt === proof.observedAt && entry.providerTimestamp === proof.providerTimestamp &&
    entry.sourceId === sourceId && entry.sourceUrl === sourceUrlFor(category) &&
    entry.snapshotId === sourceId + ":" + proof.providerTimestamp;
}

export function applyBitgetCatalogObservation(
  previous: BitgetListingObservationState | null,
  catalog: ObservationCatalog,
  nowMs: number,
): Result {
  const clocks = { ...previous?.clocks };
  const lastGoodEntries = { ...previous?.lastGoodEntries };
  const result: Result = {
    state: { schemaVersion: "tidelight.bitget-listing-observation/v1", clocks, lastGoodEntries },
    sources: { SPOT: "unavailable", "USDT-FUTURES": "unavailable" },
    events: [],
  };
  if (!Number.isSafeInteger(nowMs) || nowMs <= 0 || !Array.isArray(catalog.instruments) || catalog.instruments.length > 16_000) return result;
  for (const category of categories) {
    const sourceStatus = catalog.sourceStatus[category === "SPOT" ? "spot" : "usdtFutures"];
    result.sources[category] = sourceStatus;
    if (sourceStatus !== "available") continue;
    const integrity = catalog.integrity?.[category];
    if (integrity !== "clear") {
      result.sources[category] = integrity === "identity_conflict" ? "identity_conflict" : "invalid_evidence";
      continue;
    }
    const rows: MarketInstrumentDescriptorV1[] = [];
    let clock: ReturnType<typeof exactProof> = null;
    let invalid = false;
    for (const { instrument } of catalog.instruments) {
      if (typeof instrument !== "object" || !instrument || !("venueProductId" in instrument) || instrument.venueProductId !== category) continue;
      if (!isMarketInstrumentDescriptorV1(instrument)) {
        invalid = true;
        break;
      }
      const proof = exactProof(instrument, category);
      if (!proof || (clock && (clock.observedAt !== proof.observedAt || clock.providerTimestamp !== proof.providerTimestamp))) {
        invalid = true;
        break;
      }
      clock = proof;
      rows.push(instrument);
    }
    if (invalid || (clock && (clock.observedAtMs > nowMs || clock.providerMs > clock.observedAtMs + MAX_FUTURE_SKEW_MS))) {
      result.sources[category] = "invalid_evidence";
      continue;
    }
    if (!clock) {
      result.sources[category] = "empty";
      continue;
    }
    if (nowMs - Math.min(clock.observedAtMs, clock.providerMs) > MAX_SNAPSHOT_AGE_MS) {
      result.sources[category] = "stale";
      continue;
    }
    const prior = clocks[category];
    if (prior && (clock.observedAt <= prior.observedAt || clock.providerTimestamp <= prior.providerTimestamp)) {
      result.sources[category] = "out_of_order";
      continue;
    }
    const sourceId = "bitget-catalog:" + category;
    const applied = applyMarketInstrumentSnapshot(lastGoodEntries, {
      sourceId,
      snapshotId: sourceId + ":" + clock.providerTimestamp,
      sourceUrl: sourceUrlFor(category),
      coverage: { providerId: "bitget", venueId: "bitget", venueProductId: category },
      observedAt: clock.observedAt,
      providerTimestamp: clock.providerTimestamp,
      outcome: "partial",
      staleAfterMs: MAX_SNAPSHOT_AGE_MS,
      instruments: rows,
    }, { nowMs, activeStatuses: ["online"], inactiveStatuses: [], absenceMeansInactive: false });
    if (applied.audit.conflictCount || applied.audit.invalidCount || applied.changes.some(change => change.type === "identity_conflict")) {
      result.sources[category] = "identity_conflict";
      continue;
    }
    if (!rows.some(instrument => statusFor(instrument) !== null)) {
      result.sources[category] = "invalid_evidence";
      continue;
    }
    const acceptedAt = { observedAt: clock.observedAt, providerTimestamp: clock.providerTimestamp };
    clocks[category] = acceptedAt;
    for (const id of new Set(rows.map(row => row.id))) {
      const currentState = applied.entries[id];
      if (currentState?.snapshotId !== sourceId + ":" + clock.providerTimestamp) continue;
      const instrument = currentState.instrument;
      const status = statusFor(instrument);
      const previousEntry = lastGoodEntries[id];
      const previousStatus = statusFor(previousEntry?.instrument);
      if (status === null) continue;
      lastGoodEntries[id] = currentState;
      if (previousStatus === status) continue;
      result.events.push({
        ...acceptedAt,
        id: JSON.stringify([id, clock.providerTimestamp, status]),
        kind: previousEntry ? "venue_status_changed" : "first_seen",
        category,
        instrumentId: id,
        nativeSymbol: instrument.nativeInstrumentId,
        status,
        previousStatus,
        delistingStatus: "unverified",
        sourceUrl: sourceUrlFor(category, instrument.nativeInstrumentId),
      });
    }
  }
  return result;
}
