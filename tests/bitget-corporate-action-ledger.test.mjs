import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBitgetStockPerpNotices } from "../lib/bitget-stock-perp-notice-evidence.ts";

const ms = Date.parse;
const haltAtMs = ms("2026-12-11T01:00:00Z");
const expectedResumeAtMs = ms("2026-12-11T01:30:00Z");
const possibleDelayUntilMs = ms("2026-12-11T14:40:00Z");
const noticeAt = "2026-12-10T10:00:00Z";
const now = ms("2026-12-11T15:03:00Z");

function action() {
  return {
    kind: "stock_reverse_split", noticeId: "12560603902790",
    contract: { venue: "Bitget", category: "USDT-FUTURES", productType: "stock_perpetual", symbol: "CYPHUSDT", underlyingTicker: "CYPH", underlyingAssetId: null },
    underlyingEffectiveDate: { date: "2026-12-11", timeZoneLabel: "ET", precision: "date_only" },
    ratio: { newUnits: 1, oldUnits: 10 },
    venueSchedule: { haltStartsAtMs: haltAtMs, expectedResumeAtMs, possibleDelayUntilMs, timeZoneLabel: "UTC+8" },
    noticeEffects: { outstandingOrdersCanceled: true, protectiveOrdersCanceled: true, protectiveOrdersAutoRestored: false },
    source: {
      organization: "Bitget", url: "https://www.bitget.com/asia/support/articles/12560603902790",
      canonicalUrl: "https://www.bitget.com/support/articles/12560603902790", recordId: "12560603902790",
      publishedAt: null, retrievedAt: noticeAt, contentSha256: "a".repeat(64),
      digestRepresentation: "raw_http_body_sha256", captureStatus: "article_retrieved",
    },
    reconciliation: null,
  };
}

function observedAction() {
  const notice = action();
  const adjustedAtMs = ms("2026-12-11T02:03:00Z");
  const tradingResumedAtMs = ms("2026-12-11T02:05:00Z");
  notice.reconciliation = {
    noticeId: notice.noticeId, contractSymbol: "CYPHUSDT", adjustedAtMs, tradingResumedAtMs,
    evidenceClaims: { status: "adjusted_and_resumed", noticeId: notice.noticeId, contractSymbol: "CYPHUSDT", adjustedAtMs, tradingResumedAtMs, newUnits: 1, oldUnits: 10 },
    source: {
      ...notice.source,
      url: "https://www.bitget.com/support/articles/12560603909998", canonicalUrl: null, recordId: "12560603909998",
      publishedAt: "2026-12-11T02:10:00Z", retrievedAt: "2026-12-11T02:11:00Z",
      contentSha256: "b".repeat(64), captureStatus: "split_result_record",
    },
  };
  return notice;
}

function evaluate(notice, clock = now) {
  const value = evaluateBitgetStockPerpNotices([notice], clock, 4 * 86_400_000);
  return value.status === "available" ? value.notices[0].status : value.status;
}

test("an announced split window never becomes evidence of a halt, adjustment, or resumption", () => {
  assert.equal(evaluate(action(), haltAtMs - 1), "announced");
  assert.equal(evaluate(action(), haltAtMs), "scheduled_halt_window");
  assert.equal(evaluate(action(), expectedResumeAtMs), "scheduled_halt_window");
  assert.equal(evaluate(action(), possibleDelayUntilMs - 1), "scheduled_halt_window");
  assert.equal(evaluate(action(), possibleDelayUntilMs), "halt_window_elapsed_unverified");
});

test("reverse split rejects unknown product identity, impossible schedule and a forward split ratio", () => {
  const wrongProduct = action();
  wrongProduct.contract.category = null;
  assert.equal(evaluate(wrongProduct), "invalid_notice");
  const backwards = action();
  backwards.venueSchedule.expectedResumeAtMs = haltAtMs;
  assert.equal(evaluate(backwards), "invalid_notice");
  const forward = action();
  forward.ratio.newUnits = 11;
  assert.equal(evaluate(forward), "invalid_notice");
});

test("synthetic split evidence only verifies exact contract, ratio and separate timely result", () => {
  assert.equal(evaluate(observedAction()), "reconciliation_verified");
  assert.equal(evaluate(observedAction(), ms("2026-12-11T02:10:59.999Z")), "reconciliation_unverified");
  const wrongContract = observedAction();
  wrongContract.reconciliation.contractSymbol = "METAUSDT";
  wrongContract.reconciliation.evidenceClaims.contractSymbol = "METAUSDT";
  assert.equal(evaluate(wrongContract), "reconciliation_unverified");
  const wrongRatio = observedAction();
  wrongRatio.reconciliation.evidenceClaims.oldUnits = 11;
  assert.equal(evaluate(wrongRatio), "reconciliation_unverified");
  const onlyReopened = observedAction();
  onlyReopened.reconciliation.evidenceClaims.status = "resumed";
  assert.equal(evaluate(onlyReopened), "reconciliation_unverified");
  const reordered = observedAction();
  reordered.reconciliation.adjustedAtMs = reordered.reconciliation.tradingResumedAtMs + 1;
  reordered.reconciliation.evidenceClaims.adjustedAtMs = reordered.reconciliation.adjustedAtMs;
  assert.equal(evaluate(reordered), "reconciliation_unverified");
});

test("localized, retagged or rehashed copies of an announcement cannot verify a split result", () => {
  const sameArticle = observedAction();
  sameArticle.reconciliation.source.url = "https://www.bitget.com/support/articles/12560603902790?locale=en";
  assert.equal(evaluate(sameArticle), "reconciliation_unverified");
  const sameDigest = observedAction();
  sameDigest.reconciliation.source.contentSha256 = sameDigest.source.contentSha256.toUpperCase();
  assert.equal(evaluate(sameDigest), "reconciliation_unverified");
  const unsupported = observedAction();
  unsupported.reconciliation.source.url = "https://www.bitget.com/support/articles/12560603909998";
  unsupported.reconciliation.source.canonicalUrl = "https://unrelated.example.com/result";
  assert.equal(evaluate(unsupported), "reconciliation_unverified");
});

test("published action archive keeps exact Bitget contracts and does not publish a paid or executed claim", async () => {
  const { getPublishedBitgetActionLedger, BITGET_ACTION_LEDGER_CHECKED_AT } = await import("../lib/bitget-corporate-action-ledger.ts");
  const archive = getPublishedBitgetActionLedger();
  assert.equal(archive.status, "available");
  assert.deepEqual(archive.notices.map(row => [row.notice.contract.symbol, row.status]), [
    ["EWYUSDT", "settlement_unobserved"], ["METAUSDT", "settlement_unobserved"], ["CYPHUSDT", "halt_window_elapsed_unverified"],
  ]);
  assert(archive.notices.every(row => Date.parse(row.notice.source.retrievedAt) <= Date.parse(BITGET_ACTION_LEDGER_CHECKED_AT)));
  const ewy = getPublishedBitgetActionLedger("ewyusdt");
  assert.equal(ewy.status, "available");
  assert.equal(ewy.notices.length, 1);
  assert.equal(ewy.notices[0].notice.settlement.amount.value, "16.08");
  assert.equal(ewy.notices[0].notice.settlement.amount.status, "provisional");
  assert.equal(ewy.notices[0].notice.source.recordId, "12560603903194");
  assert.equal(ewy.notices[0].notice.settlement.queueTakesPrecedence, true);
  assert.equal(archive.notices[1].notice.settlement.queueTakesPrecedence, null);
  assert.equal(archive.notices[1].notice.settlement.amount.value, "0.52");
  assert.equal(archive.notices[2].notice.ratio.oldUnits, 10);
  assert(archive.notices.every(row => row.notice.reconciliation === null));
  for (const input of ["EY", "EWY", "ABCUSDT", ["EWYUSDT", "CYPHUSDT"], "", null]) {
    assert.deepEqual(getPublishedBitgetActionLedger(input), { status: "no_notice" });
  }
});

test("source publication may not occur after its recorded retrieval", () => {
  const broken = action();
  broken.source.publishedAt = "2026-12-11T02:00:00Z";
  assert.equal(evaluate(broken), "invalid_notice");
});
