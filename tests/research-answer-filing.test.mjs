import test from "node:test";
import assert from "node:assert/strict";
import { filingAnswer } from "../lib/research-answer-filing.ts";

const url = "https://data.sec.gov/api/xbrl/companyfacts/CIK0001045810.json";
const now = Date.parse("2026-12-16T11:00:00Z");
const question = "What changed for NVDA after its latest earnings, and which risks could alter the view?";
const fact = (periodEnd, filedAt, value, form = "10-Q", sourceUrl = url) => ({
  id: `${form}:${periodEnd}:revenue`, label: "Revenue", periodEnd, filedAt, value, form, sourceUrl, unit: "USD",
});
const quarter = fact("2026-10-25", "2026-12-09", 115844000000);
const prior = fact("2026-07-26", "2026-09-10", 96221000000);

test("compares filed recent quarter revenue and stays explicitly partial", () => {
  const answer = filingAnswer(question, [prior, quarter], now);
  assert.match(answer.text, /\$115\.84B/);
  assert.match(answer.text, /20\.4% higher than the prior quarter/);
  assert.match(answer.text, /couldn’t verify .* which risks/);
  assert.deepEqual(answer.sourceUrls, [url]);
});

test("does not compare nonadjacent quarters or facts from different SEC issuers", () => {
  assert.doesNotMatch(filingAnswer(question, [quarter, fact("2026-04-26", "2026-06-10", 80000000000)], now).text, /prior quarter/);
  assert.doesNotMatch(filingAnswer(question, [quarter, { ...prior, sourceUrl: url.replace("1045810", "0101010") }], now).text, /prior quarter/);
});

test("does not answer a different period, stock price, or unsupported question", () => {
  for (const scope of ["What changed in Q2 FY 2026 earnings?", "What happened to its share price after the latest earnings?", "Who bought its chips?"]) {
    assert.equal(filingAnswer(scope, [quarter, prior], now), null);
  }
});

test("rejects stale, same-day, mislabeled, future and unofficial inputs and does not mislabel a preceding quarter as latest after an annual filing", () => {
  for (const values of [
    [prior],
    [{ ...quarter, filedAt: "2026-12-16" }],
    [{ ...quarter, filedAt: "2026-12-31" }],
    [{ ...quarter, id: quarter.id.replace("revenue", "netIncome") }],
    [{ ...quarter, sourceUrl: url.replace("data.sec.gov", "data.sec.gov.example.com") }],
    [prior, fact("2026-10-25", "2026-12-09", 123000000000, "10-K")],
  ]) assert.equal(filingAnswer(question, values, now), null);
});
