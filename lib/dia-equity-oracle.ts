import { DEFAULT_MARKET_QUOTE_STALE_AFTER_MS } from "./source-aware-market-data.ts";

const LASERNET = 1050;
const MAX_UINT128 = (BigInt(1) << BigInt(128)) - BigInt(1);
const DIA_FEED = "dia_24_7_equity";

type Identity = {
  chainId: number;
  contractAddress: string;
  symbol: string;
  assetId: string;
};

type Evidence = Identity & {
  sourceUrl: string;
  observedAtMs: number;
  validFromMs: number;
  expiresAtMs: number;
};

export type DiaEquityRequest = {
  symbol: string;
  assetId: string;
  binding: (Evidence & { product: typeof DIA_FEED; assetClass: "equity"; verified: boolean }) | null;
  permission: (Evidence & {
    product: typeof DIA_FEED;
    status: "approved" | "denied" | "review_required";
    scope: "internal_research";
  }) | null;
  evaluatedAtMs: number;
};

export type DiaOracleReading = {
  chainId: number;
  contractAddress: string;
  blockHash: string;
  key: string;
  rawValue: string | bigint;
  timestampSeconds: string | bigint;
};

type Failure = "unverified_feed" | "unapproved_access" | "invalid_snapshot" | "invalid_flag"
  | "invalid_time" | "stale" | "paused" | "corporate_event" | "invalid_price";

function unavailable(reason: Failure) {
  return { status: "unavailable", reason } as const;
}

function timestamp(ms: number) {
  return Number.isSafeInteger(ms) && ms > 0;
}

function hexId(value: string, size: number) {
  return typeof value === "string" && value.length === size + 2
    && /^0x[0-9a-fA-F]+$/.test(value) && !/^0x0+$/.test(value);
}

function currentEvidence(record: Evidence, at: number) {
  if (!timestamp(record.observedAtMs) || !timestamp(record.validFromMs) || !timestamp(record.expiresAtMs)
    || record.observedAtMs > at || record.validFromMs > at || record.expiresAtMs <= at
    || typeof record.sourceUrl !== "string") return false;
  try {
    const url = new URL(record.sourceUrl);
    return url.protocol === "https:" && !url.username && !url.password && !url.port
      && (url.hostname === "diadata.org" || url.hostname === "www.diadata.org") && url.pathname !== "/";
  } catch {
    return false;
  }
}

function snapshotEvidence(evidence: Evidence): Evidence {
  const { chainId, contractAddress, symbol, assetId, sourceUrl, observedAtMs, validFromMs, expiresAtMs } = evidence;
  return { chainId, contractAddress, symbol, assetId, sourceUrl, observedAtMs, validFromMs, expiresAtMs };
}

export function prepareDiaEquityRead(request: DiaEquityRequest) {
  const { symbol, assetId, binding, permission, evaluatedAtMs } = request;
  if (!timestamp(evaluatedAtMs) || typeof symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,15}$/.test(symbol)
    || typeof assetId !== "string" || !/^isin:[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(assetId)
    || !binding || binding.product !== DIA_FEED || binding.verified !== true || binding.assetClass !== "equity"
    || binding.chainId !== LASERNET || !hexId(binding.contractAddress, 40)
    || binding.assetId !== assetId || binding.symbol !== symbol || !currentEvidence(binding, evaluatedAtMs)) {
    return unavailable("unverified_feed");
  }
  if (!permission || permission.product !== DIA_FEED || permission.status !== "approved"
    || permission.scope !== "internal_research" || permission.chainId !== LASERNET
    || permission.contractAddress !== binding.contractAddress
    || permission.assetId !== assetId || permission.symbol !== symbol || !currentEvidence(permission, evaluatedAtMs)) {
    return unavailable("unapproved_access");
  }
  return {
    status: "ready",
    chainId: LASERNET,
    contractAddress: binding.contractAddress,
    method: "getValue",
    keys: [symbol + "_is_paused", symbol, symbol + "_is_market_open", symbol + "_corporate_event_live"],
    binding: { ...snapshotEvidence(binding), product: binding.product, verified: binding.verified, assetClass: binding.assetClass },
    permission: { ...snapshotEvidence(permission), product: permission.product, status: permission.status, scope: permission.scope },
  } as const;
}

function uint128(raw: unknown) {
  if (typeof raw !== "bigint" && (typeof raw !== "string" || !/^(?:0|[1-9]\d{0,38})$/.test(raw))) return null;
  const value = BigInt(raw);
  return value < BigInt(0) || value > MAX_UINT128 ? null : value;
}

function decimalUsd(raw: bigint) {
  const digits = raw.toString().padStart(19, "0");
  const fraction = digits.slice(-18).replace(/0+$/, "");
  return digits.slice(0, -18) + (fraction ? "." + fraction : "");
}

export function normalizeDiaEquitySnapshot(request: DiaEquityRequest, snapshot: {
  readings: readonly DiaOracleReading[];
  observedAtMs: number;
} | null) {
  const plan = prepareDiaEquityRead(request);
  if (plan.status !== "ready") return plan;
  if (!snapshot || !Array.isArray(snapshot.readings) || snapshot.readings.length !== plan.keys.length) {
    return unavailable("invalid_snapshot");
  }
  const { readings, observedAtMs } = snapshot;
  if (!timestamp(observedAtMs) || observedAtMs > request.evaluatedAtMs
    || observedAtMs < Math.max(plan.binding.observedAtMs, plan.permission.observedAtMs)) {
    return unavailable("invalid_time");
  }
  const blockHash = readings[0]?.blockHash;
  if (!hexId(blockHash, 64)) return unavailable("invalid_snapshot");
  const values = new Map<string, bigint>();
  let providerTimestampMs: number | undefined;
  for (const read of readings) {
    if (!read || read.chainId !== plan.chainId || read.contractAddress !== plan.contractAddress
      || read.blockHash !== blockHash || !plan.keys.includes(read.key) || values.has(read.key)) {
      return unavailable("invalid_snapshot");
    }
    const seconds = uint128(read.timestampSeconds);
    const ms = Number(seconds) * 1000;
    if (!timestamp(ms) || ms > observedAtMs || ms < Math.max(plan.binding.validFromMs, plan.permission.validFromMs)
      || (providerTimestampMs !== undefined && providerTimestampMs !== ms)) {
      return unavailable("invalid_time");
    }
    if (request.evaluatedAtMs - ms > DEFAULT_MARKET_QUOTE_STALE_AFTER_MS) return unavailable("stale");
    providerTimestampMs = ms;
    const raw = uint128(read.rawValue);
    if (read.key === request.symbol) {
      if (!raw) return unavailable("invalid_price");
    } else if (raw !== BigInt(0) && raw !== BigInt(1)) {
      return unavailable("invalid_flag");
    }
    values.set(read.key, raw);
  }
  const [pauseKey, priceKey, openKey, eventKey] = plan.keys;
  if (values.get(pauseKey) === BigInt(1)) return unavailable("paused");
  if (values.get(eventKey) === BigInt(1)) return unavailable("corporate_event");
  const price = values.get(priceKey);
  if (!price || !providerTimestampMs) return unavailable("invalid_snapshot");
  const regular = values.get(openKey) === BigInt(1);
  return {
    status: "indicative",
    product: DIA_FEED,
    symbol: request.symbol,
    assetId: request.assetId,
    priceUsdPerShare: decimalUsd(price),
    basis: "oracle_reference",
    session: regular ? "regular_window" : "off_hours",
    sourceClass: regular ? "equity_or_token_fallback" : "token_market_median",
    isEquityTrade: false,
    publicDistributionAllowed: false,
    blockHash,
    observedAtMs,
    providerTimestampMs,
    evaluatedAtMs: request.evaluatedAtMs,
    binding: plan.binding,
    permission: plan.permission,
  } as const;
}
