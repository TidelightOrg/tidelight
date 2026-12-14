export const MARKET_INSTRUMENT_TYPES = [
  "us_equity",
  "us_etf",
  "reality_token",
  "stock_token",
  "us_stock_perpetual",
  "us_etf_perpetual",
  "crypto_spot",
  "crypto_perpetual",
  "stock_option",
  "index",
  "unknown",
] as const;

export type MarketInstrumentType = (typeof MARKET_INSTRUMENT_TYPES)[number];
export type MarketAssetClass = "equity" | "etf" | "crypto" | "index" | "other" | "unknown";
export type MarketInstrumentEvidenceKind = "catalog" | "quote" | "reference" | "session" | "corporate_action" | "options_chain";
export type MarketInstrumentRiskFlag =
  | "leveraged"
  | "inverse"
  | "tokenized"
  | "synthetic"
  | "limited_liquidity"
  | "settlement_uncertain"
  | "underlying_unverified"
  | "eligibility_unverified"
  | "session_unverified";

export type MarketInstrumentEvidence = {
  kind: MarketInstrumentEvidenceKind;
  sourceUrl: string;
  observedAt: string;
  providerTimestamp: string | null;
  effectiveAt: string | null;
  publisher?: string | null;
  recordId?: string | null;
  contentDigest?: string | null;
};

export type MarketInstrumentUnderlying = {
  assetId: string;
  symbol: string;
  assetClass: MarketAssetClass;
};

export type MarketInstrumentSector = {
  taxonomyId: string;
  sectorId: string | null;
  name: string;
  sourceUrl: string;
  observedAt: string;
  providerTimestamp: string | null;
};

export type MarketInstrumentContract = {
  multiplier: string | null;
  settlementType: "cash" | "token" | "physical" | "unknown" | null;
  expiryDate: string | null;
  strikePrice: string | null;
  optionType: "call" | "put" | null;
  maxLeverage: string | null;
  isInverse: boolean | null;
};

export type MarketInstrumentDescriptorV1 = {
  schemaVersion: "tidelight.market-instrument/v1";
  id: string;
  instrumentType: MarketInstrumentType;
  providerId: string;
  venueId: string | null;
  venueProductId: string | null;
  nativeInstrumentId: string;
  underlying: MarketInstrumentUnderlying | null;
  sector: MarketInstrumentSector | null;
  baseUnit?: string | null;
  priceUnit?: string | null;
  quoteCurrency: string | null;
  settlementCurrency: string | null;
  venueStatus: string | null;
  contract: MarketInstrumentContract | null;
  riskFlags: MarketInstrumentRiskFlag[];
  evidence: MarketInstrumentEvidence[];
};

type MarketInstrumentIdentityParts = Pick<MarketInstrumentDescriptorV1, "providerId" | "venueId" | "venueProductId" | "nativeInstrumentId">;

function cleanIdentityPart(value: string | null): string {
  return value?.trim() ?? "";
}

function isWellFormedUnicode(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const nextCodeUnit = value.charCodeAt(index + 1);
      if (!(nextCodeUnit >= 0xdc00 && nextCodeUnit <= 0xdfff)) return false;
      index += 1;
    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      return false;
    }
  }
  return true;
}

export function buildMarketInstrumentId(parts: MarketInstrumentIdentityParts): string {
  const identityParts = [parts.providerId, parts.venueId ?? "", parts.venueProductId ?? "", parts.nativeInstrumentId];
  if (identityParts.some((part) => !isWellFormedUnicode(part))) {
    throw new Error("Market instrument identity fields must contain well-formed Unicode.");
  }
  const providerId = cleanIdentityPart(parts.providerId).toLowerCase();
  const nativeInstrumentId = parts.nativeInstrumentId;
  if (!providerId || !nativeInstrumentId.trim()) throw new Error("A market instrument needs a provider and native instrument ID.");
  const venueId = cleanIdentityPart(parts.venueId).toLowerCase();
  const venueProductId = cleanIdentityPart(parts.venueProductId);
  return [providerId, venueId, venueProductId, nativeInstrumentId].map(encodeURIComponent).join(":");
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match || !isCalendarDate(match[1])) return false;
  if (Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4] ?? "0") > 59) return false;
  if (match[5] !== "Z" && (Number(match[6]) > 23 || Number(match[7]) > 59)) return false;
  return Number.isFinite(Date.parse(value));
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isNullableNonEmptyString(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && value.trim() !== "");
}

function isDecimalOrNull(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value));
}

const EVIDENCE_KINDS = new Set<string>(["catalog", "quote", "reference", "session", "corporate_action", "options_chain"]);
const RISK_FLAGS = new Set<string>([
  "leveraged", "inverse", "tokenized", "synthetic", "limited_liquidity", "settlement_uncertain",
  "underlying_unverified", "eligibility_unverified", "session_unverified",
]);
const ASSET_CLASSES = new Set<string>(["equity", "etf", "crypto", "index", "other", "unknown"]);

export function isMarketInstrumentDescriptorV1(value: unknown): value is MarketInstrumentDescriptorV1 {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<MarketInstrumentDescriptorV1>;
  if (candidate.schemaVersion !== "tidelight.market-instrument/v1") return false;
  if (!(MARKET_INSTRUMENT_TYPES as readonly unknown[]).includes(candidate.instrumentType)) return false;
  if (typeof candidate.providerId !== "string" || !candidate.providerId.trim()) return false;
  if (!isNullableNonEmptyString(candidate.venueId) || !isNullableNonEmptyString(candidate.venueProductId)) return false;
  if (typeof candidate.nativeInstrumentId !== "string" || !candidate.nativeInstrumentId.trim()) return false;
  if (![candidate.providerId, candidate.venueId ?? "", candidate.venueProductId ?? "", candidate.nativeInstrumentId].every(isWellFormedUnicode)) return false;
  if (candidate.id !== buildMarketInstrumentId({
    providerId: candidate.providerId,
    venueId: candidate.venueId,
    venueProductId: candidate.venueProductId,
    nativeInstrumentId: candidate.nativeInstrumentId,
  })) return false;
  if (!isNullableNonEmptyString(candidate.quoteCurrency) || !isNullableNonEmptyString(candidate.settlementCurrency) || !isNullableNonEmptyString(candidate.venueStatus)) return false;
  if (candidate.baseUnit !== undefined && !isNullableNonEmptyString(candidate.baseUnit)) return false;
  if (candidate.priceUnit !== undefined && !isNullableNonEmptyString(candidate.priceUnit)) return false;
  if (candidate.underlying !== null) {
    if (!candidate.underlying || typeof candidate.underlying !== "object") return false;
    if (typeof candidate.underlying.assetId !== "string" || candidate.underlying.assetId.trim() !== candidate.underlying.assetId || !/^[a-z][a-z0-9._-]*:.+$/i.test(candidate.underlying.assetId)) return false;
    if (typeof candidate.underlying.symbol !== "string" || !candidate.underlying.symbol.trim()) return false;
    if (!ASSET_CLASSES.has(candidate.underlying.assetClass)) return false;
  }
  if (candidate.sector !== null) {
    if (!candidate.sector || typeof candidate.sector !== "object") return false;
    if (typeof candidate.sector.taxonomyId !== "string" || !candidate.sector.taxonomyId.trim()) return false;
    if (!isNullableNonEmptyString(candidate.sector.sectorId)) return false;
    if (typeof candidate.sector.name !== "string" || !candidate.sector.name.trim()) return false;
    if (!isHttpsUrl(candidate.sector.sourceUrl) || !isTimestamp(candidate.sector.observedAt)) return false;
    if (candidate.sector.providerTimestamp !== null && !isTimestamp(candidate.sector.providerTimestamp)) return false;
  }
  if (candidate.contract !== null) {
    const contract = candidate.contract;
    if (!contract || typeof contract !== "object") return false;
    if (!isDecimalOrNull(contract.multiplier) || (contract.expiryDate !== null && !isCalendarDate(contract.expiryDate))) return false;
    if (!isDecimalOrNull(contract.strikePrice) || !isDecimalOrNull(contract.maxLeverage)) return false;
    if (![null, "cash", "token", "physical", "unknown"].includes(contract.settlementType)) return false;
    if (![null, "call", "put"].includes(contract.optionType)) return false;
    if (contract.isInverse !== null && typeof contract.isInverse !== "boolean") return false;
  }
  if (!Array.isArray(candidate.riskFlags) || candidate.riskFlags.some(flag => typeof flag !== "string" || !RISK_FLAGS.has(flag))) return false;
  if (new Set(candidate.riskFlags).size !== candidate.riskFlags.length) return false;
  if (!Array.isArray(candidate.evidence) || candidate.evidence.length === 0) return false;
  return candidate.evidence.every(item => {
    if (!item || typeof item !== "object") return false;
    return typeof item.kind === "string" && EVIDENCE_KINDS.has(item.kind)
      && isHttpsUrl(item.sourceUrl)
      && isTimestamp(item.observedAt)
      && (item.providerTimestamp === null || isTimestamp(item.providerTimestamp))
      && (item.effectiveAt === null || isTimestamp(item.effectiveAt))
      && (item.publisher === undefined || item.publisher === null || typeof item.publisher === "string")
      && (item.recordId === undefined || item.recordId === null || typeof item.recordId === "string")
      && (item.contentDigest === undefined || item.contentDigest === null || (typeof item.contentDigest === "string" && /^[a-f0-9]{64}$/i.test(item.contentDigest)));
  });
}
