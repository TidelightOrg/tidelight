import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateBitgetStockPerpNotices,
  isIssuerShareholderDividend,
} from "../lib/bitget-stock-perp-notice-evidence.ts";
import { syntheticCashDividend } from "./fixtures/corporate-actions.mjs";

const dividendSource = () => ({
  organization: "Bitget",
  url: "https://www.bitget.com/centralasia/support/articles/12560603902997",
  recordId: "12560603902997",
  publishedAt: "2026-12-13T04:30:48+08:00",
  retrievedAt: "2026-12-14T13:20:03.000Z",
  contentSha256: null,
  digestRepresentation: "not_captured",
  captureStatus: "article_retrieved",
  canonicalUrl: null,
});

const dividendNotice = () => ({
  kind: "dividend_funding_settlement",
  noticeId: "12560603902997",
  contract: {
    venue: "Bitget",
    category: "USDT-FUTURES",
    productType: "stock_perpetual",
    symbol: "EWYUSDT",
    underlyingTicker: "EWY",
    underlyingAssetId: null,
  },
  settlement: {
    scheduledAtMs: Date.parse("2026-12-15T01:00:00.000Z"),
    scheduleTimeZone: "UTC+8",
    queueTakesPrecedence: true,
    underlyingExDate: { date: "2026-12-15", timeZoneLabel: "ET", precision: "date_only" },
    amount: { status: "not_disclosed", value: null, currency: null },
    estimateMayBeUsedIfFinalIssuerAmountIsUnavailable: true,
    entryType: "funding_fee",
    separateFromPeriodicFunding: true,
  },
  source: dividendSource(),
  reconciliation: null,
});

const marginSource = () => ({
  organization: "Bitget",
  url: "https://www.bitget.com/asia/support/articles/12560603903031",
  canonicalUrl: "https://www.bitget.com/support/articles/12560603903031",
  recordId: "12560603903031",
  publishedAt: null,
  retrievedAt: null,
  contentSha256: null,
  digestRepresentation: "not_captured",
  captureStatus: "indexed_excerpt_only",
});

const marginNotice = () => ({
  kind: "margin_leverage_tier_change",
  noticeId: "12560603903031",
  contract: {
    venue: "Bitget",
    category: null,
    productType: "stock_perpetual",
    symbol: "EWYUSDT",
    underlyingTicker: null,
    underlyingAssetId: null,
  },
  effectiveAtMs: Date.parse("2026-12-14T12:00:00.000Z"),
  effectiveTimeBasis: "source_exact",
  changedParameters: ["leverage", "position_tiers", "maintenance_margin_rate"],
  values: null,
  application: { appliedAtMs: null, source: null },
  source: marginSource(),
});

const syntheticSettlementRecordSource = () => ({
  organization: "Bitget",
  url: "https://www.bitget.com/settlement-record-fixture/ewy-001",
  recordId: "fixture-settlement-ewy-001",
  publishedAt: null,
  retrievedAt: "2026-12-15T01:04:00.000Z",
  contentSha256: "a".repeat(64),
  digestRepresentation: "extracted_markdown_utf8_sha256",
  captureStatus: "settlement_record",
  canonicalUrl: null,
});

function reconciledNotice() {
  const notice = dividendNotice();
  const reconciliation = {
    noticeId: notice.noticeId,
    contractSymbol: notice.contract.symbol,
    settlementAtMs: Date.parse("2026-12-15T01:03:00.000Z"),
    amount: "1.25",
    currency: "USDT",
    evidenceClaims: {
      status: "settled",
      noticeId: notice.noticeId,
      contractSymbol: notice.contract.symbol,
      settlementAtMs: Date.parse("2026-12-15T01:03:00.000Z"),
      amount: "1.25",
      currency: "USDT",
    },
    source: syntheticSettlementRecordSource(),
  };
  notice.reconciliation = reconciliation;
  return notice;
}

test("Bitget dividend notice preserves published/retrieved times, venue time, unknown amount, and conditional estimate wording", () => {
  const notice = dividendNotice();
  assert.equal(notice.source.url, "https://www.bitget.com/centralasia/support/articles/12560603902997");
  assert.equal(notice.source.recordId, "12560603902997");
  assert.equal(notice.source.publishedAt, "2026-12-13T04:30:48+08:00");
  assert.equal(Date.parse(notice.source.publishedAt), Date.parse("2026-12-12T20:30:48.000Z"));
  assert.equal(notice.source.retrievedAt, "2026-12-14T13:20:03.000Z");
  assert.equal(notice.source.contentSha256, null);
  assert.equal(notice.contract.symbol, "EWYUSDT");
  assert.equal(notice.contract.underlyingTicker, "EWY");
  assert.equal(notice.contract.underlyingAssetId, null);
  assert.equal(notice.settlement.scheduledAtMs, Date.parse("2026-12-15T01:00:00.000Z"));
  assert.equal(new Date(notice.settlement.scheduledAtMs).toISOString(), "2026-12-15T01:00:00.000Z");
  assert.deepEqual(notice.settlement.underlyingExDate, { date: "2026-12-15", timeZoneLabel: "ET", precision: "date_only" });
  assert.equal(notice.settlement.queueTakesPrecedence, true);
  assert.equal(notice.settlement.estimateMayBeUsedIfFinalIssuerAmountIsUnavailable, true);
  assert.deepEqual(notice.settlement.amount, { status: "not_disclosed", value: null, currency: null });
  assert.equal(notice.settlement.entryType, "funding_fee");
  assert.equal(notice.settlement.separateFromPeriodicFunding, true);
  assert.equal(notice.reconciliation, null);
});

test("margin-tier notice stays distinct from a dividend and records indexed-only evidence with unknown values and application", () => {
  const notice = marginNotice();
  assert.equal(notice.source.url, "https://www.bitget.com/asia/support/articles/12560603903031");
  assert.equal(notice.source.canonicalUrl, "https://www.bitget.com/support/articles/12560603903031");
  assert.equal(notice.source.captureStatus, "indexed_excerpt_only");
  assert.equal(notice.source.publishedAt, null);
  assert.equal(notice.source.retrievedAt, null);
  assert.equal(notice.effectiveAtMs, Date.parse("2026-12-14T12:00:00.000Z"));
  assert.deepEqual(notice.changedParameters, ["leverage", "position_tiers", "maintenance_margin_rate"]);
  assert.equal(notice.values, null);
  assert.deepEqual(notice.application, { appliedAtMs: null, source: null });

  const before = evaluateBitgetStockPerpNotices([notice], Date.parse("2026-12-14T11:59:00.000Z"));
  assert.equal(before.status, "available");
  assert.equal(before.notices[0].kind, "margin_leverage_tier_change");
  assert.equal(before.notices[0].status, "announced");

  const after = evaluateBitgetStockPerpNotices([notice], Date.parse("2026-12-14T13:20:08.000Z"));
  assert.equal(after.status, "available");
  assert.equal(after.notices[0].status, "effective_time_elapsed_unverified");
});

test("the two EWYUSDT notices remain separate and an elapsed funding schedule is not a reconciliation", () => {
  const now = Date.parse("2026-12-15T01:05:00.000Z");
  const evaluated = evaluateBitgetStockPerpNotices([dividendNotice(), marginNotice()], now);
  assert.equal(evaluated.status, "available");
  assert.deepEqual(evaluated.notices.map(({ kind, status }) => [kind, status]), [
    ["dividend_funding_settlement", "settlement_unobserved"],
    ["margin_leverage_tier_change", "effective_time_elapsed_unverified"],
  ]);
  assert.equal(evaluated.notices[0].notice.reconciliation, null);
});

test("synthetic announced estimate is distinct from a final settlement observation", () => {
  const estimated = dividendNotice();
  estimated.settlement.amount = { status: "estimated", value: "0.42", currency: "USDT" };
  const before = evaluateBitgetStockPerpNotices([estimated], Date.parse("2026-12-15T00:59:00.000Z"));
  assert.equal(before.status, "available");
  assert.equal(before.notices[0].status, "estimated_amount_announced");
  const after = evaluateBitgetStockPerpNotices([estimated], Date.parse("2026-12-15T01:05:00.000Z"));
  assert.equal(after.status, "available");
  assert.equal(after.notices[0].status, "settlement_unobserved");

  const malformedFinal = dividendNotice();
  malformedFinal.settlement.amount = { status: "final_issuer_amount", value: { bad: true }, currency: 42 };
  assert.equal(evaluateBitgetStockPerpNotices([malformedFinal], Date.parse("2026-12-14T14:00:00.000Z")).status, "invalid_notice");
});

test("settlement is verified only with distinct, matching settlement-record evidence", () => {
  const notice = reconciledNotice();
  const valid = evaluateBitgetStockPerpNotices([notice], Date.parse("2026-12-15T01:05:00.000Z"));
  assert.equal(valid.status, "available");
  assert.equal(valid.notices[0].status, "reconciliation_verified");

  const futureEvidence = reconciledNotice();
  const historical = evaluateBitgetStockPerpNotices([futureEvidence], Date.parse("2026-12-15T01:02:00.000Z"));
  assert.equal(historical.status, "available");
  assert.equal(historical.notices[0].status, "reconciliation_unverified");

  const wrongContract = reconciledNotice();
  wrongContract.reconciliation.contractSymbol = "NVDUSDT";
  wrongContract.reconciliation.evidenceClaims.contractSymbol = "NVDUSDT";
  const mismatch = evaluateBitgetStockPerpNotices([wrongContract], Date.parse("2026-12-15T01:05:00.000Z"));
  assert.equal(mismatch.status, "available");
  assert.equal(mismatch.notices[0].status, "reconciliation_unverified");

  const reusedAnnouncement = reconciledNotice();
  reusedAnnouncement.reconciliation.source = { ...reusedAnnouncement.source };
  const sameSource = evaluateBitgetStockPerpNotices([reusedAnnouncement], Date.parse("2026-12-15T01:05:00.000Z"));
  assert.equal(sameSource.status, "available");
  assert.equal(sameSource.notices[0].status, "reconciliation_unverified");
});

test("duplicates collapse but contradictory or mismatched notices fail closed", () => {
  const notice = dividendNotice();
  const duplicate = evaluateBitgetStockPerpNotices([notice, structuredClone(notice)], Date.parse("2026-12-14T14:00:00.000Z"));
  assert.equal(duplicate.status, "available");
  assert.equal(duplicate.duplicateCount, 1);
  assert.equal(duplicate.notices.length, 1);

  const contradictory = structuredClone(notice);
  contradictory.settlement.amount = { status: "estimated", value: "0.42", currency: "USDT" };
  assert.deepEqual(evaluateBitgetStockPerpNotices([notice, contradictory], Date.parse("2026-12-14T14:00:00.000Z")), { status: "conflicting_notices" });

  const identityMismatch = dividendNotice();
  identityMismatch.noticeId = "different-source-record";
  assert.deepEqual(evaluateBitgetStockPerpNotices([identityMismatch], Date.parse("2026-12-14T14:00:00.000Z")), {
    status: "invalid_notice",
    reason: "notice_or_source_provenance_invalid",
  });
});

test("stale and missing notices stay unavailable, and issuer cash dividends remain a separate event type", () => {
  assert.deepEqual(evaluateBitgetStockPerpNotices([], Date.parse("2026-12-14T14:00:00.000Z")), { status: "no_notice" });
  const stale = dividendNotice();
  stale.source.retrievedAt = "2026-12-13T13:00:00.000Z";
  const staleResult = evaluateBitgetStockPerpNotices([stale], Date.parse("2026-12-14T14:00:00.000Z"));
  assert.equal(staleResult.status, "available");
  assert.equal(staleResult.notices[0].status, "stale_notice");
  assert.equal(isIssuerShareholderDividend(syntheticCashDividend), true);
  assert.equal(isIssuerShareholderDividend(dividendNotice()), false);
  assert.equal(isIssuerShareholderDividend(marginNotice()), false);
});

test("a dividend result needs past publication and observed contract category", () => {
  const at = Date.parse("2026-12-15T01:05:00Z");
  const premature = reconciledNotice();
  premature.reconciliation.source.publishedAt = "2026-12-15T01:02:00Z";
  assert.equal(evaluateBitgetStockPerpNotices([premature], at).notices[0].status, "reconciliation_unverified");
  const unknownCategory = reconciledNotice();
  unknownCategory.contract.category = null;
  assert.equal(evaluateBitgetStockPerpNotices([unknownCategory], at).notices[0].status, "reconciliation_unverified");
});

test("a dividend announcement cannot use result provenance or a conflicting canonical article", () => {
  const at = Date.parse("2026-12-15T01:05:00Z");
  const resultAsAnnouncement = reconciledNotice();
  resultAsAnnouncement.source.captureStatus = "split_result_record";
  resultAsAnnouncement.source.contentSha256 = "b".repeat(64);
  resultAsAnnouncement.source.digestRepresentation = "raw_http_body_sha256";
  assert.equal(evaluateBitgetStockPerpNotices([resultAsAnnouncement], at).status, "invalid_notice");
  const mismatchedCanonical = reconciledNotice();
  mismatchedCanonical.source.canonicalUrl = "https://www.bitget.com/support/articles/12560603902790";
  assert.equal(evaluateBitgetStockPerpNotices([mismatchedCanonical], at).status, "invalid_notice");
  const ambiguousTime = reconciledNotice();
  ambiguousTime.reconciliation.source.retrievedAt = "2026-12-15T01:04:00";
  assert.equal(evaluateBitgetStockPerpNotices([ambiguousTime], at).notices[0].status, "reconciliation_unverified");
  const impossibleDay = reconciledNotice();
  impossibleDay.source.publishedAt = "2026-11-31T23:00:00Z";
  assert.equal(evaluateBitgetStockPerpNotices([impossibleDay], at).status, "invalid_notice");
});
