import assert from "node:assert/strict";
import test from "node:test";
import { filingAnswer, isContextualManagementOutlook } from "../lib/research-answer-filing.ts";
import { parseEarningsRelease } from "../lib/research-earnings-release.ts";

const cik = "0001045810";
const official = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/earnings-fixture.htm";
const acceptance = "2026-11-17T21:20:51.000Z";
const at = Date.parse(acceptance);
const question = "What was management’s outlook for next quarter?";
const general = "What changed for NVDA after its latest earnings, and which risks could alter the view?";
const stem = "<h1>Example announces Third Quarter Fiscal 2027 results</h1><p>The company reported revenue for the third quarter ended October 25, 2026, of $115.8 billion.</p>";
const numbers = "<h2>Outlook</h2><p>Our fourth-quarter outlook includes an additional week. Revenue is expected to be $130.0 billion, plus or minus 3%. We are not assuming any Data Center compute revenue from China.</p>";
const sources = [{ title: "SEC earnings release", url: official, publishedAt: acceptance, snippet: "Fixture only." }];
function dossier(outlook = numbers, data = {}) {
  return { release: parseEarningsRelease({ html: stem + outlook, url: official, accepted: acceptance, asOf: at, ...data }), latestNoticeAt: acceptance };
}
const ask = (options = {}) => filingAnswer(options.question ?? question, options.facts ?? [], options.at ?? at, options.sources ?? sources, options.evidence ?? dossier(), { cik: options.cik ?? cik, ticker: "NVDA", companyName: "NVIDIA Corporation" });

test("follow-up gives verified guidance in plain English rather than a generic unavailable or past-revenue answer", () => {
  const answer = ask();
  assert.match(answer.text, /^Management expected Q4 FY2027 revenue of \$130B \(±3%\), including an extra week\./);
  assert.match(answer.text, /assumes no Data Center compute sales from China/);
  assert.match(answer.text, /guidance, not reported revenue/);
  assert.doesNotMatch(answer.text, /115\.8|stock reacted/);
  assert.deepEqual(answer.sourceUrls, [official]);
  assert.equal(answer.status, "answered");
  assert.match(ask({ question: "What revenue guidance did NVDA give after its latest earnings?" }).text, /^Management expected/);
  assert.match(ask({ question: "What is NVIDIA’s outlook for next quarter?" }).text, /^Management expected/);
  assert.match(ask({ question: "What did management expect for next quarter?" }).text, /^Management expected/);
  assert.match(ask({ question: general }).text, /^In the quarter ended/);
});

test("ordinary next-quarter follow-ups need explicit revenue guidance and current issuer evidence", () => {
  for (const question of ["What about next quarter’s revenue guidance?", "What about next quarter's revenue guidance?",
    "What about the next fiscal quarter’s revenue  outlook?", "What about revenue guidance for next quarter?",
    "What about the revenue outlook for the following fiscal quarter?", "What is next quarter’s revenue guidance?",
    "What’s the upcoming quarter’s revenue forecast?"]) {
    assert.equal(isContextualManagementOutlook(question), true, question);
    assert.deepEqual(ask({ question }), ask(), question);
    assert.equal(ask({ question, sources: [] }), null);
    assert.equal(ask({ question, cik: "0000002488" }), null);
    const sandboxUrl = official.replace("www.sec.gov", "sandbox.sec.gov");
    assert.equal(ask({ question, sources: [{ ...sources[0], url: sandboxUrl }],
      evidence: { ...dossier(), release: { ...dossier().release, url: sandboxUrl } } }), null);
    assert.equal(ask({ question, evidence: { ...dossier(), latestNoticeAt: "2026-11-18T21:20:51.000Z" }, at: at + 2 * 86_400_000 }), null);
  }
  for (const question of ["What about next quarter?", "What about next quarter’s EPS guidance?", "What about next quarter’s revenue?",
    "What about last quarter’s revenue guidance?", "What about next quarter’s Data Center revenue guidance?",
    "What about next quarter’s revenue guidance for AMD?", "What about next quarter’s revenue guidance and gross margin?",
    "What about EPS guidance for next quarter?", "What is next quarter’s EPS guidance?",
    "What about revenue guidance?", "What is next quarter’s guidance?", "What is next quarter’s revenue?",
    "What about AMD’s revenue guidance for next quarter?", "What about revenue guidance for Q2 FY2027?",
    "What about revenue guidance for next quarter as of November 10?", "What about revenue guidance in next quarter?",
    "What is next quarter’s revenue guidance if a customer leaves?", "What is next quarter’s revenue guidance for a sandbox portfolio?"]) {
    assert.equal(isContextualManagementOutlook(question), false, question);
    assert.equal(ask({ question }), null, question);
  }
});

test("a cited explicit range preserves both bounds, relative target periods and fiscal year rollover", () => {
  const ranges = "<h2>Business Outlook</h2><p>We expect revenue to be between $17.1 billion and $17.9 billion for the next quarter.</p>";
  assert.match(ask({ evidence: dossier(ranges) }).text, /^Management expected Q4 FY2027 revenue of \$17\.1B to \$17\.9B\./);
  const hyphen = "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $130 billion - $139 billion.</p>";
  assert.match(ask({ evidence: dossier(hyphen) }).text, /\$130B to \$139B/);
  const band = "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $130 billion, up or down 4%.</p>";
  assert.match(ask({ evidence: dossier(band) }).text, /\$130B \(±4%\)/);
  const fourth = stem.replaceAll("Third Quarter", "Fourth Quarter").replaceAll("third quarter", "fourth quarter");
  const evidence = dossier("", { html: fourth + ranges });
  assert.match(ask({ evidence }).text, /^Management expected Q1 FY2028 revenue/);
  const withoutFiscal = stem.replace(" Fiscal 2027", "");
  assert.match(ask({ evidence: dossier("", { html: withoutFiscal + ranges }) }).text, /the following quarter/);
});

test("unverified link, future receipt, different issuer and a newer accepted report or notice cannot substantiate guidance", () => {
  const original = dossier();
  for (const options of [
    { evidence: { ...original, latestNoticeAt: "2026-11-17T21:20:51.000000001Z" } },
    { at: at - 1 }, { at: at + 151 * 86_400_000 }, { cik: "0000002488" }, { sources: [] },
    { sources: [{ ...sources[0], publishedAt: "2026-11-17T21:20:50.000Z" }] },
    { evidence: { ...original, latestNoticeAt: "2026-11-18T21:20:51.000Z" }, at: at + 2 * 86_400_000 },
    { evidence: { ...original, latestPublishedReportEnd: "2027-01-26" }, at: Date.parse("2027-02-03T00:00:00Z") },
    { facts: [{ id: "10-Q:2027-01-26:revenue", label: "Revenue", value: 150e9, unit: "USD", periodEnd: "2027-01-26", filedAt: "2027-02-01", form: "10-Q", sourceUrl: "https://data.sec.gov/api/xbrl/companyfacts/CIK0001045810.json" }], at: Date.parse("2027-02-03T00:00:00Z") },
  ]) assert.equal(ask(options), null);
  assert.match(ask({ evidence: { ...original, latestPublishedReportEnd: "2026-10-25" } }).text, /^Management expected/);
});

test("the engine does not silently apply recent guidance to an ambiguous period or another metric", () => {
  for (const question of [
    "What was management’s outlook last year?",
    "What was management’s outlook as of November 10?",
    "What was management’s outlook for Q2 2027?",
    "What guidance did AMD give after its latest earnings?",
    "What was AMD’s outlook for next quarter?",
    "What did an analyst expect for next quarter?",
    "What was management’s outlook for the quarter ended October 25?",
    "What was management’s August guidance for next quarter?",
    "What was management’s EPS guidance for next quarter?",
    "What was management’s Data Center revenue guidance for next quarter?",
    "What guidance did NVDA give for next quarter compared with past guidance?",
    "What is the analyst consensus forecast?",
    "Did they cut guidance?",
    "Forecast next year’s revenue.",
    "Any EBITDA guidance?",
    "What was their automotive revenue outlook?",
    "What guidance would NVDA give if a customer canceled?",
    "What is management’s outlook for FY28?",
  ]) assert.equal(ask({ question }), null, question);
  for (const outlook of [
    "",
    "<h2>Outlook</h2><p>Our third-quarter outlook was strong. Revenue is expected to be $55 billion.</p>",
    "<h2>Outlook</h2><p>For fiscal 2028, our fourth-quarter outlook is unchanged. Revenue is expected to be $55 billion.</p>",
    "<h2>Outlook</h2><p>We expect an increase next quarter. Full-year revenue is expected to be $55 billion.</p>",
    "<h2>Outlook</h2><p>Our fourth-quarter outlook is as follows. Subscription revenue is expected to be $55 billion.</p>",
    "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $55 billion. For the full year, revenue is expected to be $510 billion.</p>",
    "<h2>Outlook</h2><p>Revenue is expected to be between $99 billion and $91 billion for next quarter.</p>",
    "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $130 billion or more.</p>",
    "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $130 billion for automotive.</p>",
    "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $130 billion, up or down $1 billion.</p>",
    "<h2>Outlook</h2><p>For next quarter of FY28, revenue is expected to be $130 billion.</p>",
    "<h2>Outlook</h2><p>Next quarter is important. Revenue is expected to be $130 billion for the year.</p>",
    "<h2>Outlook</h2><p>Analyst forecast for next quarter. Revenue is expected to be $130 billion.</p>",
    "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $130 billion. That guidance was withdrawn.</p>",
    "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $122 billion and $131 billion.</p>",
    "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $37 billion; revenue is expected to be $40 billion.</p>",
    "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $37 billion;Revenue is expected to be $40 billion.</p>",
  ]) assert.equal(ask({ evidence: dossier(outlook) }), null, outlook);
});
