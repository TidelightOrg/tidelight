import {
  assessFundingRateComparison,
  type FundingComparisonCompatibility,
  type FundingComparisonObservation,
} from "./funding-rate-comparison.ts";

type Compatible = Extract<FundingComparisonCompatibility, { status: "compatible" }>;
type Unavailable = Extract<FundingComparisonCompatibility, { status: "unavailable" }>;
type NativeUnit = Exclude<FundingComparisonObservation["rateUnit"], "unknown">;

export type FundingRateInput = FundingComparisonObservation & {
  rateSourceId: string;
  permission: FundingComparisonObservation["permission"] & { providerId: string };
  fundingTerms: {
    instrumentId: string;
    sourceUrl: string;
    verified: boolean;
    observedAtMs: number;
    effectiveAtMs: number;
    expiresAtMs: number | null;
    rateUnit: NativeUnit;
    component: "periodic_funding" | "dividend_adjustment" | "unknown";
    positivePayer: "long" | "short" | "unknown";
    basis: "position_notional" | "unknown";
  };
};

type FundingLeg = Compatible["left"] & {
  nativeRate: string;
  nativeUnit: NativeUnit;
  nativePositivePayer: "long" | "short";
  fundingTerms: FundingRateInput["fundingTerms"];
  permissionEvidence: FundingRateInput["permission"];
  instrumentId: string;
  rateBps: string;
};

export type FundingRateDifferential =
  | Unavailable
  | { status: "unavailable"; reason: "unverified_funding_terms" | "inconsistent_clocks" | "unsupported_contract" }
  | Omit<Compatible, "status" | "rateUnit" | "left" | "right"> & {
    status: "available";
    evaluatedAtMs: number;
    rateUnit: "basis_points_per_settlement";
    positivePayer: "long";
    left: FundingLeg;
    right: FundingLeg;
    leftMinusRightBps: string;
  };

const MAX_RATE_LENGTH = 96;

function decimalString(coefficient: bigint, scale: number): string {
  const negative = coefficient < BigInt(0);
  const digits = (negative ? -coefficient : coefficient).toString().padStart(scale + 1, "0");
  const split = digits.length - scale;
  const fraction = digits.slice(split).replace(/0+$/, "");
  return (negative ? "-" : "") + digits.slice(0, split) + (fraction ? "." + fraction : "");
}

function readRate(value: FundingRateInput) {
  const { rate, rateUnit } = value;
  if (typeof rate !== "string" || rate.length > MAX_RATE_LENGTH || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rate)) return null;
  if (rateUnit !== "basis_points_per_settlement" && rateUnit !== "decimal_per_settlement") return null;
  const coefficient = BigInt(rate.replace(".", ""));
  const scale = (rate.split(".")[1]?.length ?? 0) + (rateUnit === "basis_points_per_settlement" ? 4 : 0);
  return {
    coefficient, scale, rateUnit,
    decimal: { ...value, rate: decimalString(coefficient, scale), rateUnit: "decimal_per_settlement" as const },
  };
}

function supportedContract({ instrument }: FundingRateInput) {
  const assetClass = instrument.instrumentType === "us_stock_perpetual" ? "equity"
    : instrument.instrumentType === "us_etf_perpetual" ? "etf" : "crypto";
  return instrument.underlying?.assetClass === assetClass
    && ["online", "live"].includes(instrument.venueStatus?.trim().toLowerCase() ?? "")
    && instrument.contract?.isInverse === false
    && !instrument.riskFlags.some(flag => flag === "inverse" || flag === "settlement_uncertain");
}

function verifiedPayer(value: FundingRateInput, evaluatedAtMs: number) {
  const terms = value.fundingTerms;
  if (!terms || terms.verified !== true || terms.instrumentId !== value.instrument.id
    || terms.component !== "periodic_funding" || terms.rateUnit !== value.rateUnit
    || !Number.isSafeInteger(terms.observedAtMs) || terms.observedAtMs <= 0 || terms.observedAtMs > evaluatedAtMs
    || !Number.isSafeInteger(terms.effectiveAtMs) || terms.effectiveAtMs <= 0 || terms.effectiveAtMs > value.providerTimestampMs!
    || (terms.expiresAtMs !== null && (!Number.isSafeInteger(terms.expiresAtMs) || terms.expiresAtMs <= evaluatedAtMs))
    || terms.basis !== "position_notional" || (terms.positivePayer !== "long" && terms.positivePayer !== "short")
    || typeof terms.sourceUrl !== "string") return null;
  try {
    const url = new URL(terms.sourceUrl);
    if (url.protocol !== "https:" || url.username || url.password) return null;
  } catch { return null; }
  return terms.positivePayer;
}

export function compareIndicativeFundingRates(input: {
  left: FundingRateInput | null;
  right: FundingRateInput | null;
  evaluatedAtMs: number;
}): FundingRateDifferential {
  const { left, right, evaluatedAtMs } = input;
  if (!left || !right) return { status: "unavailable", reason: "invalid_observation" };
  if (left.rateUnit === "unknown" || right.rateUnit === "unknown") return { status: "unavailable", reason: "rate_unit_unknown" };
  const a = readRate(left);
  const b = readRate(right);
  if (!a || !b) return { status: "unavailable", reason: "invalid_observation" };
  const result = assessFundingRateComparison({ left: a.decimal, right: b.decimal, evaluatedAtMs });
  if (result.status === "unavailable") return result;

  for (const side of [left, right]) {
    if (side.permission.providerId !== side.instrument.providerId || side.permission.sourceId !== side.rateSourceId
      || side.permission.observedAtMs > evaluatedAtMs || side.permission.effectiveAtMs > side.providerTimestampMs!) {
      return { status: "unavailable", reason: "source_permission_not_cleared" };
    }
    if (side.providerTimestampMs! > side.retrievedAtMs! || side.retrievedAtMs! > evaluatedAtMs
      || side.instrument.evidence.some(item => Date.parse(item.observedAt) > evaluatedAtMs
        || (item.providerTimestamp !== null && Date.parse(item.providerTimestamp) > evaluatedAtMs)
        || (item.effectiveAt !== null && Date.parse(item.effectiveAt) > side.providerTimestampMs!))) {
      return { status: "unavailable", reason: "inconsistent_clocks" };
    }
    if (!supportedContract(side)) return { status: "unavailable", reason: "unsupported_contract" };
  }
  const leftPayer = verifiedPayer(left, evaluatedAtMs);
  const rightPayer = verifiedPayer(right, evaluatedAtMs);
  if (!leftPayer || !rightPayer) return { status: "unavailable", reason: "unverified_funding_terms" };

  const precision = Math.max(4, a.scale, b.scale);
  const amount = (rate: typeof a, payer: "long" | "short") =>
    (payer === "long" ? rate.coefficient : -rate.coefficient) * BigInt(10) ** BigInt(precision - rate.scale);
  const longA = amount(a, leftPayer);
  const longB = amount(b, rightPayer);
  const bps = (value: bigint) => decimalString(value, precision - 4);
  const leg = (source: Compatible["left"], original: FundingRateInput, nativeUnit: NativeUnit, nativePositivePayer: "long" | "short", value: bigint): FundingLeg => ({
    ...source,
    exactMappingEvidenceUrls: [...source.exactMappingEvidenceUrls],
    nativeRate: original.rate,
    nativeUnit,
    nativePositivePayer,
    fundingTerms: { ...original.fundingTerms },
    permissionEvidence: { ...original.permission },
    instrumentId: original.instrument.id,
    rateBps: bps(value),
  });
  return {
    ...result,
    status: "available",
    evaluatedAtMs,
    rateUnit: "basis_points_per_settlement",
    positivePayer: "long",
    left: leg(result.left, left, a.rateUnit, leftPayer, longA),
    right: leg(result.right, right, b.rateUnit, rightPayer, longB),
    leftMinusRightBps: bps(longA - longB),
  };
}
