import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getVerifiedCorporateActionFacts } from "../lib/bitget-verified-corporate-action-facts.ts";

test("only a verified dividend result exposes reported amount, currency and settlement timestamp", () => {
  const notice = { kind: "dividend_funding_settlement",
    settlement: { scheduledAtMs: 1, amount: { value: "0.40", currency: "USD" } },
    reconciliation: { amount: "0.39", currency: "USDT", settlementAtMs: 2 } };
  assert.equal(getVerifiedCorporateActionFacts({ status: "settlement_unobserved", notice }), null);
  assert.equal(getVerifiedCorporateActionFacts({ status: "reconciliation_unverified", notice }), null);
  assert.deepEqual(getVerifiedCorporateActionFacts({ status: "reconciliation_verified", notice }), {
    kind: "dividend", amount: "0.39", currency: "USDT", settlementAtMs: 2,
  });
});

test("verified split uses both recorded times, not the expected reopen time", () => {
  const notice = { kind: "stock_reverse_split", venueSchedule: { expectedResumeAtMs: 1 },
    reconciliation: { adjustedAtMs: 2, tradingResumedAtMs: 3 } };
  assert.equal(getVerifiedCorporateActionFacts({ status: "halt_window_elapsed_unverified", notice }), null);
  assert.deepEqual(getVerifiedCorporateActionFacts({ status: "reconciliation_verified", notice }), {
    kind: "reverse_split", adjustedAtMs: 2, tradingResumedAtMs: 3,
  });
});

test("archive renders separate notice and verified-result facts, without an account claim", () => {
  const page = readFileSync(new URL("../app/markets/corporate-actions/page.tsx", import.meta.url), "utf8");
  assert.match(page, /Amount in the notice/);
  assert.match(page, /Expected reopening in the notice/);
  const outcome = page.slice(page.indexOf("{confirmedFacts &&"));
  for (const label of ["Recorded adjustment", "Recorded settlement time", "Recorded reopening time"]) {
    assert.ok(outcome.includes(label));
  }
  assert.match(outcome, /does not establish an individual account outcome/);
});
