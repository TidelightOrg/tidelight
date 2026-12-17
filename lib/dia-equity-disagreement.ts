import { normalizeDiaEquitySnapshot, type DiaEquityRequest } from "./dia-equity-oracle.ts";
import { DEFAULT_MARKET_COMPARISON_WINDOW_MS } from "./source-aware-market-data.ts";
import { tokenPriceGapBand } from "./token-price-gap.ts";
import { hasEffectiveInstrumentEvidence, measureVerifiedTokenPriceGap, verifiedTokenPriceInputs, type TokenPriceObservation } from "./verified-token-price-gap.ts";

export type InternalDisagreementReview = {
  scope: "internal_equity_disagreement";
  status: "approved" | "denied" | "pending";
  assetId: string;
  tokenInstrumentId: string;
  shareInstrumentId: string;
  tokenCanonicalId: string;
  tokenUnit: string;
  shareUnit: string;
  tokenSourceId: string;
  shareSourceId: string;
  tokenSourceUrl: string;
  shareSourceUrl: string;
  tokenTermsUrl: string;
  shareTermsUrl: string;
  oracleTermsUrl: string;
  oracleContract: string;
  marketBasis: "last_trade";
  oracleSourceClass: "equity_or_token_fallback";
  termsUrl: string;
  observedAtMs: number;
  effectiveFromMs: number;
  expiresAtMs: number;
};

type Unavailable = "invalid_threshold" | "missing_input" | "unverified_pair" | "unavailable_oracle"
  | "different_asset" | "incompatible_basis" | "source_conflict" | "clock_mismatch"
  | "comparison_not_approved" | "unsupported_precision";

function reject(reason: Unavailable) {
  return { status: "unavailable", reason } as const;
}

function host(url: string) {
  if (typeof url !== "string") return null;
  try {
    const source = new URL(url);
    return source.protocol === "https:" && !source.username && !source.password
      ? source.hostname.replace(/^www\./, "").replace(/\.$/, "") : null;
  } catch {
    return null;
  }
}

function same(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function time(value: number) {
  return Number.isSafeInteger(value) && value > 0;
}

function direction(band: "premium" | "discount" | "inside") {
  return band === "premium" ? "above" : band === "discount" ? "below" : "inside";
}

export function assessDiaEquityDisagreement(input: {
  market: TokenPriceObservation | null;
  request: DiaEquityRequest | null;
  snapshot: Parameters<typeof normalizeDiaEquitySnapshot>[1];
  review: InternalDisagreementReview | null;
  thresholdBps: number;
}) {
  const { market, request, snapshot, review, thresholdBps } = input;
  if (!Number.isSafeInteger(thresholdBps) || thresholdBps < 1 || thresholdBps >= 10_000) return reject("invalid_threshold");
  if (!market || !request || !snapshot) return reject("missing_input");
  if (!time(market.evaluatedAtMs) || request.evaluatedAtMs !== market.evaluatedAtMs) return reject("clock_mismatch");
  const pair = measureVerifiedTokenPriceGap(market);
  if (pair.status !== "verified") return reject("unverified_pair");
  const { token, reference, ratio, evaluatedAtMs } = pair;
  const oracle = normalizeDiaEquitySnapshot(request, snapshot);
  if (oracle.status !== "indicative") return reject("unavailable_oracle");
  const asset = token.instrument.underlying;
  if (!asset || asset.assetClass !== "equity" || asset.assetId !== oracle.assetId || asset.symbol !== oracle.symbol
    || reference.instrument.baseUnit !== oracle.symbol
    || (reference.instrument.underlying && reference.instrument.underlying.symbol !== oracle.symbol)) {
    return reject("different_asset");
  }
  if (pair.gap.currency !== "USD" || token.session !== "regular" || oracle.session !== "regular_window"
    || token.quote.basis !== "last_trade") return reject("incompatible_basis");
  const tokenHost = host(token.source.url);
  const shareHost = host(reference.source.url);
  if (!tokenHost || !shareHost || tokenHost === shareHost
    || [tokenHost, shareHost].some(site => site === "diadata.org" || site.endsWith(".diadata.org"))
    || same(token.source.id, reference.source.id) || same(token.instrument.providerId, reference.instrument.providerId)
    || same(token.instrument.venueId!, reference.instrument.venueId!)) return reject("source_conflict");
  const clocks = [token.providerTimestampMs, reference.providerTimestampMs, oracle.providerTimestampMs];
  const first = Math.min(...clocks);
  if (!clocks.every(time) || Math.max(...clocks) - first > DEFAULT_MARKET_COMPARISON_WINDOW_MS
    || ratio.effectiveFromMs > first || oracle.permission.validFromMs > first || oracle.binding.validFromMs > first
    || [token, reference].some(q => {
      const session = q.sessionEvidence;
      const rights = q.distributionEvidence;
      return !hasEffectiveInstrumentEvidence(q, first)
        || ![q.observedAtMs, session.observedAtMs, session.effectiveFromMs, session.effectiveUntilMs,
        rights.observedAtMs, rights.effectiveAtMs].every(time)
        || session.effectiveFromMs > first || session.effectiveUntilMs <= evaluatedAtMs
        || rights.effectiveAtMs > first || !rights.expiresAtMs || !time(rights.expiresAtMs);
    })) {
    return reject("clock_mismatch");
  }
  if (!review || review.scope !== "internal_equity_disagreement" || review.status !== "approved"
    || review.marketBasis !== token.quote.basis || review.oracleSourceClass !== oracle.sourceClass
    || review.assetId !== asset.assetId || review.oracleContract !== oracle.binding.contractAddress
    || review.tokenInstrumentId !== token.instrument.id || review.shareInstrumentId !== reference.instrument.id
    || review.tokenCanonicalId !== token.exactInstrumentMapping.canonicalInstrumentId
    || review.tokenUnit !== token.quote.baseUnit || review.shareUnit !== reference.quote.baseUnit
    || review.tokenSourceUrl !== token.source.url || review.shareSourceUrl !== reference.source.url
    || review.tokenTermsUrl !== token.distributionEvidence.termsUrl || review.shareTermsUrl !== reference.distributionEvidence.termsUrl
    || review.oracleTermsUrl !== oracle.permission.sourceUrl
    || !host(review.tokenTermsUrl) || !host(review.shareTermsUrl)
    || review.tokenSourceId !== token.source.id || review.shareSourceId !== reference.source.id || !host(review.termsUrl)
    || ![review.observedAtMs, review.effectiveFromMs, review.expiresAtMs].every(time)
    || review.observedAtMs > Math.min(token.observedAtMs, reference.observedAtMs, oracle.observedAtMs)
    || review.effectiveFromMs > first || review.expiresAtMs <= evaluatedAtMs) {
    return reject("comparison_not_approved");
  }
  const prices = verifiedTokenPriceInputs(pair);
  const tokenToShare = tokenPriceGapBand(prices, thresholdBps);
  const oracleToShare = tokenPriceGapBand({ ...prices, tokenPrice: oracle.priceUsdPerShare, sharesPerToken: "1" }, thresholdBps);
  const tokenToOracle = tokenPriceGapBand({ ...prices, sharePrice: oracle.priceUsdPerShare }, thresholdBps);
  if (!tokenToShare || !oracleToShare || !tokenToOracle) return reject("unsupported_precision");
  return {
    status: "internal_check", assetId: asset.assetId, evaluatedAtMs, thresholdBps,
    tokenToShare: direction(tokenToShare),
    oracleToShare: direction(oracleToShare),
    tokenToOracle: direction(tokenToOracle),
    providerTimesMs: { token: token.providerTimestampMs, share: reference.providerTimestampMs, oracle: oracle.providerTimestampMs },
    oracleBlockHash: oracle.blockHash,
    oracleSourceClass: oracle.sourceClass,
    independentConfirmation: false,
    publicDistributionAllowed: false,
  } as const;
}
