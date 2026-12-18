import { createHash, timingSafeEqual } from "node:crypto";
import { getPublishedBitgetActionLedger } from "./bitget-corporate-action-ledger.ts";
import type { BitgetStockPerpNoticeState } from "./bitget-stock-perp-notice-evidence.ts";

export const BITGET_DISTRIBUTED_DIVIDEND_SOURCE = "https://www.bitget.com/trade-info/corporate-action";
export const BITGET_DISTRIBUTED_DIVIDEND_CAPTURE_SCHEMA = "tidelight.bitget-distributed-dividend-transcript/v1";
export const MAX_DISTRIBUTED_DIVIDEND_CAPTURE_BYTES = 64 * 1024;

const maxRows = 100;
const decimal = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,12})?$/;
const symbolPattern = /^[A-Z0-9._-]{1,40}$/;
const currencies = ["USD", "USDT"] as const;
const transcriptFields = ["schema", "sourceUrl", "view", "capturedAt", "reviewedAt", "rows"];
const rowFields = ["venue", "category", "productType", "contractSymbol", "underlyingExDateET", "status",
  "settlementAt", "amountPerShare", "currency"];

type PaidRow = {
  venue: "Bitget";
  category: "USDT-FUTURES";
  productType: "stock_perpetual";
  contractSymbol: string;
  underlyingExDateET: string;
  status: "distributed";
  settlementAt: string;
  amountPerShare: string;
  currency: (typeof currencies)[number];
};

type AuditBlock = {
  status: "not_matched";
  reason: "invalid_request" | "invalid_transcript" | "digest_mismatch" | "capture_not_yet_reviewed"
    | "notice_not_available" | "no_exact_event" | "ambiguous_event" | "settlement_before_notice_schedule";
};

export type BitgetDistributedDividendAudit = AuditBlock | {
  status: "matched_reviewed_transcript";
  noticeId: string;
  contractSymbol: string;
  underlyingExDateET: string;
  announcement: { sourceUrl: string; scheduledAt: string; statedAmount: string | null; statedCurrency: string | null };
  transcriptResult: { settlementAt: string; reportedAmountPerShare: string; reportedCurrency: PaidRow["currency"] };
  amountComparison: "equal_stated_amount" | "different_stated_amount" | "different_units" | "not_stated";
  evidence: { basis: "operator_transcribed_bitget_distributed_view"; sourceUrl: string; captureSha256: string; capturedAt: string; reviewedAt: string };
};

const blocked = (reason: AuditBlock["reason"]): AuditBlock => ({ status: "not_matched", reason });
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const hasExactFields = (row: Record<string, unknown>, fields: string[]) =>
  Object.keys(row).length === fields.length && fields.every(field => Object.hasOwn(row, field));

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(at) && at > 0 && new Date(at).toISOString().slice(0, 10) === value;
}

function asTime(value: unknown, allowVenueOffset = false): number | null {
  if (typeof value !== "string" || !isIsoDate(value.slice(0, 10))
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|\+08:00)$/.test(value)
    || (!allowVenueOffset && !value.endsWith("Z"))) return null;
  const at = Date.parse(value);
  return Number.isSafeInteger(at) && at > 0 ? at : null;
}

function isPaidRow(value: unknown, contract: string, capturedAtMs: number): value is PaidRow {
  if (!isRecord(value) || !hasExactFields(value, rowFields)
    || value.status !== "distributed" || value.venue !== "Bitget" || value.category !== "USDT-FUTURES"
    || value.productType !== "stock_perpetual" || value.contractSymbol !== contract
    || !isIsoDate(value.underlyingExDateET) || !currencies.some(currency => currency === value.currency)
    || typeof value.amountPerShare !== "string" || !decimal.test(value.amountPerShare) || !/[1-9]/.test(value.amountPerShare)) return false;
  const settled = asTime(value.settlementAt, true);
  return settled !== null && settled <= capturedAtMs;
}

function amountKey(value: string) {
  const [integer, fractional = ""] = value.split(".");
  const suffix = fractional.replace(/0+$/, "");
  return suffix ? `${integer}.${suffix}` : integer;
}

export function auditBitgetDistributedDividendTranscript({
  transcript, expectedSha256, contract, asOfMs,
}: { transcript: Uint8Array; expectedSha256: string; contract: string; asOfMs: number }): BitgetDistributedDividendAudit {
  if (typeof contract !== "string" || !symbolPattern.test(contract)
    || typeof expectedSha256 !== "string" || !/^[a-f\d]{64}$/.test(expectedSha256)
    || !Number.isSafeInteger(asOfMs) || asOfMs <= 0 || asOfMs > 8.64e15) return blocked("invalid_request");
  if (!(transcript instanceof Uint8Array) || transcript.length < 1 || transcript.length > MAX_DISTRIBUTED_DIVIDEND_CAPTURE_BYTES) return blocked("invalid_transcript");
  const digest = createHash("sha256").update(transcript).digest();
  if (!timingSafeEqual(digest, Buffer.from(expectedSha256, "hex"))) return blocked("digest_mismatch");

  let data: unknown, json: string;
  try {
    json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(transcript);
    data = JSON.parse(json);
  } catch {
    return blocked("invalid_transcript");
  }
  if (!isRecord(data) || !hasExactFields(data, transcriptFields)
    || data.schema !== BITGET_DISTRIBUTED_DIVIDEND_CAPTURE_SCHEMA
    || data.sourceUrl !== BITGET_DISTRIBUTED_DIVIDEND_SOURCE || data.view !== "distributed"
    || !Array.isArray(data.rows) || data.rows.length > maxRows) return blocked("invalid_transcript");
  const capturedAtMs = asTime(data.capturedAt), reviewedAtMs = asTime(data.reviewedAt);
  if (capturedAtMs === null || reviewedAtMs === null || capturedAtMs > reviewedAtMs) return blocked("invalid_transcript");
  if (reviewedAtMs > asOfMs) return blocked("capture_not_yet_reviewed");
  if (!data.rows.every((row: unknown) => isPaidRow(row, contract, capturedAtMs))) return blocked("invalid_transcript");
  const rows = data.rows as PaidRow[];
  const compactJson = json.match(/"(?:[^"\\]|\\.)*"|[^\t\n\r ]/g)?.join("");
  if (compactJson !== JSON.stringify(data)) return blocked("invalid_transcript");

  const archive = getPublishedBitgetActionLedger(contract);
  if (archive.status !== "available") return blocked("notice_not_available");
  const notices = archive.notices.filter((state): state is Extract<BitgetStockPerpNoticeState, { kind: "dividend_funding_settlement" }> =>
    state.kind === "dividend_funding_settlement"
    && state.notice.contract.venue === "Bitget" && state.notice.contract.category === "USDT-FUTURES"
    && state.notice.contract.productType === "stock_perpetual" && state.notice.contract.symbol === contract
    && state.notice.source.retrievedAt !== null && Date.parse(state.notice.source.retrievedAt) <= asOfMs);
  if (!notices.length) return blocked("notice_not_available");

  const pairs = notices.flatMap(state => rows.filter(row => row.underlyingExDateET === state.notice.settlement.underlyingExDate.date)
    .map(row => ({ notice: state.notice, row })));
  if (!pairs.length) return blocked("no_exact_event");
  if (pairs.length !== 1) return blocked("ambiguous_event");

  const { notice, row } = pairs[0];
  const settlementAtMs = Date.parse(row.settlementAt);
  if (settlementAtMs < notice.settlement.scheduledAtMs) return blocked("settlement_before_notice_schedule");
  const { value, currency } = notice.settlement.amount;
  const amountComparison = value === null || currency === null ? "not_stated"
    : currency !== row.currency ? "different_units"
      : amountKey(value) === amountKey(row.amountPerShare) ? "equal_stated_amount" : "different_stated_amount";
  return {
    status: "matched_reviewed_transcript",
    noticeId: notice.noticeId,
    contractSymbol: row.contractSymbol,
    underlyingExDateET: row.underlyingExDateET,
    announcement: { sourceUrl: notice.source.url, scheduledAt: new Date(notice.settlement.scheduledAtMs).toISOString(), statedAmount: value, statedCurrency: currency },
    transcriptResult: { settlementAt: new Date(settlementAtMs).toISOString(), reportedAmountPerShare: row.amountPerShare, reportedCurrency: row.currency },
    amountComparison,
    evidence: {
      basis: "operator_transcribed_bitget_distributed_view",
      sourceUrl: BITGET_DISTRIBUTED_DIVIDEND_SOURCE,
      captureSha256: digest.toString("hex"),
      capturedAt: new Date(capturedAtMs).toISOString(),
      reviewedAt: new Date(reviewedAtMs).toISOString(),
    },
  };
}
