import {
  buildMarketInstrumentId,
  isMarketInstrumentDescriptorV1,
  type MarketInstrumentDescriptorV1,
} from "./market-instrument-schema.ts";

export type MarketInstrumentListingStatus = "active" | "inactive" | "missing" | "unknown";
export type MarketInstrumentVerificationStatus = "verified" | "unknown";
export type MarketInstrumentFreshness = "fresh" | "stale" | "unknown";
export type MarketInstrumentSnapshotOutcome = "complete" | "partial" | "empty" | "stale" | "rate_limited" | "unavailable";

export type MarketInstrumentSnapshot = {
  snapshotId: string;
  sourceId: string;
  sourceUrl: string;
  coverage?: MarketInstrumentSnapshotCoverage;
  observedAt: string;
  providerTimestamp: string | null;
  outcome: MarketInstrumentSnapshotOutcome;
  staleAfterMs: number;
  instruments: unknown[];
};

export type MarketInstrumentSnapshotCoverage = {
  providerId: string;
  venueId?: string | null;
  venueProductId?: string | null;
};

export type MarketInstrumentRegistryEntry = {
  instrument: MarketInstrumentDescriptorV1;
  listingStatus: MarketInstrumentListingStatus;
  verificationStatus: MarketInstrumentVerificationStatus;
  freshness: MarketInstrumentFreshness;
  providerFreshness: MarketInstrumentFreshness;
  reason: string | null;
  observedAt: string | null;
  providerTimestamp: string | null;
  sourceId: string | null;
  sourceUrl: string | null;
  snapshotId: string | null;
  lastVerifiedStatus: "active" | "inactive" | null;
  lastVerifiedAt: string | null;
  lastVerifiedProviderTimestamp: string | null;
};

export type MarketInstrumentRegistryChange = {
  id: string;
  type: "listed" | "reappeared" | "delisted" | "inactive_observed" | "status_changed"
    | "missing" | "verification_lost" | "duplicate_identity_merged" | "identity_conflict"
    | "invalid_instrument_ignored" | "invalid_snapshot" | "out_of_order_snapshot_ignored";
  instrumentId: string | null;
  fromStatus: MarketInstrumentListingStatus | null;
  toStatus: MarketInstrumentListingStatus | null;
  reason: string | null;
  sourceId: string | null;
  sourceUrl: string | null;
  snapshotId: string | null;
  observedAt: string | null;
};

export type MarketInstrumentSnapshotAudit = {
  snapshotId: string | null;
  sourceId: string | null;
  sourceUrl: string | null;
  outcome: MarketInstrumentSnapshotOutcome;
  freshness: MarketInstrumentFreshness;
  providerFreshness: MarketInstrumentFreshness;
  observedAt: string | null;
  providerTimestamp: string | null;
  inputCount: number;
  acceptedCount: number;
  duplicateCount: number;
  conflictCount: number;
  invalidCount: number;
};

export type MarketInstrumentRegistryResult = {
  entries: Record<string, MarketInstrumentRegistryEntry>;
  audit: MarketInstrumentSnapshotAudit;
  changes: MarketInstrumentRegistryChange[];
};

export type MarketInstrumentRegistryOptions = {
  nowMs: number;
  activeStatuses: readonly string[];
  inactiveStatuses: readonly string[];
  absenceMeansInactive?: boolean;
};

export type MarketInstrumentDedupeResult = {
  instruments: MarketInstrumentDescriptorV1[];
  duplicates: Array<{ instrumentId: string; count: number }>;
  conflicts: Array<{ instrumentId: string; reason: string }>;
  invalidCount: number;
};

const SNAPSHOT_OUTCOMES = new Set<MarketInstrumentSnapshotOutcome>([
  "complete", "partial", "empty", "stale", "rate_limited", "unavailable",
]);
const FUTURE_SKEW_MS = 5 * 60 * 1000;

function timestampMs(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, zone, zoneHourText, zoneMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31
    || Number(hourText) > 23 || Number(minuteText) > 59 || Number(secondText ?? "0") > 59
    || (zone !== "Z" && (Number(zoneHourText) > 23 || Number(zoneMinuteText) > 59))) return null;
  const calendarDate = new Date(0);
  calendarDate.setUTCHours(0, 0, 0, 0);
  calendarDate.setUTCFullYear(year, month - 1, day);
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function sameKnownValue(left: unknown, right: unknown, normalize: (value: unknown) => unknown = value => value): boolean {
  if (left === null || left === undefined || right === null || right === undefined) return true;
  return normalize(left) === normalize(right);
}

function normalizedCurrency(value: unknown): unknown {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}

function sameUnderlying(left: MarketInstrumentDescriptorV1["underlying"], right: MarketInstrumentDescriptorV1["underlying"]): boolean {
  return left === null || right === null
    || (left.assetId === right.assetId && left.symbol === right.symbol && left.assetClass === right.assetClass);
}

function sameSector(left: MarketInstrumentDescriptorV1["sector"], right: MarketInstrumentDescriptorV1["sector"]): boolean {
  return left === null || right === null
    || (left.taxonomyId === right.taxonomyId && left.sectorId === right.sectorId && left.name === right.name);
}

function descriptorConflict(left: MarketInstrumentDescriptorV1, right: MarketInstrumentDescriptorV1, compareStatus: boolean): string | null {
  if (left.id !== right.id || buildMarketInstrumentId(left) !== buildMarketInstrumentId(right)) return "identity key mismatch";
  if (left.instrumentType !== right.instrumentType && left.instrumentType !== "unknown" && right.instrumentType !== "unknown") return "instrument type mismatch";
  if (!sameKnownValue(left.quoteCurrency, right.quoteCurrency, normalizedCurrency)) return "quote currency mismatch";
  if (!sameKnownValue(left.settlementCurrency, right.settlementCurrency, normalizedCurrency)) return "settlement currency mismatch";
  if (!sameKnownValue(left.baseUnit, right.baseUnit)) return "base unit mismatch";
  if (!sameKnownValue(left.priceUnit, right.priceUnit)) return "price unit mismatch";
  if (!sameUnderlying(left.underlying, right.underlying)) return "underlying identity mismatch";
  if (!sameSector(left.sector, right.sector)) return "sector identity mismatch";
  if (compareStatus && !sameKnownValue(left.venueStatus, right.venueStatus, value => String(value).trim().toLowerCase())) return "venue status mismatch";
  if (compareStatus && left.contract && right.contract) {
    for (const key of ["multiplier", "settlementType", "expiryDate", "strikePrice", "optionType", "maxLeverage", "isInverse"] as const) {
      if (!sameKnownValue(left.contract[key], right.contract[key])) return `contract ${key} mismatch`;
    }
  }
  return null;
}

function mergeDuplicateDescriptor(left: MarketInstrumentDescriptorV1, right: MarketInstrumentDescriptorV1): MarketInstrumentDescriptorV1 {
  const evidence = new Map<string, MarketInstrumentDescriptorV1["evidence"][number]>();
  for (const item of [...left.evidence, ...right.evidence]) {
    evidence.set(JSON.stringify([item.kind, item.sourceUrl, item.observedAt, item.providerTimestamp, item.effectiveAt, item.publisher, item.recordId, item.contentDigest]), item);
  }
  return {
    ...left,
    instrumentType: left.instrumentType === "unknown" ? right.instrumentType : left.instrumentType,
    underlying: left.underlying ?? right.underlying,
    sector: left.sector ?? right.sector,
    baseUnit: left.baseUnit ?? right.baseUnit,
    priceUnit: left.priceUnit ?? right.priceUnit,
    quoteCurrency: left.quoteCurrency ?? right.quoteCurrency,
    settlementCurrency: left.settlementCurrency ?? right.settlementCurrency,
    venueStatus: left.venueStatus ?? right.venueStatus,
    contract: left.contract && right.contract
      ? {
        multiplier: left.contract.multiplier ?? right.contract.multiplier,
        settlementType: left.contract.settlementType ?? right.contract.settlementType,
        expiryDate: left.contract.expiryDate ?? right.contract.expiryDate,
        strikePrice: left.contract.strikePrice ?? right.contract.strikePrice,
        optionType: left.contract.optionType ?? right.contract.optionType,
        maxLeverage: left.contract.maxLeverage ?? right.contract.maxLeverage,
        isInverse: left.contract.isInverse ?? right.contract.isInverse,
      }
      : left.contract ?? right.contract,
    riskFlags: [...new Set([...left.riskFlags, ...right.riskFlags])],
    evidence: [...evidence.values()].sort((a, b) => a.observedAt.localeCompare(b.observedAt) || a.sourceUrl.localeCompare(b.sourceUrl)),
  };
}

function isValidCoverage(value: unknown): value is MarketInstrumentSnapshotCoverage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const coverage = value as Partial<MarketInstrumentSnapshotCoverage>;
  if (typeof coverage.providerId !== "string" || !coverage.providerId.trim()) return false;
  if (coverage.venueId !== undefined && coverage.venueId !== null && (typeof coverage.venueId !== "string" || !coverage.venueId.trim())) return false;
  if (coverage.venueProductId !== undefined && coverage.venueProductId !== null && (typeof coverage.venueProductId !== "string" || !coverage.venueProductId.trim())) return false;
  return true;
}

function matchesCoverage(instrument: MarketInstrumentDescriptorV1, coverage: MarketInstrumentSnapshotCoverage | undefined): boolean {
  if (!coverage) return true;
  if (instrument.providerId.trim().toLowerCase() !== coverage.providerId.trim().toLowerCase()) return false;
  if (coverage.venueId !== undefined) {
    const instrumentVenue = instrument.venueId?.trim().toLowerCase() ?? null;
    const coverageVenue = coverage.venueId?.trim().toLowerCase() ?? null;
    if (instrumentVenue !== coverageVenue) return false;
  }
  if (coverage.venueProductId !== undefined) {
    const instrumentProduct = instrument.venueProductId?.trim() ?? null;
    const coverageProduct = coverage.venueProductId?.trim() ?? null;
    if (instrumentProduct !== coverageProduct) return false;
  }
  return true;
}

function snapshotCoversEntry(snapshot: MarketInstrumentSnapshot, entry: MarketInstrumentRegistryEntry): boolean {
  return entry.sourceId === snapshot.sourceId && matchesCoverage(entry.instrument, isValidCoverage(snapshot.coverage) ? snapshot.coverage : undefined);
}

function isOlderSnapshot(snapshot: MarketInstrumentSnapshot, entry: MarketInstrumentRegistryEntry, compareProviderClock: boolean): boolean {
  if (entry.sourceId !== snapshot.sourceId) return false;
  const incomingObservedAt = timestampMs(snapshot.observedAt);
  const previousObservedAt = timestampMs(entry.observedAt);
  const previousVerifiedAt = timestampMs(entry.lastVerifiedAt);
  if (incomingObservedAt !== null && previousObservedAt !== null && incomingObservedAt < previousObservedAt) return true;
  if (incomingObservedAt !== null && previousVerifiedAt !== null && incomingObservedAt < previousVerifiedAt) return true;
  if (!compareProviderClock) return false;
  const incomingProviderTimestamp = timestampMs(snapshot.providerTimestamp);
  if (incomingProviderTimestamp === null) return false;
  const previousProviderTimestamp = timestampMs(entry.providerTimestamp);
  const previousVerifiedProviderTimestamp = timestampMs(entry.lastVerifiedProviderTimestamp);
  if (previousProviderTimestamp !== null && incomingProviderTimestamp < previousProviderTimestamp) return true;
  if (previousVerifiedProviderTimestamp !== null && incomingProviderTimestamp < previousVerifiedProviderTimestamp) return true;
  return false;
}

export function dedupeMarketInstrumentDescriptors(values: readonly unknown[]): MarketInstrumentDedupeResult {
  const groups = new Map<string, MarketInstrumentDescriptorV1[]>();
  let invalidCount = 0;
  for (const value of values) {
    if (!isMarketInstrumentDescriptorV1(value)) {
      invalidCount += 1;
      continue;
    }
    const descriptor = value as MarketInstrumentDescriptorV1;
    const canonicalId = buildMarketInstrumentId(descriptor);
    groups.set(canonicalId, [...(groups.get(canonicalId) ?? []), descriptor]);
  }

  const instruments: MarketInstrumentDescriptorV1[] = [];
  const duplicates: MarketInstrumentDedupeResult["duplicates"] = [];
  const conflicts: MarketInstrumentDedupeResult["conflicts"] = [];
  for (const [instrumentId, group] of groups) {
    let merged = group[0];
    let conflict: string | null = null;
    for (const next of group.slice(1)) {
      conflict = descriptorConflict(merged, next, true);
      if (conflict) break;
      merged = mergeDuplicateDescriptor(merged, next);
    }
    if (conflict) {
      conflicts.push({ instrumentId, reason: conflict });
      continue;
    }
    instruments.push(merged);
    if (group.length > 1) duplicates.push({ instrumentId, count: group.length });
  }
  instruments.sort((left, right) => left.id.localeCompare(right.id));
  return { instruments, duplicates, conflicts, invalidCount };
}

function snapshotIsValid(snapshot: MarketInstrumentSnapshot): boolean {
  return Boolean(snapshot)
    && typeof snapshot.snapshotId === "string" && snapshot.snapshotId.trim() !== ""
    && typeof snapshot.sourceId === "string" && snapshot.sourceId.trim() !== ""
    && isHttpsUrl(snapshot.sourceUrl)
    && timestampMs(snapshot.observedAt) !== null
    && (snapshot.providerTimestamp === null || timestampMs(snapshot.providerTimestamp) !== null)
    && SNAPSHOT_OUTCOMES.has(snapshot.outcome)
    && Number.isSafeInteger(snapshot.staleAfterMs) && snapshot.staleAfterMs > 0
    && (snapshot.coverage === undefined || isValidCoverage(snapshot.coverage))
    && Array.isArray(snapshot.instruments)
    && (snapshot.outcome !== "empty" || snapshot.instruments.length === 0);
}

function evaluateFreshness(snapshot: MarketInstrumentSnapshot, nowMs: number): {
  freshness: MarketInstrumentFreshness;
  providerFreshness: MarketInstrumentFreshness;
  canUseRows: boolean;
  canVerifyAbsence: boolean;
  reason: string | null;
} {
  if (!Number.isSafeInteger(nowMs) || nowMs <= 0 || !snapshotIsValid(snapshot)) {
    return { freshness: "unknown", providerFreshness: "unknown", canUseRows: false, canVerifyAbsence: false, reason: "invalid_snapshot" };
  }
  if (snapshot.outcome === "rate_limited") return { freshness: "unknown", providerFreshness: "unknown", canUseRows: false, canVerifyAbsence: false, reason: "rate_limited" };
  if (snapshot.outcome === "unavailable") return { freshness: "unknown", providerFreshness: "unknown", canUseRows: false, canVerifyAbsence: false, reason: "provider_unavailable" };
  if (snapshot.outcome === "stale") return { freshness: "stale", providerFreshness: "stale", canUseRows: false, canVerifyAbsence: false, reason: "stale_snapshot" };

  const observedAtMs = timestampMs(snapshot.observedAt)!;
  if (observedAtMs > nowMs + FUTURE_SKEW_MS) {
    return { freshness: "unknown", providerFreshness: "unknown", canUseRows: false, canVerifyAbsence: false, reason: "invalid_snapshot_time" };
  }
  if (nowMs - observedAtMs > snapshot.staleAfterMs) {
    return { freshness: "stale", providerFreshness: snapshot.providerTimestamp === null ? "unknown" : "stale", canUseRows: false, canVerifyAbsence: false, reason: "stale_snapshot" };
  }

  let providerFreshness: MarketInstrumentFreshness = "unknown";
  if (snapshot.providerTimestamp !== null) {
    const providerTimestampMs = timestampMs(snapshot.providerTimestamp)!;
    if (providerTimestampMs > nowMs + FUTURE_SKEW_MS) {
      return { freshness: "unknown", providerFreshness: "unknown", canUseRows: false, canVerifyAbsence: false, reason: "invalid_provider_timestamp" };
    }
    providerFreshness = nowMs - providerTimestampMs > snapshot.staleAfterMs ? "stale" : "fresh";
    if (providerFreshness === "stale") {
      return { freshness: "stale", providerFreshness, canUseRows: false, canVerifyAbsence: false, reason: "stale_snapshot" };
    }
  }

  if (snapshot.outcome === "empty" || (snapshot.outcome === "complete" && snapshot.instruments.length === 0)) {
    return { freshness: "fresh", providerFreshness, canUseRows: false, canVerifyAbsence: false, reason: "empty_snapshot" };
  }

  return {
    freshness: "fresh",
    providerFreshness,
    canUseRows: true,
    canVerifyAbsence: snapshot.outcome === "complete",
    reason: null,
  };
}

function statusFor(instrument: MarketInstrumentDescriptorV1, options: MarketInstrumentRegistryOptions): "active" | "inactive" | "unknown" {
  const venueStatus = instrument.venueStatus?.trim().toLowerCase();
  if (!venueStatus) return "unknown";
  const active = options.activeStatuses.some(status => status.trim().toLowerCase() === venueStatus);
  const inactive = options.inactiveStatuses.some(status => status.trim().toLowerCase() === venueStatus);
  if (active && !inactive) return "active";
  if (inactive && !active) return "inactive";
  return "unknown";
}

function change(
  snapshot: MarketInstrumentSnapshot,
  type: MarketInstrumentRegistryChange["type"],
  instrumentId: string | null,
  fromStatus: MarketInstrumentListingStatus | null,
  toStatus: MarketInstrumentListingStatus | null,
  reason: string | null,
): MarketInstrumentRegistryChange {
  const sourceId = typeof snapshot?.sourceId === "string" ? snapshot.sourceId : null;
  const snapshotId = typeof snapshot?.snapshotId === "string" ? snapshot.snapshotId : null;
  return {
    id: JSON.stringify([sourceId, snapshotId, type, instrumentId, fromStatus, toStatus, reason]),
    type,
    instrumentId,
    fromStatus,
    toStatus,
    reason,
    sourceId,
    sourceUrl: isHttpsUrl(snapshot?.sourceUrl) ? snapshot.sourceUrl : null,
    snapshotId,
    observedAt: timestampMs(snapshot?.observedAt) === null ? null : snapshot.observedAt,
  };
}

function emptyAudit(snapshot: MarketInstrumentSnapshot, freshness: MarketInstrumentFreshness = "unknown", providerFreshness: MarketInstrumentFreshness = "unknown"): MarketInstrumentSnapshotAudit {
  return {
    snapshotId: typeof snapshot?.snapshotId === "string" ? snapshot.snapshotId : null,
    sourceId: typeof snapshot?.sourceId === "string" ? snapshot.sourceId : null,
    sourceUrl: isHttpsUrl(snapshot?.sourceUrl) ? snapshot.sourceUrl : null,
    outcome: SNAPSHOT_OUTCOMES.has(snapshot?.outcome) ? snapshot.outcome : "unavailable",
    freshness,
    providerFreshness,
    observedAt: timestampMs(snapshot?.observedAt) === null ? null : snapshot.observedAt,
    providerTimestamp: timestampMs(snapshot?.providerTimestamp) === null ? null : snapshot.providerTimestamp,
    inputCount: Array.isArray(snapshot?.instruments) ? snapshot.instruments.length : 0,
    acceptedCount: 0,
    duplicateCount: 0,
    conflictCount: 0,
    invalidCount: 0,
  };
}

function unknownEntry(
  prior: MarketInstrumentRegistryEntry,
  snapshot: MarketInstrumentSnapshot,
  freshness: MarketInstrumentFreshness,
  providerFreshness: MarketInstrumentFreshness,
  reason: string,
): MarketInstrumentRegistryEntry {
  const preserveOrderingClocks = reason === "invalid_snapshot"
    || reason === "invalid_snapshot_time"
    || reason === "invalid_provider_timestamp";
  return {
    ...prior,
    listingStatus: "unknown",
    verificationStatus: "unknown",
    freshness,
    providerFreshness,
    reason,
    observedAt: preserveOrderingClocks || timestampMs(snapshot?.observedAt) === null ? prior.observedAt : snapshot.observedAt,
    providerTimestamp: preserveOrderingClocks || timestampMs(snapshot?.providerTimestamp) === null ? prior.providerTimestamp : snapshot.providerTimestamp,
    sourceId: typeof snapshot?.sourceId === "string" ? snapshot.sourceId : prior.sourceId,
    sourceUrl: isHttpsUrl(snapshot?.sourceUrl) ? snapshot.sourceUrl : prior.sourceUrl,
    snapshotId: typeof snapshot?.snapshotId === "string" ? snapshot.snapshotId : prior.snapshotId,
  };
}

export function applyMarketInstrumentSnapshot(
  previousEntries: Readonly<Record<string, MarketInstrumentRegistryEntry>>,
  snapshot: MarketInstrumentSnapshot,
  options: MarketInstrumentRegistryOptions,
): MarketInstrumentRegistryResult {
  const entries: Record<string, MarketInstrumentRegistryEntry> = {};
  for (const [key, entry] of Object.entries(previousEntries ?? {})) {
    if (entry && isMarketInstrumentDescriptorV1(entry.instrument) && key === entry.instrument.id) entries[key] = entry;
  }
  const changes: MarketInstrumentRegistryChange[] = [];
  const freshness = snapshotIsValid(snapshot) ? evaluateFreshness(snapshot, options.nowMs) : evaluateFreshness({} as MarketInstrumentSnapshot, options.nowMs);
  const audit = emptyAudit(snapshot, freshness.freshness, freshness.providerFreshness);

  if (!snapshotIsValid(snapshot) || !Number.isSafeInteger(options.nowMs) || options.nowMs <= 0) {
    changes.push(change(snapshot, "invalid_snapshot", null, null, null, "invalid_snapshot"));
    audit.invalidCount = audit.inputCount;
    for (const [instrumentId, prior] of Object.entries(entries)) {
      if (!snapshotCoversEntry(snapshot, prior)) continue;
      entries[instrumentId] = unknownEntry(prior, snapshot, "unknown", "unknown", "invalid_snapshot");
      if (prior.verificationStatus === "verified" || prior.listingStatus !== "unknown") {
        changes.push(change(snapshot, "verification_lost", instrumentId, prior.listingStatus, "unknown", "invalid_snapshot"));
      }
    }
    return { entries, audit, changes };
  }

  const outsideCoverage = snapshot.instruments.filter(value => isMarketInstrumentDescriptorV1(value) && !matchesCoverage(value, snapshot.coverage));
  const scopedValues = snapshot.instruments.filter(value => !isMarketInstrumentDescriptorV1(value) || matchesCoverage(value, snapshot.coverage));
  const deduped = dedupeMarketInstrumentDescriptors(scopedValues);
  audit.invalidCount = deduped.invalidCount + outsideCoverage.length;
  audit.duplicateCount = deduped.duplicates.reduce((sum, duplicate) => sum + duplicate.count - 1, 0);
  audit.conflictCount = deduped.conflicts.length;
  const canUseRows = freshness.canUseRows;
  const outOfOrderIds = new Set(Object.entries(entries)
    .filter(([, entry]) => snapshotCoversEntry(snapshot, entry) && isOlderSnapshot(snapshot, entry, canUseRows))
    .map(([instrumentId]) => instrumentId));

  for (const instrumentId of outOfOrderIds) {
    const prior = entries[instrumentId];
    changes.push(change(snapshot, "out_of_order_snapshot_ignored", instrumentId, prior.listingStatus, prior.listingStatus, "snapshot_older_than_current_source_observation"));
  }

  for (const duplicate of deduped.duplicates) {
    changes.push(change(snapshot, "duplicate_identity_merged", duplicate.instrumentId, null, null, `${duplicate.count} identical product identities were merged with provenance retained.`));
  }
  for (const conflict of deduped.conflicts) {
    if (outOfOrderIds.has(conflict.instrumentId)) continue;
    changes.push(change(snapshot, "identity_conflict", conflict.instrumentId, entries[conflict.instrumentId]?.listingStatus ?? null, "unknown", conflict.reason));
    const prior = entries[conflict.instrumentId];
    if (prior && canUseRows) entries[conflict.instrumentId] = unknownEntry(prior, snapshot, freshness.freshness, freshness.providerFreshness, "identity_conflict");
  }
  if (audit.invalidCount > 0) {
    changes.push(change(snapshot, "invalid_instrument_ignored", null, null, null, `${audit.invalidCount} invalid or out-of-scope descriptor(s) were ignored.`));
  }

  const conflictIds = new Set(deduped.conflicts.map(conflict => conflict.instrumentId));
  const observedIds = new Set([
    ...outOfOrderIds,
    ...(canUseRows ? [...deduped.instruments.map(instrument => instrument.id), ...conflictIds] : []),
  ]);
  const canVerifyAbsence = freshness.canVerifyAbsence && freshness.freshness === "fresh" && audit.invalidCount === 0;

  if (canUseRows) {
    audit.acceptedCount = deduped.instruments.filter(instrument => !outOfOrderIds.has(instrument.id)).length;
    for (const instrument of deduped.instruments) {
      if (outOfOrderIds.has(instrument.id)) continue;
      const previous = entries[instrument.id];
      if (previous && descriptorConflict(previous.instrument, instrument, false)) {
        const reason = descriptorConflict(previous.instrument, instrument, false)!;
        entries[instrument.id] = unknownEntry(previous, snapshot, freshness.freshness, freshness.providerFreshness, "identity_conflict");
        changes.push(change(snapshot, "identity_conflict", instrument.id, previous.listingStatus, "unknown", reason));
        observedIds.add(instrument.id);
        continue;
      }

      const listingStatus = statusFor(instrument, options);
      const priorStatus = previous?.listingStatus ?? null;
      const lastVerifiedStatus = listingStatus === "active" || listingStatus === "inactive"
        ? listingStatus
        : previous?.lastVerifiedStatus ?? null;
      const current: MarketInstrumentRegistryEntry = {
        instrument,
        listingStatus,
        verificationStatus: listingStatus === "unknown" ? "unknown" : "verified",
        freshness: freshness.freshness,
        providerFreshness: freshness.providerFreshness,
        reason: listingStatus === "unknown" ? "unrecognized_venue_status" : null,
        observedAt: snapshot.observedAt,
        providerTimestamp: snapshot.providerTimestamp,
        sourceId: snapshot.sourceId,
        sourceUrl: snapshot.sourceUrl,
        snapshotId: snapshot.snapshotId,
        lastVerifiedStatus,
        lastVerifiedAt: listingStatus === "unknown" ? previous?.lastVerifiedAt ?? null : snapshot.observedAt,
        lastVerifiedProviderTimestamp: listingStatus === "unknown" ? previous?.lastVerifiedProviderTimestamp ?? null : snapshot.providerTimestamp,
      };
      entries[instrument.id] = current;
      observedIds.add(instrument.id);

      let eventType: MarketInstrumentRegistryChange["type"] | null = null;
      if (!previous && listingStatus === "active") eventType = "listed";
      else if (previous && listingStatus === "active" && (previous.listingStatus === "missing" || previous.lastVerifiedStatus === "inactive")) eventType = "reappeared";
      else if (listingStatus === "inactive" && previous?.lastVerifiedStatus === "active") eventType = "delisted";
      else if (previous && previous.listingStatus !== listingStatus) eventType = "status_changed";
      else if (!previous && listingStatus === "inactive") eventType = "inactive_observed";
      if (eventType) changes.push(change(snapshot, eventType, instrument.id, priorStatus, listingStatus, null));
    }
  }

  for (const [instrumentId, prior] of Object.entries(entries)) {
    if (!snapshotCoversEntry(snapshot, prior)) continue;
    if (observedIds.has(instrumentId)) continue;
    if (outOfOrderIds.has(instrumentId)) continue;
    if (canVerifyAbsence) {
      if (options.absenceMeansInactive === true) {
        entries[instrumentId] = {
          ...prior,
          listingStatus: "inactive",
          verificationStatus: "verified",
          freshness: freshness.freshness,
          providerFreshness: freshness.providerFreshness,
          reason: "absent_from_complete_snapshot",
          observedAt: snapshot.observedAt,
          providerTimestamp: snapshot.providerTimestamp,
          sourceId: snapshot.sourceId,
          sourceUrl: snapshot.sourceUrl,
          snapshotId: snapshot.snapshotId,
          lastVerifiedStatus: "inactive",
          lastVerifiedAt: snapshot.observedAt,
          lastVerifiedProviderTimestamp: snapshot.providerTimestamp,
        };
        if (prior.lastVerifiedStatus === "active" || prior.listingStatus === "active") {
          changes.push(change(snapshot, "delisted", instrumentId, prior.listingStatus, "inactive", "absent_from_complete_snapshot"));
        }
      } else {
        entries[instrumentId] = {
          ...prior,
          listingStatus: "missing",
          verificationStatus: "verified",
          freshness: freshness.freshness,
          providerFreshness: freshness.providerFreshness,
          reason: "absent_from_complete_snapshot",
          observedAt: snapshot.observedAt,
          providerTimestamp: snapshot.providerTimestamp,
          sourceId: snapshot.sourceId,
          sourceUrl: snapshot.sourceUrl,
          snapshotId: snapshot.snapshotId,
        };
        if (prior.listingStatus !== "missing") {
          changes.push(change(snapshot, "missing", instrumentId, prior.listingStatus, "missing", "absent_from_complete_snapshot"));
        }
      }
      continue;
    }

    const reason = freshness.reason
      ?? (snapshot.outcome === "partial" ? "partial_response" : audit.invalidCount > 0 ? "invalid_instrument_records" : "snapshot_unverified");
    const next = unknownEntry(prior, snapshot, freshness.freshness, freshness.providerFreshness, reason);
    entries[instrumentId] = next;
    if (prior.verificationStatus === "verified" || prior.listingStatus !== "unknown") {
      changes.push(change(snapshot, "verification_lost", instrumentId, prior.listingStatus, "unknown", reason));
    }
  }

  return { entries, audit, changes };
}
