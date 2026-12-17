import { validateCorporateActionEvent, type CashDividendEvent, type CorporateActionEvent, type CorporateActionSource } from "./corporate-actions.ts";

export type StockPerpNoticeSource = Omit<CorporateActionSource, "retrievedAt" | "contentSha256"> & {
  retrievedAt: string | null;
  contentSha256: string | null;
  digestRepresentation: "raw_http_body_sha256" | "extracted_markdown_utf8_sha256" | "not_captured";
  captureStatus: "article_retrieved" | "indexed_excerpt_only" | "settlement_record" | "split_result_record";
  canonicalUrl: string | null;
};

export type BitgetStockPerpContractIdentity = {
  venue: "Bitget";
  category: "USDT-FUTURES" | null;
  productType: "stock_perpetual";
  symbol: string;
  underlyingTicker: string | null;
  underlyingAssetId: string | null;
};

export type VerifiedSettlementReconciliation = {
  noticeId: string;
  contractSymbol: string;
  settlementAtMs: number;
  amount: string;
  currency: string;
  evidenceClaims: {
    status: "settled";
    noticeId: string;
    contractSymbol: string;
    settlementAtMs: number;
    amount: string;
    currency: string;
  };
  source: StockPerpNoticeSource;
};

export type BitgetDividendFundingSettlementNotice = {
  kind: "dividend_funding_settlement";
  noticeId: string;
  contract: BitgetStockPerpContractIdentity;
  settlement: {
    scheduledAtMs: number;
    scheduleTimeZone: "UTC+8";
    queueTakesPrecedence: true | null;
    underlyingExDate: { date: string; timeZoneLabel: "ET"; precision: "date_only" };
    amount: { status: "unknown" | "not_disclosed" | "provisional" | "estimated" | "final_issuer_amount"; value: string | null; currency: string | null };
    estimateMayBeUsedIfFinalIssuerAmountIsUnavailable: boolean | null;
    entryType: "funding_fee";
    separateFromPeriodicFunding: true;
  };
  source: StockPerpNoticeSource;
  reconciliation: VerifiedSettlementReconciliation | null;
};

export type BitgetMarginTierNotice = {
  kind: "margin_leverage_tier_change";
  noticeId: string;
  contract: BitgetStockPerpContractIdentity;
  effectiveAtMs: number;
  effectiveTimeBasis: "source_exact";
  changedParameters: Array<"leverage" | "position_tiers" | "maintenance_margin_rate">;
  values: null;
  application: { appliedAtMs: null; source: null };
  source: StockPerpNoticeSource;
};

export type VerifiedReverseSplitReconciliation = {
  noticeId: string;
  contractSymbol: string;
  adjustedAtMs: number;
  tradingResumedAtMs: number;
  evidenceClaims: {
    status: "adjusted_and_resumed";
    noticeId: string;
    contractSymbol: string;
    adjustedAtMs: number;
    tradingResumedAtMs: number;
    newUnits: number;
    oldUnits: number;
  };
  source: StockPerpNoticeSource;
};

export type BitgetReverseSplitNotice = {
  kind: "stock_reverse_split";
  noticeId: string;
  contract: BitgetStockPerpContractIdentity;
  underlyingEffectiveDate: { date: string; timeZoneLabel: "ET"; precision: "date_only" };
  ratio: { newUnits: number; oldUnits: number };
  venueSchedule: { haltStartsAtMs: number; expectedResumeAtMs: number; possibleDelayUntilMs: number; timeZoneLabel: "UTC+8" };
  noticeEffects: { outstandingOrdersCanceled: true; protectiveOrdersCanceled: true; protectiveOrdersAutoRestored: false };
  source: StockPerpNoticeSource;
  reconciliation: VerifiedReverseSplitReconciliation | null;
};

export type BitgetStockPerpNotice = BitgetDividendFundingSettlementNotice | BitgetMarginTierNotice | BitgetReverseSplitNotice;

export type BitgetStockPerpNoticeState =
  | { kind: "dividend_funding_settlement"; noticeId: string; status: "announced" | "estimated_amount_announced" | "settlement_unobserved" | "reconciliation_unverified" | "reconciliation_verified" | "source_incomplete" | "stale_notice"; notice: BitgetDividendFundingSettlementNotice }
  | { kind: "margin_leverage_tier_change"; noticeId: string; status: "announced" | "effective_time_elapsed_unverified" | "source_incomplete" | "stale_notice"; notice: BitgetMarginTierNotice }
  | { kind: "stock_reverse_split"; noticeId: string; status: "announced" | "scheduled_halt_window" | "halt_window_elapsed_unverified" | "reconciliation_unverified" | "reconciliation_verified" | "source_incomplete" | "stale_notice"; notice: BitgetReverseSplitNotice };

export type BitgetStockPerpNoticeEvaluation =
  | { status: "no_notice" }
  | { status: "invalid_notice"; reason: string }
  | { status: "conflicting_notices" }
  | { status: "available"; notices: BitgetStockPerpNoticeState[]; duplicateCount: number };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const isNonEmpty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isIsoTimestamp = (value: unknown): value is string => typeof value === "string"
  && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)
  && isIsoDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value + "T00:00:00.000Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
};
const isDigest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const isMoneyString = (value: unknown): value is string => typeof value === "string" && /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value);
const isSignedMoneyString = (value: unknown): value is string => typeof value === "string" && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && value !== "-0";

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (isRecord(value)) return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stableJson(value[key])).join(",") + "}";
  return JSON.stringify(value) ?? "null";
}

function isBitgetUrl(value: unknown): value is string {
  if (!isNonEmpty(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && ["bitget.com", "www.bitget.com", "api.bitget.com"].includes(url.hostname)
      && url.username.length === 0
      && url.password.length === 0
      && url.port.length === 0;
  } catch {
    return false;
  }
}

function validSource(value: unknown): value is StockPerpNoticeSource {
  if (!isRecord(value)) return false;
  const source = value as Partial<StockPerpNoticeSource>;
  const hasDigest = source.contentSha256 !== null;
  const indexedOnly = source.captureStatus === "indexed_excerpt_only";
  if (source.organization !== "Bitget"
    || !isBitgetUrl(source.url)
    || (source.canonicalUrl !== null && !isBitgetUrl(source.canonicalUrl))
    || !isNonEmpty(source.recordId)
    || (source.publishedAt !== null && !isIsoTimestamp(source.publishedAt))
    || (source.retrievedAt !== null && !isIsoTimestamp(source.retrievedAt))
    || (hasDigest && !isDigest(source.contentSha256))
    || typeof source.digestRepresentation !== "string"
    || !["raw_http_body_sha256", "extracted_markdown_utf8_sha256", "not_captured"].includes(source.digestRepresentation)
    || (hasDigest === (source.digestRepresentation === "not_captured"))
    || typeof source.captureStatus !== "string"
    || !["article_retrieved", "indexed_excerpt_only", "settlement_record", "split_result_record"].includes(source.captureStatus)) return false;
  if (indexedOnly && (source.retrievedAt !== null || source.contentSha256 !== null)) return false;
  if (!indexedOnly && !isIsoTimestamp(source.retrievedAt)) return false;
  if (isIsoTimestamp(source.publishedAt) && isIsoTimestamp(source.retrievedAt) && Date.parse(source.publishedAt) > Date.parse(source.retrievedAt)) return false;
  if ((source.captureStatus === "settlement_record" || source.captureStatus === "split_result_record") && !hasDigest) return false;
  return true;
}

function validContract(value: unknown): value is BitgetStockPerpContractIdentity {
  return isRecord(value)
    && value.venue === "Bitget"
    && (value.category === null || value.category === "USDT-FUTURES")
    && value.productType === "stock_perpetual"
    && typeof value.symbol === "string" && /^[A-Z0-9._-]{1,40}$/.test(value.symbol)
    && (value.underlyingTicker === null || (typeof value.underlyingTicker === "string" && /^[A-Z][A-Z0-9.-]{0,14}$/.test(value.underlyingTicker)))
    && (value.underlyingAssetId === null || isNonEmpty(value.underlyingAssetId));
}

const articleRecordId = (url: string) => new URL(url).pathname.match(/\/support\/articles\/(\d+)\/?$/)?.[1] ?? null;

function distinctResultSource(source: StockPerpNoticeSource, notice: StockPerpNoticeSource) {
  const shortUrl = (value: string) => {
    const u = new URL(value);
    return u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/$/, "");
  };
  const announced = [notice.url, ...(notice.canonicalUrl ? [notice.canonicalUrl] : [])];
  const observed = [source.url, ...(source.canonicalUrl ? [source.canonicalUrl] : [])];
  const announcedRecords = new Set([notice.recordId, ...announced.map(articleRecordId)].filter(Boolean));
  if (announcedRecords.has(source.recordId) || observed.some(url => {
    const id = articleRecordId(url);
    return (id !== null && (announcedRecords.has(id) || id !== source.recordId)) || announced.some(page => shortUrl(page) === shortUrl(url));
  })) return false;
  return Boolean(source.contentSha256 && source.contentSha256.toLowerCase() !== notice.contentSha256?.toLowerCase());
}

function validReconciliation(value: unknown, notice: BitgetDividendFundingSettlementNotice, evaluatedAtMs: number): value is VerifiedSettlementReconciliation {
  if (!isRecord(value) || !isRecord(value.evidenceClaims)) return false;
  const source = value.source;
  if (!validSource(source)) return false;
  const reconciliation = value as Partial<VerifiedSettlementReconciliation>;
  const claims = value.evidenceClaims as Record<string, unknown>;
  return notice.contract.category === "USDT-FUTURES"
    && reconciliation.noticeId === notice.noticeId
    && reconciliation.contractSymbol === notice.contract.symbol
    && Number.isSafeInteger(reconciliation.settlementAtMs)
    && Number(reconciliation.settlementAtMs) >= notice.settlement.scheduledAtMs
    && Number(reconciliation.settlementAtMs) <= evaluatedAtMs
    && isSignedMoneyString(reconciliation.amount)
    && typeof reconciliation.currency === "string" && /^[A-Z]{3,5}$/.test(reconciliation.currency)
    && claims.status === "settled"
    && claims.noticeId === reconciliation.noticeId
    && claims.contractSymbol === reconciliation.contractSymbol
    && claims.settlementAtMs === reconciliation.settlementAtMs
    && claims.amount === reconciliation.amount
    && claims.currency === reconciliation.currency
    && source.captureStatus === "settlement_record"
    && source.organization === "Bitget"
    && distinctResultSource(source, notice.source)
    && isIsoTimestamp(source.retrievedAt)
    && Date.parse(source.retrievedAt) <= evaluatedAtMs
    && Date.parse(source.retrievedAt) >= Number(reconciliation.settlementAtMs)
    && (source.publishedAt === null || Date.parse(source.publishedAt) >= Number(reconciliation.settlementAtMs));
}

function validReverseSplitReconciliation(value: unknown, notice: BitgetReverseSplitNotice, evaluatedAtMs: number): value is VerifiedReverseSplitReconciliation {
  if (!isRecord(value) || !isRecord(value.evidenceClaims) || !validSource(value.source)) return false;
  const { source, evidenceClaims: claims, adjustedAtMs, tradingResumedAtMs } = value;
  if (!Number.isSafeInteger(adjustedAtMs) || !Number.isSafeInteger(tradingResumedAtMs)) return false;
  return value.noticeId === notice.noticeId && value.contractSymbol === notice.contract.symbol
    && Number(adjustedAtMs) >= notice.venueSchedule.haltStartsAtMs
    && Number(tradingResumedAtMs) >= Number(adjustedAtMs)
    && Number(tradingResumedAtMs) <= evaluatedAtMs
    && claims.status === "adjusted_and_resumed"
    && claims.noticeId === value.noticeId && claims.contractSymbol === value.contractSymbol
    && claims.adjustedAtMs === adjustedAtMs && claims.tradingResumedAtMs === tradingResumedAtMs
    && claims.newUnits === notice.ratio.newUnits && claims.oldUnits === notice.ratio.oldUnits
    && source.captureStatus === "split_result_record" && distinctResultSource(source, notice.source)
    && (source.publishedAt === null || Date.parse(source.publishedAt) >= Number(tradingResumedAtMs))
    && isIsoTimestamp(source.retrievedAt) && Date.parse(source.retrievedAt) >= Number(tradingResumedAtMs)
    && Date.parse(source.retrievedAt) <= evaluatedAtMs;
}

function validNotice(value: unknown): value is BitgetStockPerpNotice {
  if (!isRecord(value) || !validContract(value.contract) || !validSource(value.source) || !isNonEmpty(value.noticeId) || value.noticeId !== value.source.recordId
    || (value.source.captureStatus !== "article_retrieved" && value.source.captureStatus !== "indexed_excerpt_only")
    || articleRecordId(value.source.url) !== value.noticeId
    || (value.source.canonicalUrl !== null && articleRecordId(value.source.canonicalUrl) !== value.noticeId)) return false;
  if (value.kind === "stock_reverse_split") {
    const { contract, underlyingEffectiveDate: date, ratio, venueSchedule: schedule, noticeEffects: effects } = value;
    return contract.category === "USDT-FUTURES" && value.source.captureStatus === "article_retrieved"
      && isRecord(date) && isIsoDate(date.date) && date.timeZoneLabel === "ET" && date.precision === "date_only"
      && isRecord(ratio) && Number.isSafeInteger(ratio.newUnits) && Number.isSafeInteger(ratio.oldUnits)
      && Number(ratio.newUnits) > 0 && Number(ratio.oldUnits) > Number(ratio.newUnits)
      && isRecord(schedule) && schedule.timeZoneLabel === "UTC+8"
      && Number.isSafeInteger(schedule.haltStartsAtMs) && Number(schedule.haltStartsAtMs) > 0
      && Number.isSafeInteger(schedule.expectedResumeAtMs) && Number(schedule.expectedResumeAtMs) > Number(schedule.haltStartsAtMs)
      && Number.isSafeInteger(schedule.possibleDelayUntilMs) && Number(schedule.possibleDelayUntilMs) >= Number(schedule.expectedResumeAtMs)
      && isRecord(effects) && effects.outstandingOrdersCanceled === true && effects.protectiveOrdersCanceled === true
      && effects.protectiveOrdersAutoRestored === false
      && Object.prototype.hasOwnProperty.call(value, "reconciliation")
      && (value.reconciliation === null || isRecord(value.reconciliation));
  }
  if (value.kind === "dividend_funding_settlement") {
    if (value.source.captureStatus !== "article_retrieved" || !isRecord(value.settlement)) return false;
    const settlement = value.settlement as Record<string, unknown>;
    const amount = settlement.amount;
    if (!isRecord(amount) || !Number.isSafeInteger(settlement.scheduledAtMs) || Number(settlement.scheduledAtMs) <= 0 || settlement.scheduleTimeZone !== "UTC+8"
      || (settlement.queueTakesPrecedence !== true && settlement.queueTakesPrecedence !== null) || settlement.entryType !== "funding_fee" || settlement.separateFromPeriodicFunding !== true
      || (typeof settlement.estimateMayBeUsedIfFinalIssuerAmountIsUnavailable !== "boolean" && settlement.estimateMayBeUsedIfFinalIssuerAmountIsUnavailable !== null)
      || !isRecord(settlement.underlyingExDate) || !isIsoDate(settlement.underlyingExDate.date)
      || settlement.underlyingExDate.timeZoneLabel !== "ET" || settlement.underlyingExDate.precision !== "date_only") return false;
    const status = amount.status;
    if (typeof status !== "string" || !["unknown", "not_disclosed", "provisional", "estimated", "final_issuer_amount"].includes(status)) return false;
    if ((status === "unknown" || status === "not_disclosed") && (amount.value !== null || amount.currency !== null)) return false;
    if ((status === "provisional" || status === "estimated" || status === "final_issuer_amount") && (!isMoneyString(amount.value) || typeof amount.currency !== "string" || !/^[A-Z]{3,5}$/.test(amount.currency))) return false;
    return Object.prototype.hasOwnProperty.call(value, "reconciliation")
      && (value.reconciliation === null || isRecord(value.reconciliation));
  }
  if (value.kind === "margin_leverage_tier_change") {
    return Number.isSafeInteger(value.effectiveAtMs)
      && Number(value.effectiveAtMs) > 0
      && value.effectiveTimeBasis === "source_exact"
      && Array.isArray(value.changedParameters)
      && value.changedParameters.length > 0
      && new Set(value.changedParameters).size === value.changedParameters.length
      && value.changedParameters.every(item => typeof item === "string" && ["leverage", "position_tiers", "maintenance_margin_rate"].includes(item))
      && value.values === null
      && isRecord(value.application)
      && value.application.appliedAtMs === null
      && value.application.source === null;
  }
  return false;
}

function noticeKey(notice: BitgetStockPerpNotice): string {
  const time = notice.kind === "dividend_funding_settlement" ? notice.settlement.scheduledAtMs : notice.kind === "stock_reverse_split" ? notice.venueSchedule.haltStartsAtMs : notice.effectiveAtMs;
  return notice.kind + ":" + notice.contract.symbol + ":" + time;
}

function stateFor(notice: BitgetStockPerpNotice, evaluatedAtMs: number, maxAgeMs: number): BitgetStockPerpNoticeState {
  const retrievedAt = notice.source.retrievedAt;
  if (notice.kind === "stock_reverse_split") {
    const base = { kind: notice.kind, noticeId: notice.noticeId, notice };
    if (!retrievedAt || Date.parse(retrievedAt) > evaluatedAtMs) return { ...base, status: "source_incomplete" };
    if (evaluatedAtMs - Date.parse(retrievedAt) > maxAgeMs) return { ...base, status: "stale_notice" };
    if (notice.reconciliation !== null) {
      return { ...base, status: validReverseSplitReconciliation(notice.reconciliation, notice, evaluatedAtMs) ? "reconciliation_verified" : "reconciliation_unverified" };
    }
    const status = evaluatedAtMs < notice.venueSchedule.haltStartsAtMs ? "announced"
      : evaluatedAtMs < notice.venueSchedule.possibleDelayUntilMs ? "scheduled_halt_window"
      : "halt_window_elapsed_unverified";
    return { ...base, status };
  }
  if (notice.kind === "margin_leverage_tier_change") {
    if (!retrievedAt || Date.parse(retrievedAt) > evaluatedAtMs) {
      if (notice.source.captureStatus === "indexed_excerpt_only") {
        return evaluatedAtMs < notice.effectiveAtMs
          ? { kind: notice.kind, noticeId: notice.noticeId, status: "announced", notice }
          : { kind: notice.kind, noticeId: notice.noticeId, status: "effective_time_elapsed_unverified", notice };
      }
      return { kind: notice.kind, noticeId: notice.noticeId, status: "source_incomplete", notice };
    }
    if (evaluatedAtMs - Date.parse(retrievedAt) > maxAgeMs) return { kind: notice.kind, noticeId: notice.noticeId, status: "stale_notice", notice };
    return evaluatedAtMs < notice.effectiveAtMs
      ? { kind: notice.kind, noticeId: notice.noticeId, status: "announced", notice }
      : { kind: notice.kind, noticeId: notice.noticeId, status: "effective_time_elapsed_unverified", notice };
  }
  if (!retrievedAt || Date.parse(retrievedAt) > evaluatedAtMs) {
    return { kind: notice.kind, noticeId: notice.noticeId, status: "source_incomplete", notice };
  }
  if (evaluatedAtMs - Date.parse(retrievedAt) > maxAgeMs) return { kind: notice.kind, noticeId: notice.noticeId, status: "stale_notice", notice };
  if (notice.reconciliation !== null) {
    return validReconciliation(notice.reconciliation, notice, evaluatedAtMs)
      ? { kind: notice.kind, noticeId: notice.noticeId, status: "reconciliation_verified", notice }
      : { kind: notice.kind, noticeId: notice.noticeId, status: "reconciliation_unverified", notice };
  }
  if (evaluatedAtMs >= notice.settlement.scheduledAtMs) {
    return { kind: notice.kind, noticeId: notice.noticeId, status: "settlement_unobserved", notice };
  }
  return notice.settlement.amount.status === "estimated"
    ? { kind: notice.kind, noticeId: notice.noticeId, status: "estimated_amount_announced", notice }
    : { kind: notice.kind, noticeId: notice.noticeId, status: "announced", notice };
}

export function evaluateBitgetStockPerpNotices(rawNotices: unknown, evaluatedAtMs: number, maxAgeMs = 24 * 60 * 60 * 1000): BitgetStockPerpNoticeEvaluation {
  if (!Number.isSafeInteger(evaluatedAtMs) || evaluatedAtMs <= 0 || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 0) {
    return { status: "invalid_notice", reason: "evaluation_clock_invalid" };
  }
  if (!Array.isArray(rawNotices)) return { status: "invalid_notice", reason: "notice_list_invalid" };
  if (rawNotices.length === 0) return { status: "no_notice" };
  if (!rawNotices.every(validNotice)) return { status: "invalid_notice", reason: "notice_or_source_provenance_invalid" };

  const unique = new Map<string, BitgetStockPerpNotice>();
  const byNoticeId = new Map<string, BitgetStockPerpNotice>();
  let duplicateCount = 0;
  for (const notice of rawNotices as BitgetStockPerpNotice[]) {
    const priorId = byNoticeId.get(notice.noticeId);
    if (priorId && stableJson(priorId) !== stableJson(notice)) return { status: "conflicting_notices" };
    byNoticeId.set(notice.noticeId, notice);

    const duplicateKey = notice.kind + ":" + notice.contract.symbol + ":" + notice.noticeId;
    const previous = unique.get(duplicateKey);
    if (previous) {
      if (stableJson(previous) !== stableJson(notice)) return { status: "conflicting_notices" };
      duplicateCount += 1;
      continue;
    }
    unique.set(duplicateKey, notice);
  }

  const signatures = new Map<string, string>();
  for (const notice of unique.values()) {
    const key = noticeKey(notice);
    const signature = stableJson(notice);
    if (signatures.has(key) && signatures.get(key) !== signature) return { status: "conflicting_notices" };
    signatures.set(key, signature);
  }
  return { status: "available", notices: [...unique.values()].map(notice => stateFor(notice, evaluatedAtMs, maxAgeMs)), duplicateCount };
}

export function isIssuerShareholderDividend(value: unknown): value is CashDividendEvent {
  try {
    const event: CorporateActionEvent = validateCorporateActionEvent(value);
    return event.kind === "cash_dividend"
      && event.venue.toLowerCase() !== "bitget"
      && event.source.organization.toLowerCase() !== "bitget";
  } catch {
    return false;
  }
}
