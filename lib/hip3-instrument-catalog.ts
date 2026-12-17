import { createHash } from "node:crypto";
import { buildMarketInstrumentId, isMarketInstrumentDescriptorV1, type MarketInstrumentDescriptorV1 } from "./market-instrument-schema.ts";
import type { MarketInstrumentSnapshot } from "./market-instrument-registry.ts";

export const HIP3_INFO_ENDPOINT = "https://api.hyperliquid.xyz/info";
export const HIP3_CATALOG_POLICY = {
  activeStatuses: [],
  inactiveStatuses: ["delisted"],
  absenceMeansInactive: false,
} as const;

type Hip3Builder = {
  dex: string;
  deployer: string;
  oracleUpdater: string | null;
  directoryObservedAt: string;
};

type Hip3Market = {
  name: string;
  szDecimals: number;
  maxLeverage: number;
  marginTableId: number;
  collateralToken: number;
  onlyIsolated: boolean | null;
  marginMode: string | null;
  isDelisted: boolean | null;
};

type Hip3Entry = { instrument: MarketInstrumentDescriptorV1; sourceRecord: Hip3Market };
type Failure = "rate_limited" | "unavailable";
type InfoRequest = { type: "perpDexs" } | { type: "meta"; dex: string } | { type: "perpAnnotation"; coin: string };
type InfoResult = { status: "ok"; data: unknown } | { status: Failure };
type Hip3Annotation =
  | { status: "not_requested" }
  | { status: "not_in_catalog" | "not_provided" | Failure; coin: string }
  | {
    status: "provider_claim";
    coin: string;
    instrumentId: string;
    sourceUrl: string;
    observedAt: string;
    providerTimestamp: null;
    category: string;
    description: string;
  };

export type Hip3Catalog = {
  builder: Hip3Builder | null;
  snapshot: MarketInstrumentSnapshot;
  instruments: Hip3Entry[];
  rejectedRowCount: number;
  annotation: Hip3Annotation;
  commercialPermission: "review_required";
};

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function reportedFailure(row: Record<string, unknown>): boolean {
  return row.error != null || row.errors != null || row.success === false || row.ok === false
    || (row.status !== undefined && row.status !== "ok" && row.status !== "success");
}

function wrongBuilder(row: Record<string, unknown>, builder: Hip3Builder): boolean {
  return (row.dex !== undefined && row.dex !== builder.dex)
    || (row.deployer !== undefined && (typeof row.deployer !== "string" || row.deployer.toLowerCase() !== builder.deployer));
}

function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max
    && value.trim() === value && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value);
}

function isCoin(value: unknown, dex: string): value is string {
  return isText(value, 96) && value.startsWith(`${dex}:`) && /^[^:\s]+:[^:\s]+$/.test(value);
}

function nonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function stamp(now: () => number): string {
  const ms = now();
  if (!Number.isSafeInteger(ms) || ms <= 0 || ms >= 253402300800000) throw new Error("Invalid HIP-3 observation time.");
  return new Date(ms).toISOString();
}

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function findBuilder(data: unknown, dex: string, observedAt: string): Hip3Builder | null {
  if (!Array.isArray(data) || data.length > 1_024 || data[0] !== null) return null;
  const matches = data.filter(row => isRecord(row) && row.name === dex);
  if (matches.length !== 1) return null;
  const row = matches[0];
  if (!isRecord(row) || reportedFailure(row) || typeof row.deployer !== "string" || !ADDRESS.test(row.deployer) || /^0x0{40}$/.test(row.deployer)) return null;
  if (row.oracleUpdater != null && (typeof row.oracleUpdater !== "string" || !ADDRESS.test(row.oracleUpdater))) return null;
  return {
    dex,
    deployer: row.deployer.toLowerCase(),
    oracleUpdater: row.oracleUpdater?.toLowerCase() ?? null,
    directoryObservedAt: observedAt,
  };
}

function market(row: Record<string, unknown>, name: string, collateralToken: number): Hip3Market | null {
  if (!nonNegativeInteger(row.szDecimals) || !nonNegativeInteger(row.maxLeverage) || row.maxLeverage === 0
    || !nonNegativeInteger(row.marginTableId)
    || (row.onlyIsolated !== undefined && typeof row.onlyIsolated !== "boolean")
    || (row.isDelisted !== undefined && typeof row.isDelisted !== "boolean")
    || (row.marginMode !== undefined && !isText(row.marginMode, 64))) return null;
  return {
    name, collateralToken, szDecimals: row.szDecimals, maxLeverage: row.maxLeverage,
    marginTableId: row.marginTableId, onlyIsolated: row.onlyIsolated ?? null,
    marginMode: row.marginMode ?? null, isDelisted: row.isDelisted ?? null,
  };
}

function descriptor(builder: Hip3Builder, row: Hip3Market, observedAt: string): MarketInstrumentDescriptorV1 {
  const { dex, deployer, oracleUpdater, directoryObservedAt } = builder;
  const identity = {
    providerId: "hyperliquid", venueId: deployer,
    venueProductId: `hip3:${dex}`, nativeInstrumentId: row.name,
  };
  const source = { kind: "catalog", sourceUrl: HIP3_INFO_ENDPOINT, providerTimestamp: null, effectiveAt: null, publisher: "Hyperliquid" } as const;
  return {
    schemaVersion: "tidelight.market-instrument/v1", ...identity, id: buildMarketInstrumentId(identity),
    instrumentType: "unknown", underlying: null, sector: null,
    baseUnit: null, priceUnit: null, quoteCurrency: null, settlementCurrency: null,
    venueStatus: row.isDelisted === true ? "delisted" : null,
    contract: {
      multiplier: null, settlementType: null, expiryDate: null, strikePrice: null, optionType: null,
      maxLeverage: String(row.maxLeverage), isInverse: null,
    },
    riskFlags: ["synthetic", "underlying_unverified", "session_unverified", "eligibility_unverified", "settlement_uncertain",
      ...(row.maxLeverage > 1 ? ["leveraged" as const] : [])],
    evidence: [
      { ...source, observedAt: directoryObservedAt, recordId: `perpDexs:${dex}:${deployer}`, contentDigest: digest([dex, deployer, oracleUpdater]) },
      { ...source, observedAt, recordId: `meta:${row.name}`, contentDigest: digest(row) },
    ],
  };
}

async function info(request: InfoRequest, fetcher: typeof fetch, signal: AbortSignal): Promise<InfoResult> {
  try {
    const response = await fetcher(HIP3_INFO_ENDPOINT, {
      method: "POST", cache: "no-store", redirect: "error", credentials: "omit", signal,
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    const limit = request.type === "perpAnnotation" ? 16_384 : 4_194_304;
    if (response.status !== 200 || !response.body || Number(response.headers.get("Content-Length")) > limit) {
      void response.body?.cancel().catch(() => undefined);
      return { status: response.status === 429 ? "rate_limited" : "unavailable" };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0;
    let text = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          void reader.cancel().catch(() => undefined);
          return { status: "unavailable" };
        }
        text += decoder.decode(value, { stream: true });
      }
      return { status: "ok", data: JSON.parse(text + decoder.decode()) };
    } finally {
      reader.releaseLock();
    }
  } catch {
    return { status: "unavailable" };
  }
}

export async function getHip3InstrumentSnapshot(input: {
  dex: string;
  annotationCoin?: string;
  fetcher?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}): Promise<Hip3Catalog> {
  const { dex, annotationCoin, fetcher = fetch, now = Date.now, timeoutMs = 30_000 } = input;
  if (typeof dex !== "string" || !/^[a-z0-9]{1,16}$/.test(dex)) throw new Error("Specify one HIP-3 DEX name.");
  if (annotationCoin !== undefined && !isCoin(annotationCoin, dex)) throw new Error("Specify a DEX-qualified HIP-3 market.");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) throw new Error("Invalid HIP-3 timeout.");

  const signal = AbortSignal.timeout(timeoutMs);
  const directory = await info({ type: "perpDexs" }, fetcher, signal);
  const directoryObservedAt = stamp(now);
  const builder = directory.status === "ok" ? findBuilder(directory.data, dex, directoryObservedAt) : null;
  const instruments: Hip3Entry[] = [];
  let rejectedRowCount = 0;
  const result = (outcome: MarketInstrumentSnapshot["outcome"], observedAt: string): Hip3Catalog => {
    const sourceId = `hyperliquid:hip3:${dex}`;
    const rows = instruments.map(entry => entry.sourceRecord);
    const hash = digest([sourceId, builder?.deployer, builder?.oracleUpdater, outcome, rejectedRowCount, rows]);
    return {
      builder, instruments, rejectedRowCount, commercialPermission: "review_required",
      snapshot: {
        sourceId, sourceUrl: HIP3_INFO_ENDPOINT, snapshotId: `${sourceId}:${hash}`,
        coverage: { providerId: "hyperliquid", venueProductId: `hip3:${dex}` },
        observedAt, providerTimestamp: null, staleAfterMs: 60 * 60 * 1000, outcome,
        instruments: instruments.map(entry => entry.instrument),
      },
      annotation: annotationCoin
        ? { status: outcome === "rate_limited" || outcome === "unavailable" ? outcome : "not_in_catalog", coin: annotationCoin }
        : { status: "not_requested" },
    };
  };
  if (directory.status !== "ok") return result(directory.status, directoryObservedAt);
  if (!builder) return result("unavailable", directoryObservedAt);

  const meta = await info({ type: "meta", dex }, fetcher, signal);
  const observedAt = stamp(now);
  if (observedAt < directoryObservedAt) return result("unavailable", directoryObservedAt);
  if (meta.status !== "ok") return result(meta.status, observedAt);
  if (!isRecord(meta.data) || !Array.isArray(meta.data.universe) || meta.data.universe.length > 10_000
    || reportedFailure(meta.data) || wrongBuilder(meta.data, builder) || !nonNegativeInteger(meta.data.collateralToken)) {
    return result("unavailable", observedAt);
  }
  const { universe, collateralToken } = meta.data;
  if (!universe.length) return result("empty", observedAt);
  const byName = new Map<string, Hip3Market | null>();
  for (const row of universe) {
    if (!isRecord(row) || !isCoin(row.name, dex)) continue;
    byName.set(row.name, byName.has(row.name) || reportedFailure(row) || wrongBuilder(row, builder) ? null : market(row, row.name, collateralToken));
  }
  for (const name of [...byName.keys()].sort()) {
    const sourceRecord = byName.get(name);
    if (!sourceRecord) continue;
    const instrument = descriptor(builder, sourceRecord, observedAt);
    if (isMarketInstrumentDescriptorV1(instrument)) instruments.push({ instrument, sourceRecord });
  }
  rejectedRowCount = universe.length - instruments.length;
  const catalog = result(rejectedRowCount ? "partial" : "complete", observedAt);
  if (!annotationCoin) return catalog;
  const match = instruments.find(entry => entry.instrument.nativeInstrumentId === annotationCoin);
  if (!match) return catalog;

  const response = await info({ type: "perpAnnotation", coin: annotationCoin }, fetcher, signal);
  const annotationObservedAt = stamp(now);
  if (annotationObservedAt < observedAt) {
    catalog.annotation = { status: "unavailable", coin: annotationCoin };
  } else if (response.status !== "ok") {
    catalog.annotation = { status: response.status, coin: annotationCoin };
  } else if (response.data === null) {
    catalog.annotation = { status: "not_provided", coin: annotationCoin };
  } else if (isRecord(response.data) && !reportedFailure(response.data) && !wrongBuilder(response.data, builder)
    && (response.data.coin === undefined || response.data.coin === annotationCoin)
    && isText(response.data.category, 80) && isText(response.data.description, 2048)) {
    catalog.annotation = {
      status: "provider_claim", coin: annotationCoin, instrumentId: match.instrument.id, sourceUrl: HIP3_INFO_ENDPOINT,
      observedAt: annotationObservedAt, providerTimestamp: null, category: response.data.category, description: response.data.description,
    };
  } else {
    catalog.annotation = { status: "unavailable", coin: annotationCoin };
  }
  return catalog;
}
