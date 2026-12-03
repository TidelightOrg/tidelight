import assert from "node:assert/strict";
import test from "node:test";
import { EARNINGS_COMPANIES, earningsFilingLink, fetchEarningsFilings, parseEarningsFilings } from "../lib/earnings-filings.ts";

const [company] = EARNINGS_COMPANIES;
const now = new Date("2026-12-03T00:00:00Z");
const base = { accessionNumber: "0001045810-26-000101", form: "8-K", items: "2.02,9.01", filingDate: "2026-11-25", acceptanceDateTime: "2026-11-25T21:05:00.000Z" };
function payload(...changes) {
  return { cik: 1045810, filings: { recent: Object.fromEntries(Object.keys(base).map(key => [key, changes.map(change => ({...base, ...change})[key])])) } };
}
test("uses only confirmed Item 2.02 original 8-Ks, sorted and deduplicated", () => {
  const reports = parseEarningsFilings(payload({}, {form: "8-K/A"}, {items: "12.02"}, {items: "2.02A"}, {accessionNumber:"0001045810-26-000102", acceptanceDateTime:"2026-12-01T21:00:00Z"}, {}), company, now);
  assert.deepEqual(reports.map(report => report.accession), ["0001045810-26-000102", base.accessionNumber]);
  assert.equal(reports[1].ticker, "NVDA");
  assert.equal(earningsFilingLink(company, base.accessionNumber), "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/0001045810-26-000101-index.htm");
  assert.equal(earningsFilingLink(company, "../../x"), null);
});
test("rejects the wrong issuer, malformed feeds and future or invalid rows", () => {
  assert.throws(() => parseEarningsFilings({...payload({}), cik: 320193},company,now), /issuer/);
  assert.throws(() => parseEarningsFilings({cik:1045810, filings:{ recent:{} }},company,now), /filings/);
  assert.deepEqual(parseEarningsFilings(payload({acceptanceDateTime: "2026-12-04T21:00:00Z"}, {filingDate:"2026-02-31"}, {accessionNumber:"invalid"}), company, now), []);
});
test("fetches from official EDGAR only and fails closed on provider errors", async () => {
  await assert.rejects(fetchEarningsFilings(company, now, async (url, init) => {
    assert.equal(url, "https://data.sec.gov/submissions/CIK0001045810.json");
    assert.equal(init.redirect, "error");
    assert.match(init.headers["User-Agent"], /info@tidelight.app/);
    return new Response("unavailable", {status: 503});
  }), /unavailable/);
});
