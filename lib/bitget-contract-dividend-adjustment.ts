import type { CorporateActionSource } from "./corporate-actions.ts";

export type ContractDividendAdjustmentObservation = {
  noticeId: string;
  kind: "processing_started" | "adjustment_recorded";
  sourceClaim: "processing_started" | "adjustment_recorded";
  observedAt: string;
  source: CorporateActionSource;
};

export type ContractIdentityEvidence = {
  source: {
    organization: string;
    url: string;
    recordId: string | null;
    publishedAt: string | null;
    retrievedAt: string | null;
    providerTimestamp: string | null;
    requestTimeMs: number | null;
    contentSha256: string | null;
    digestRepresentation: "raw_http_body_sha256" | "extracted_markdown_utf8_sha256" | "not_captured";
  };
  matchedClaims: string[];
};

export const META_ISSUER_DIVIDEND_TERMS = {
  amountPerShare: "0.525",
  currency: "USD",
  recordDate: "2026-12-14",
  recordDateTiming: "close of business",
  payableDate: "2026-12-22",
  source: {
    organization: "Meta Investor Relations",
    url: "https://investor.atmeta.com/investor-news/press-release-details/2026/Meta-Announces-Quarterly-Cash-Dividend-f5cb64357/default.aspx",
    recordId: "Meta-Announces-Quarterly-Cash-Dividend-f5cb64357",
    publishedAt: null,
    retrievedAt: null,
    providerTimestamp: null,
    requestTimeMs: null,
    contentSha256: null,
    digestRepresentation: "not_captured",
  },
  matchedClaims: ["release date=2026-12-03", "declared amount=USD 0.525/share", "record date=2026-12-14 close of business", "payable date=2026-12-22"],
} as const;

export type ContractDividendAdjustmentNotice = {
  noticeId: string;
  actionKind: "cash_dividend";
  contract: {
    venue: "Bitget";
    category: "USDT-FUTURES";
    productType: "stock_perpetual";
    symbol: "METAUSDT";
    underlyingTicker: "META";
    underlyingAssetId: "us-equity:cik-0001326801" | null;
    identityEvidence: ContractIdentityEvidence[];
  };
  underlyingDividend: {
    amountPerShare: string;
    currency: "USD";
    termsStatus: "provisional" | "final";
    finalTermsEvidence: CorporateActionSource | null;
    exDate: string;
    exDateTimeZoneLabel: "ET";
    exDatePrecision: "date_only";
  };
  venueAdjustment: {
    scheduledAtMs: number;
    scheduledLocalLabel: string;
    timeZoneLabel: "UTC+8";
    processing: "gradual";
  };
  source: CorporateActionSource;
  observation: ContractDividendAdjustmentObservation | null;
};

export type ContractDividendAdjustmentStatus =
  | { status: "no_notice" }
  | { status: "invalid_notice"; reason: string }
  | { status: "conflicting_notices" }
  | { status: "stale_notice" }
  | { status: "scheduled"; notice: ContractDividendAdjustmentNotice }
  | { status: "not_observed"; notice: ContractDividendAdjustmentNotice }
  | { status: "observation_unverified"; notice: ContractDividendAdjustmentNotice }
  | { status: "observed"; notice: ContractDividendAdjustmentNotice; observation: ContractDividendAdjustmentObservation };

export const BITGET_META_DIVIDEND_NOTICE_ID = "12560603902650";
export const BITGET_META_DIVIDEND_SOURCE_URL = "https://www.bitget.com/support/articles/12560603902650";
export const BITGET_META_DIVIDEND_NOTICE_RETRIEVED_AT = "2026-12-11T21:14:17.000Z";
export const BITGET_META_DIVIDEND_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const source: CorporateActionSource = {
  organization: "Bitget",
  url: BITGET_META_DIVIDEND_SOURCE_URL,
  recordId: BITGET_META_DIVIDEND_NOTICE_ID,
  publishedAt: null,
  retrievedAt: BITGET_META_DIVIDEND_NOTICE_RETRIEVED_AT,
  contentSha256: "2abf8097bafbf7a2bb4056c0c6d626381897ee59fc313afbda365494b6ab540f",
};

export const BITGET_META_DIVIDEND_NOTICE: ContractDividendAdjustmentNotice = {
  noticeId: `bitget-${BITGET_META_DIVIDEND_NOTICE_ID}`,
  actionKind: "cash_dividend",
  contract: {
    venue: "Bitget",
    category: "USDT-FUTURES",
    productType: "stock_perpetual",
    symbol: "METAUSDT",
    underlyingTicker: "META",
    underlyingAssetId: "us-equity:cik-0001326801",
    identityEvidence: [
      {
        source: {
          organization: "Bitget",
          url: "https://api.bitget.com/api/v3/market/instruments?category=USDT-FUTURES&symbol=METAUSDT",
          recordId: "METAUSDT",
          publishedAt: null,
          retrievedAt: "2026-12-11T21:17:19.656Z",
          providerTimestamp: "2026-12-11T21:17:19.656Z",
          requestTimeMs: 1797023839656,
          contentSha256: null,
          digestRepresentation: "not_captured",
        },
        matchedClaims: [
          "symbol=METAUSDT",
          "baseCoin=META",
          "category=USDT-FUTURES",
          "product=stock perpetual",
          "ISIN=US30303M1027",
          "status=online",
        ],
      },
      {
        source: {
          organization: "U.S. Securities and Exchange Commission",
          url: "https://data.sec.gov/submissions/CIK0001326801.json",
          recordId: "CIK0001326801",
          publishedAt: null,
          retrievedAt: null,
          providerTimestamp: null,
          requestTimeMs: null,
          contentSha256: null,
          digestRepresentation: "not_captured",
        },
        matchedClaims: [
          "CIK=0001326801",
          "issuer=Meta Platforms, Inc.",
          "ticker=META",
          "ticker=METAM",
          "exchange=Nasdaq (listed twice in SEC submissions)",
        ],
      },
    ],
  },
  underlyingDividend: {
    amountPerShare: "0.52",
    currency: "USD",
    termsStatus: "provisional",
    finalTermsEvidence: null,
    exDate: "2026-12-14",
    exDateTimeZoneLabel: "ET",
    exDatePrecision: "date_only",
  },
  venueAdjustment: {
    scheduledAtMs: Date.parse("2026-12-12T09:00:00+08:00"),
    scheduledLocalLabel: "Dec 12, 2026 · 09:00",
    timeZoneLabel: "UTC+8",
    processing: "gradual",
  },
  source,
  observation: null,
};

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.includes("T") && Number.isFinite(Date.parse(value));
}

function isValidSource(value: unknown): value is CorporateActionSource {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<CorporateActionSource>;
  if (typeof candidate.url !== "string" || candidate.url.trim().length === 0) return false;
  let parsedUrl: URL;
  try { parsedUrl = new URL(candidate.url); } catch { return false; }
  return parsedUrl.protocol === "https:"
    && typeof candidate.organization === "string" && candidate.organization.trim().length > 0
    && (candidate.recordId === null || (typeof candidate.recordId === "string" && candidate.recordId.trim().length > 0))
    && (candidate.publishedAt === null || isIsoTimestamp(candidate.publishedAt))
    && isIsoTimestamp(candidate.retrievedAt)
    && typeof candidate.contentSha256 === "string" && /^[a-f0-9]{64}$/i.test(candidate.contentSha256);
}

function isValidIdentityEvidence(value: unknown, assetId: string | null): value is ContractIdentityEvidence[] {
  if (!Array.isArray(value) || !value.every((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const candidate = item as Partial<ContractIdentityEvidence>;
    const source = candidate.source;
    if (!source || typeof source !== "object") return false;
    if (typeof source.url !== "string" || source.url.trim().length === 0) return false;
    let parsedUrl: URL;
    try { parsedUrl = new URL(source.url); } catch { return false; }
    return parsedUrl.protocol === "https:"
      && typeof source.organization === "string" && source.organization.trim().length > 0
      && (source.recordId === null || (typeof source.recordId === "string" && source.recordId.trim().length > 0))
      && (source.publishedAt === null || isIsoTimestamp(source.publishedAt))
      && (source.retrievedAt === null || isIsoTimestamp(source.retrievedAt))
      && (source.providerTimestamp === null || isIsoTimestamp(source.providerTimestamp))
      && (source.requestTimeMs === null || Number.isSafeInteger(source.requestTimeMs))
      && (source.contentSha256 === null || /^[a-f0-9]{64}$/i.test(source.contentSha256))
      && ["raw_http_body_sha256", "extracted_markdown_utf8_sha256", "not_captured"].includes(source.digestRepresentation)
      && ((source.contentSha256 === null) === (source.digestRepresentation === "not_captured"))
      && Array.isArray(candidate.matchedClaims)
      && candidate.matchedClaims.every((claim) => typeof claim === "string" && claim.trim().length > 0);
  })) return false;

  if (assetId === null) return true;
  const bitget = value.find((item) => item.source.organization === "Bitget" && item.source.recordId === "METAUSDT");
  const sec = value.find((item) => item.source.organization === "U.S. Securities and Exchange Commission" && item.source.recordId === "CIK0001326801");
  return assetId === "us-equity:cik-0001326801"
    && bitget?.source.url === "https://api.bitget.com/api/v3/market/instruments?category=USDT-FUTURES&symbol=METAUSDT"
    && bitget.source.retrievedAt === "2026-12-11T21:17:19.656Z"
    && bitget.source.providerTimestamp === "2026-12-11T21:17:19.656Z"
    && bitget.source.requestTimeMs === 1797023839656
    && bitget.source.digestRepresentation === "not_captured"
    && ["symbol=METAUSDT", "baseCoin=META", "category=USDT-FUTURES", "product=stock perpetual", "ISIN=US30303M1027"].every((claim) => bitget.matchedClaims.includes(claim))
    && sec?.source.url === "https://data.sec.gov/submissions/CIK0001326801.json"
    && sec.source.retrievedAt === null
    && sec.source.providerTimestamp === null
    && sec.source.requestTimeMs === null
    && sec.source.digestRepresentation === "not_captured"
    && ["CIK=0001326801", "issuer=Meta Platforms, Inc.", "ticker=META", "exchange=Nasdaq (listed twice in SEC submissions)"].every((claim) => sec.matchedClaims.includes(claim));
}

function isValidObservation(value: unknown, notice: ContractDividendAdjustmentNotice): value is ContractDividendAdjustmentObservation {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const observation = value as Partial<ContractDividendAdjustmentObservation>;
  if (observation.noticeId !== notice.noticeId
    || (observation.kind !== "processing_started" && observation.kind !== "adjustment_recorded")
    || observation.sourceClaim !== observation.kind
    || !isIsoTimestamp(observation.observedAt)
    || Date.parse(observation.observedAt) < notice.venueAdjustment.scheduledAtMs
    || !isValidSource(observation.source)
    || observation.source.organization !== "Bitget"
    || observation.source.url === notice.source.url
    || observation.source.recordId === null
    || observation.source.recordId === notice.source.recordId
    || observation.source.contentSha256 === notice.source.contentSha256
    || Date.parse(observation.source.retrievedAt) < Date.parse(observation.observedAt)) return false;
  const sourceUrl = new URL(observation.source.url);
  if (sourceUrl.hostname !== "bitget.com" && sourceUrl.hostname !== "www.bitget.com" && sourceUrl.hostname !== "api.bitget.com") return false;
  return true;
}

function isValidNotice(value: unknown): value is ContractDividendAdjustmentNotice {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const notice = value as Partial<ContractDividendAdjustmentNotice>;
  const contract = notice.contract;
  const dividend = notice.underlyingDividend;
  const adjustment = notice.venueAdjustment;
  const finalTermsProvenanceValid = dividend?.termsStatus === "provisional" && dividend.finalTermsEvidence === null;
  return notice.noticeId === `bitget-${BITGET_META_DIVIDEND_NOTICE_ID}`
    && notice.actionKind === "cash_dividend"
    && contract?.venue === "Bitget"
    && contract.category === "USDT-FUTURES"
    && contract.productType === "stock_perpetual"
    && contract.symbol === "METAUSDT"
    && contract.underlyingTicker === "META"
    && (contract.underlyingAssetId === null || contract.underlyingAssetId === "us-equity:cik-0001326801")
    && isValidIdentityEvidence(contract.identityEvidence, contract.underlyingAssetId)
    && typeof dividend?.amountPerShare === "string"
    && /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(dividend.amountPerShare)
    && dividend.currency === "USD"
    && finalTermsProvenanceValid
    && dividend.exDate === "2026-12-14"
    && dividend.exDateTimeZoneLabel === "ET"
    && dividend.exDatePrecision === "date_only"
    && adjustment !== undefined
    && Number.isSafeInteger(adjustment.scheduledAtMs)
    && adjustment.scheduledAtMs === BITGET_META_DIVIDEND_NOTICE.venueAdjustment.scheduledAtMs
    && adjustment.scheduledLocalLabel === "Dec 12, 2026 · 09:00"
    && adjustment.timeZoneLabel === "UTC+8"
    && adjustment.processing === "gradual"
    && isValidSource(notice.source)
    && notice.source.organization === "Bitget"
    && notice.source.url === BITGET_META_DIVIDEND_SOURCE_URL
    && notice.source.recordId === BITGET_META_DIVIDEND_NOTICE_ID
    && /^[a-f0-9]{64}$/i.test(notice.source.contentSha256)
    && isIsoTimestamp(notice.source.retrievedAt)
    && (notice.source.publishedAt === null || isIsoTimestamp(notice.source.publishedAt))
    && Object.prototype.hasOwnProperty.call(notice, "observation")
    && (notice.observation === null || (typeof notice.observation === "object" && !Array.isArray(notice.observation)));
}

function stableCanonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableCanonical).join(",")}]`;
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableCanonical(object[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function noticeFingerprint(notice: ContractDividendAdjustmentNotice): string {
  return stableCanonical({
    noticeId: notice.noticeId,
    actionKind: notice.actionKind,
    contract: notice.contract,
    underlyingDividend: notice.underlyingDividend,
    venueAdjustment: notice.venueAdjustment,
    source: { url: notice.source.url, recordId: notice.source.recordId, contentSha256: notice.source.contentSha256 },
    observation: notice.observation && {
      noticeId: notice.observation.noticeId,
      kind: notice.observation.kind,
      sourceClaim: notice.observation.sourceClaim,
      observedAt: notice.observation.observedAt,
      source: {
        url: notice.observation.source?.url,
        recordId: notice.observation.source?.recordId,
        contentSha256: notice.observation.source?.contentSha256,
      },
    },
  });
}

export function evaluateContractDividendAdjustmentNotices(
  rawNotices: unknown[],
  evaluatedAtMs: number,
  maxAgeMs = BITGET_META_DIVIDEND_MAX_AGE_MS,
): ContractDividendAdjustmentStatus {
  if (!Number.isSafeInteger(evaluatedAtMs) || evaluatedAtMs <= 0 || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 0) {
    return { status: "invalid_notice", reason: "evaluation_clock_invalid" };
  }
  if (!Array.isArray(rawNotices) || rawNotices.length === 0) return { status: "no_notice" };
  if (!rawNotices.every(isValidNotice)) return { status: "invalid_notice", reason: "notice_or_provenance_invalid" };
  const notices = rawNotices as ContractDividendAdjustmentNotice[];
  const uniqueDigests = new Set(notices.map(noticeFingerprint));
  if (uniqueDigests.size !== 1) return { status: "conflicting_notices" };
  const notice = notices[0];
  const retrievedAtMs = Date.parse(notice.source.retrievedAt);
  if (retrievedAtMs > evaluatedAtMs) return { status: "invalid_notice", reason: "source_timestamp_is_in_the_future" };
  if (evaluatedAtMs - retrievedAtMs > maxAgeMs) return { status: "stale_notice" };
  if (notice.observation) {
    if (!isValidObservation(notice.observation, notice)
      || Date.parse(notice.observation.source.retrievedAt) > evaluatedAtMs) return { status: "observation_unverified", notice };
    return { status: "observed", notice, observation: notice.observation };
  }
  return evaluatedAtMs < notice.venueAdjustment.scheduledAtMs
    ? { status: "scheduled", notice }
    : { status: "not_observed", notice };
}

export function getContractDividendAdjustmentCardViewModel(
  rawNotices: unknown[],
  evaluatedAtMs: number,
  maxAgeMs = BITGET_META_DIVIDEND_MAX_AGE_MS,
) {
  const evaluation = evaluateContractDividendAdjustmentNotices(rawNotices, evaluatedAtMs, maxAgeMs);
  const showDetails = evaluation.status === "scheduled" || evaluation.status === "not_observed" || evaluation.status === "observed";
  return {
    evaluation,
    showDetails,
    visibleNotice: showDetails && "notice" in evaluation ? evaluation.notice : null,
    visibleIssuerTerms: showDetails
      && "notice" in evaluation
      && evaluation.notice.contract.underlyingAssetId !== null
      ? META_ISSUER_DIVIDEND_TERMS
      : null,
  } as const;
}
