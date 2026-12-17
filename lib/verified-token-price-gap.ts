import { hasCurrentPublicQuoteEvidence, type ExactMarketQuoteObservation } from "./exact-market-quote-comparison.ts";
import { DEFAULT_MARKET_COMPARISON_WINDOW_MS } from "./source-aware-market-data.ts";
import { calculateTokenPriceGap, type TokenPriceGap } from "./token-price-gap.ts";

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
      token: ExactMarketQuoteObservation;
      reference: ExactMarketQuoteObservation;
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

export function measureVerifiedTokenPriceGap(input: {
  token: ExactMarketQuoteObservation | null;
  reference: ExactMarketQuoteObservation | null;
  ratio: ShareRatioEvidence | null;
  evaluatedAtMs: number;
}): VerifiedTokenPriceGap {
  const { token, reference, ratio, evaluatedAtMs } = input;
  if (!hasCurrentPublicQuoteEvidence(token, evaluatedAtMs)
    || !hasCurrentPublicQuoteEvidence(reference, evaluatedAtMs)) {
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
  const gap = calculateTokenPriceGap({
    tokenPrice: plainPrice(token.quote.value),
    sharePrice: plainPrice(reference.quote.value),
    sharesPerToken: ratio.sharesPerToken,
    tokenCurrency: token.quote.currency,
    shareCurrency: reference.quote.currency,
  });
  return gap.status === "unavailable" ? gap : { status: "verified", gap, evaluatedAtMs, ratio, token, reference };
}
