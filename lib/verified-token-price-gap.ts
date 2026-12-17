import { hasCurrentPublicQuoteEvidence, type ExactMarketQuoteObservation } from "./exact-market-quote-comparison.ts";
import { DEFAULT_MARKET_COMPARISON_WINDOW_MS } from "./source-aware-market-data.ts";
import { calculateTokenPriceGap, tokenPriceGapBand, type TokenPriceGap } from "./token-price-gap.ts";

export type ShareRatioEvidence = {
  tokenInstrumentId: string;
  referenceInstrumentId: string;
  underlyingAssetId: string;
  sharesPerToken: string;
  verified: boolean;
  sourceUrl: string;
  observedAtMs: number;
  effectiveFromMs: number;
  effectiveUntilMs: number;
};

type VerifiedTokenPriceGap =
  | { status: "unavailable"; reason: "quote_evidence_missing" | "instrument_mismatch" | "ratio_unverified" | "quote_mismatch" | "invalid_amount" | "currency_mismatch" }
  | {
      status: "verified";
      gap: Extract<TokenPriceGap, { status: "calculated" }>;
      evaluatedAtMs: number;
      ratio: ShareRatioEvidence;
      token: ExactMarketQuoteObservation & { providerTimestampMs: number };
      reference: ExactMarketQuoteObservation & { providerTimestampMs: number };
    };

function validRatioSource(url: string) {
  if (typeof url !== "string") return false;
  try {
    const source = new URL(url);
    return source.protocol === "https:" && !source.username && !source.password;
  } catch {
    return false;
  }
}

function plainPrice(value: number) {
  const text = String(value);
  if (!text.includes("e-")) return text;
  const [digits, exponent] = text.split("e-");
  return "0." + "0".repeat(Number(exponent) - 1) + digits.replace(".", "");
}

export type TokenPriceObservation = {
  token: ExactMarketQuoteObservation | null;
  reference: ExactMarketQuoteObservation | null;
  ratio: ShareRatioEvidence | null;
  evaluatedAtMs: number;
};

function evidenceClock(value: string) {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  const subMs = /\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/.exec(value)?.[1].slice(3) ?? "";
  if (!Number.isSafeInteger(ms) || subMs.length > 6) return null;
  return BigInt(ms) * BigInt(1_000_000) + BigInt(subMs.padEnd(6, "0"));
}

export function hasEffectiveInstrumentEvidence(quote: Pick<ExactMarketQuoteObservation, "instrument" | "observedAtMs">, firstPriceMs: number) {
  if (!Number.isSafeInteger(firstPriceMs) || !Number.isSafeInteger(quote.observedAtMs)) return false;
  const { evidence } = quote.instrument;
  if (!evidence.length) return false;
  const captured = BigInt(quote.observedAtMs) * BigInt(1_000_000);
  const firstPrice = BigInt(firstPriceMs) * BigInt(1_000_000);
  for (const item of evidence) {
    if (!item) return false;
    const observed = evidenceClock(item.observedAt);
    const published = item.providerTimestamp === null ? null : evidenceClock(item.providerTimestamp);
    const effective = item.effectiveAt === null ? null : evidenceClock(item.effectiveAt);
    if (observed === null || observed > captured
      || (item.providerTimestamp !== null && (published === null || published > observed))
      || (item.effectiveAt !== null && (effective === null || effective > firstPrice))) return false;
  }
  return true;
}

export function measureVerifiedTokenPriceGap(input: TokenPriceObservation): VerifiedTokenPriceGap {
  const { token, reference, ratio, evaluatedAtMs } = input;
  if (!hasCurrentPublicQuoteEvidence(token, evaluatedAtMs)
    || !hasCurrentPublicQuoteEvidence(reference, evaluatedAtMs)) {
    return { status: "unavailable", reason: "quote_evidence_missing" };
  }
  const firstPriceMs = Math.min(token.providerTimestampMs, reference.providerTimestampMs);
  if (!hasEffectiveInstrumentEvidence(token, firstPriceMs) || !hasEffectiveInstrumentEvidence(reference, firstPriceMs)) {
    return { status: "unavailable", reason: "quote_evidence_missing" };
  }
  const underlying = token.instrument.underlying;
  if (!["reality_token", "stock_token"].includes(token.instrument.instrumentType)
    || !underlying || !["equity", "etf"].includes(underlying.assetClass)
    || reference.instrument.instrumentType !== (underlying.assetClass === "etf" ? "us_etf" : "us_equity")
    || reference.exactInstrumentMapping.canonicalInstrumentId !== underlying.assetId
    || (reference.instrument.underlying && (reference.instrument.underlying.assetId !== underlying.assetId
      || reference.instrument.underlying.assetClass !== underlying.assetClass))
    || token.exactInstrumentMapping.canonicalInstrumentId === underlying.assetId
    || token.instrument.id === reference.instrument.id
    || token.instrument.contract || reference.instrument.contract
    || reference.instrument.riskFlags.includes("tokenized")
    || [token, reference].some(({ instrument }) => instrument.riskFlags.some(flag =>
      ["underlying_unverified", "session_unverified", "inverse", "leveraged", "synthetic"].includes(flag)))) {
    return { status: "unavailable", reason: "instrument_mismatch" };
  }
  if (!ratio || ratio.verified !== true || !validRatioSource(ratio.sourceUrl)
    || ratio.tokenInstrumentId !== token.instrument.id
    || ratio.referenceInstrumentId !== reference.instrument.id
    || ratio.underlyingAssetId !== underlying.assetId
    || ![ratio.observedAtMs, ratio.effectiveFromMs, ratio.effectiveUntilMs].every(ms => Number.isSafeInteger(ms) && ms > 0)
    || ratio.observedAtMs > evaluatedAtMs || ratio.effectiveUntilMs <= evaluatedAtMs
    || ratio.effectiveFromMs > Math.min(token.providerTimestampMs, reference.providerTimestampMs)) {
    return { status: "unavailable", reason: "ratio_unverified" };
  }
  if (token.session !== reference.session || token.quote.basis !== reference.quote.basis
    || !["last_trade", "bid", "ask", "midpoint"].includes(token.quote.basis)
    || Math.abs(token.providerTimestampMs - reference.providerTimestampMs) > DEFAULT_MARKET_COMPARISON_WINDOW_MS) {
    return { status: "unavailable", reason: "quote_mismatch" };
  }
  const gap = calculateTokenPriceGap(amounts(token, reference, ratio));
  return gap.status === "unavailable" ? gap : { status: "verified", gap, evaluatedAtMs, ratio, token, reference };
}

function amounts(token: ExactMarketQuoteObservation, reference: ExactMarketQuoteObservation, ratio: ShareRatioEvidence) {
  return {
    tokenPrice: plainPrice(token.quote.value),
    sharePrice: plainPrice(reference.quote.value),
    sharesPerToken: ratio.sharesPerToken,
    tokenCurrency: token.quote.currency,
    shareCurrency: reference.quote.currency,
  };
}

type Verified = Extract<VerifiedTokenPriceGap, { status: "verified" }>;

export function verifiedTokenPriceInputs(observation: Verified) {
  return amounts(observation.token, observation.reference, observation.ratio);
}

function sameSeries(before: Verified, after: Verified) {
  return before.ratio.sourceUrl === after.ratio.sourceUrl
    && before.ratio.sharesPerToken === after.ratio.sharesPerToken
    && before.ratio.effectiveFromMs === after.ratio.effectiveFromMs
    && before.ratio.effectiveUntilMs === after.ratio.effectiveUntilMs
    && (["token", "reference"] as const).every(key => {
      const older = before[key];
      const newer = after[key];
      return older.instrument.id === newer.instrument.id
        && older.instrument.instrumentType === newer.instrument.instrumentType
        && older.exactInstrumentMapping.canonicalInstrumentId === newer.exactInstrumentMapping.canonicalInstrumentId
        && older.quote.baseUnit === newer.quote.baseUnit && older.quote.currency === newer.quote.currency
        && older.quote.basis === newer.quote.basis && older.session === newer.session
        && older.sessionEvidence.effectiveFromMs === newer.sessionEvidence.effectiveFromMs
        && older.sessionEvidence.effectiveUntilMs === newer.sessionEvidence.effectiveUntilMs
        && older.source.id === newer.source.id && older.source.url === newer.source.url
        && older.distributionEvidence.termsUrl === newer.distributionEvidence.termsUrl;
    });
}

function sample(data: Verified, thresholdBps: number) {
  return {
    band: tokenPriceGapBand(verifiedTokenPriceInputs(data), thresholdBps),
    differenceBps: data.gap.differenceBps,
    tokenTimeMs: data.token.providerTimestampMs,
    referenceTimeMs: data.reference.providerTimestampMs,
  };
}

export function evaluateTokenGapTransition(input: {
  current: TokenPriceObservation | null;
  previous: TokenPriceObservation | null;
  thresholdBps: number;
}) {
  const { current, previous, thresholdBps } = input;
  if (!Number.isSafeInteger(thresholdBps) || thresholdBps < 1 || thresholdBps >= 10_000) {
    return { status: "unavailable", reason: "invalid_threshold" } as const;
  }
  if (!current) return { status: "unavailable", reason: "missing_current" } as const;
  const after = measureVerifiedTokenPriceGap(current);
  if (after.status !== "verified") return after;
  const latest = sample(after, thresholdBps);
  const identity = {
    tokenInstrumentId: after.token.instrument.id, referenceInstrumentId: after.reference.instrument.id,
    underlyingAssetId: after.ratio.underlyingAssetId, ratioSource: after.ratio.sourceUrl,
    tokenSourceId: after.token.source.id, referenceSourceId: after.reference.source.id,
    currency: after.gap.currency, basis: after.token.quote.basis, session: after.token.session,
    thresholdBps, evaluatedAtMs: current.evaluatedAtMs,
  };
  if (previous === null) {
    return { status: "observed", event: "baseline", ...identity, latest, prior: null } as const;
  }
  if (!previous || previous.evaluatedAtMs > current.evaluatedAtMs
    || measureVerifiedTokenPriceGap(previous).status !== "verified") {
    return { status: "unavailable", reason: "invalid_previous" } as const;
  }
  const before = measureVerifiedTokenPriceGap({ ...previous, evaluatedAtMs: current.evaluatedAtMs });
  if (before.status !== "verified") return { status: "unavailable", reason: "expired_previous" } as const;
  if (!sameSeries(before, after)) return { status: "unavailable", reason: "series_changed" } as const;
  for (const key of ["token", "reference"] as const) {
    const older = before[key];
    const newer = after[key];
    if (newer.observedAtMs < older.observedAtMs || newer.providerTimestampMs < older.providerTimestampMs
      || (newer.providerTimestampMs === older.providerTimestampMs && newer.quote.value !== older.quote.value)) {
      return { status: "unavailable", reason: "conflicting_observations" } as const;
    }
  }
  const prior = sample(before, thresholdBps);
  const duplicate = prior.tokenTimeMs === latest.tokenTimeMs && prior.referenceTimeMs === latest.referenceTimeMs;
  const event = duplicate ? "duplicate"
    : prior.band === latest.band ? "unchanged"
    : prior.band === "inside" ? "entered"
    : latest.band === "inside" ? "returned"
    : "reversed";
  return { status: "observed", event, ...identity, latest, prior } as const;
}
