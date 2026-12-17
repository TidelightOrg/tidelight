import {
  evaluateBitgetStockPerpNotices,
  type BitgetDividendFundingSettlementNotice,
  type BitgetReverseSplitNotice,
  type StockPerpNoticeSource,
} from "./bitget-stock-perp-notice-evidence.ts";

export const BITGET_ACTION_LEDGER_CHECKED_AT = "2026-12-17T00:30:21Z";
const BITGET_ACTION_LEDGER_CHECKED_MS = Date.parse(BITGET_ACTION_LEDGER_CHECKED_AT);
export const BITGET_ACTION_METHOD_URL = "https://www.bitget.com/support/articles/12560603902980";
export const BITGET_EWY_INITIAL_NOTICE_URL = "https://www.bitget.com/support/articles/12560603902997";
export const BITGET_EWY_REDUCE_ONLY_NOTICE_URL = "https://www.bitget.com/support/articles/12560603903150";

function article(id: string, checkedAt: string, path = "/support/articles/"): StockPerpNoticeSource {
  return {
    organization: "Bitget",
    url: "https://www.bitget.com" + path + id,
    canonicalUrl: null,
    recordId: id,
    publishedAt: null,
    retrievedAt: checkedAt,
    contentSha256: null,
    digestRepresentation: "not_captured",
    captureStatus: "article_retrieved",
  };
}

function contract(symbol: string, underlyingTicker: string) {
  return { venue: "Bitget", category: "USDT-FUTURES", productType: "stock_perpetual", symbol, underlyingTicker, underlyingAssetId: null } as const;
}

const cyph = {
  kind: "stock_reverse_split",
  noticeId: "12560603902790",
  contract: contract("CYPHUSDT", "CYPH"),
  underlyingEffectiveDate: { date: "2026-12-11", timeZoneLabel: "ET", precision: "date_only" },
  ratio: { newUnits: 1, oldUnits: 10 },
  venueSchedule: {
    haltStartsAtMs: Date.parse("2026-12-11T09:00:00+08:00"),
    expectedResumeAtMs: Date.parse("2026-12-11T09:30:00+08:00"),
    possibleDelayUntilMs: Date.parse("2026-12-11T22:40:00+08:00"),
    timeZoneLabel: "UTC+8",
  },
  noticeEffects: { outstandingOrdersCanceled: true, protectiveOrdersCanceled: true, protectiveOrdersAutoRestored: false },
  source: article("12560603902790", "2026-12-17T00:29:21Z", "/asia/support/articles/"),
  reconciliation: null,
} satisfies BitgetReverseSplitNotice;

function dividendNotice(symbol: string, underlyingTicker: string, id: string, date: string, schedule: string, amount: string, checkedAt: string, queued: true | null): BitgetDividendFundingSettlementNotice {
  return {
    kind: "dividend_funding_settlement",
    noticeId: id,
    contract: contract(symbol, underlyingTicker),
    settlement: {
      scheduledAtMs: Date.parse(schedule),
      scheduleTimeZone: "UTC+8",
      queueTakesPrecedence: queued,
      underlyingExDate: { date, timeZoneLabel: "ET", precision: "date_only" },
      amount: { status: "provisional", currency: "USD", value: amount },
      estimateMayBeUsedIfFinalIssuerAmountIsUnavailable: queued,
      entryType: "funding_fee",
      separateFromPeriodicFunding: true,
    },
    source: article(id, checkedAt),
    reconciliation: null,
  };
}

const meta = dividendNotice("METAUSDT", "META", "12560603902650", "2026-12-14", "2026-12-12T09:00:00+08:00", "0.52", "2026-12-17T00:29:21Z", null);
const ewy = dividendNotice("EWYUSDT", "EWY", "12560603903194", "2026-12-15", "2026-12-15T09:00:00+08:00", "16.08", BITGET_ACTION_LEDGER_CHECKED_AT, true);
const indexedNotices = [ewy, meta, cyph];

export const BITGET_ACTION_LEDGER_CONTRACTS = indexedNotices.map(notice => notice.contract.symbol);

export function getPublishedBitgetActionLedger(requestedContract?: unknown) {
  if (requestedContract !== undefined && (typeof requestedContract !== "string" || !/^[A-Z0-9._-]{1,40}$/i.test(requestedContract))) return { status: "no_notice" } as const;
  const exactSymbol = typeof requestedContract === "string" ? requestedContract.toUpperCase() : null;
  const visible = exactSymbol === null ? indexedNotices : indexedNotices.filter(notice => notice.contract.symbol === exactSymbol);
  return evaluateBitgetStockPerpNotices(visible, BITGET_ACTION_LEDGER_CHECKED_MS);
}
