import assert from "node:assert/strict";
import test from "node:test";
import { parseEarningsRelease, renderEarningsRelease } from "../lib/research-earnings-release.ts";

const accepted = "2026-11-02T21:30:23.000Z";
const url = "https://www.sec.gov/Archives/edgar/data/320193/000032019326000024/quarterly.htm";
const parse = html => parseEarningsRelease({ html, url, accepted, asOf: Date.parse(accepted) });
const head = "<h1>Example Device Company Reports Results</h1>";
const explicitCompanyReport = "<p>The company today announced results for its fiscal 2026 fourth quarter ended September 26, 2026. The company posted quarterly revenue of $114.5 billion, up 12 percent year over year.</p>";
const yoyLead = "<p>Example Software announced the following results for the quarter ended September 30, 2026, as compared to the corresponding period of last fiscal year:</p>";
const yoyRows = "<p>&#x2022; Revenue was $92.3 billion and increased 19% (up 21% in constant currency)</p><p>Operating income was $45.9 billion and increased 21%.</p>";
const companyDate = "<p>Example Search announced financial results for the quarter ended September 30, 2026.</p>";
const twoYearTable = "<p>The following table summarizes our consolidated financial results for the quarters ended September 30, 2025 and 2026 (in millions, except for per share information and percentages).</p><table><tr><td>Quarter Ended September 30,</td></tr><tr><td>2025</td><td>2026</td></tr><tr><td>Revenues</td><td>$ 102,346</td><td>$ 127,577</td></tr><tr><td>Change in revenues year over year</td><td>16 %</td><td>25 %</td></tr><tr><td>Change in constant currency revenues year over year</td><td>15 %</td><td>24 %</td></tr></table>";

test("a dated quarter release recognizes explicit quarterly revenue and percent spelled out", () => {
  const release = parse(head + explicitCompanyReport + "<p>For the full fiscal year we reported revenue of $479 billion.</p>");
  assert.equal(release.periodEnd, "2026-09-26");
  assert.deepEqual(release.fiscal, { quarter: 4, year: 2026 });
  assert.equal(release.revenue.value, 114_500_000_000);
  assert.deepEqual(release.revenue.yoy, { value: 12, direction: "up" });
  assert.equal(release.revenue.qoq, undefined);
  const answer = renderEarningsRelease(release, false, true, new Set([url]));
  assert.match(answer.text, /\$114\.5B.*12%.*year earlier/);
  assert.match(answer.text, /does not establish which risks/);
});

test("an explicitly year-over-year bullet keeps reported company growth apart from constant currency and segment figures", () => {
  const release = parse(yoyLead+yoyRows+"<p>Cloud revenue was $63.9 billion and increased 30%</p>");
  assert.deepEqual(release.revenue, { value: 92_300_000_000, yoy: { value: 19, direction: "up" } });
  assert.equal(parse(yoyLead + "<p>Cloud revenue was $63.9 billion and increased 30%</p>"), null);
  assert.equal(parse(yoyLead.replace("corresponding period of last fiscal year", "immediately preceding fiscal quarter")+yoyRows), null);
  assert.equal(parse(yoyLead+yoyRows.replace("Revenue was", "Constant currency revenue was")), null);
  for (const adjusted of ["19% in constant currency", "19% (in constant currency)"]) {
    const trustedAmount = parse(yoyLead+yoyRows.replace("19% (up 21% in constant currency)", adjusted));
    assert.deepEqual(trustedAmount.revenue, { value: 92_300_000_000 });
  }
});

test("explicit consolidated two-year tables use the current year and reported basis", () => {
  const report = parse(companyDate+twoYearTable);
  assert.equal(report.periodEnd, "2026-09-30");
  assert.deepEqual(report.revenue, { value: 127_577_000_000, yoy: { value: 25, direction: "up" } });
  for (const broken of [
    twoYearTable.replace("Revenues</td>", "Cloud Revenues</td>"),
    twoYearTable.replace("2025 and 2026", "2026 and 2025"),
    twoYearTable.replace("<td>2025</td><td>2026</td>", "<td>2026</td><td>2025</td>"),
    twoYearTable.replace("September 30, 2025 and 2026", "June 30, 2025 and 2026"),
    twoYearTable.replace("<td>25 %</td>", "<td>5 %</td>"),
    twoYearTable.replace("Change in revenues year over year", "Change in constant currency revenues year over year"),
  ]) assert.equal(parse(companyDate+broken), null);
});

test("a generic report must bind the quarterly claim to the dated release; segment and prior-year quotations are not totals", () => {
  assert.equal(parse(head + explicitCompanyReport.replace("posted quarterly", "posted services and hardware quarterly")), null);
  assert.equal(parse(head + explicitCompanyReport.replace("quarterly revenue", "full fiscal year revenue")), null);
  const qualified = parse(head + explicitCompanyReport.replace("year over year.", "year over year on an adjusted basis."));
  assert.equal(qualified.revenue.value, 114_500_000_000);
  assert.equal(qualified.revenue.yoy, undefined);
  assert.equal(parse(head + explicitCompanyReport.replace(" The company posted", " A year ago, the company posted")), null);
  assert.equal(parseEarningsRelease({ html: explicitCompanyReport, url, accepted, asOf: Date.parse(accepted) - 1 }), null);
});

test("reported comparisons are not taken from adjusted parentheticals in either order", () => {
  const report = comparisons => parse(head + explicitCompanyReport.replace(", up 12 percent year over year", comparisons));
  for (const text of [
    " (up 8% year over year in constant currency), up 5% year over year",
    ", up 5% year over year (up 8% year over year in constant currency)",
  ]) assert.deepEqual(report(text).revenue.yoy, { value: 5, direction: "up" });
  assert.equal(report(" (up 8% year over year in constant currency)").revenue.yoy, undefined);
  const legacy = "<p>Example today reported revenue for the fourth quarter ended September 26, 2026, of $95.1 billion on a non-GAAP basis.</p>";
  assert.equal(parse(legacy), null);
});

test("legacy dated-revenue prose must identify company totals, not a product or adjusted metric", () => {
  const ending = " for the fourth quarter ended September 26, 2026, was $95.1 billion, up 12% from a year ago.";
  for (const label of ["Cloud revenue", "Non-GAAP revenue", "Adjusted revenue", "Services revenue"]) {
    assert.equal(parse("<p>" + label + ending + "</p>"), null);
    assert.equal(parse("<p>Example today reported " + label + ending + "</p>"), null);
  }
  for (const label of ["Revenue", "Total revenue", "Total company revenue"])
    assert.equal(parse("<p>" + label + ending + "</p>").revenue.value, 95_100_000_000);
  assert.equal(parse("<h1>Fiscal 2026 highlights</h1><p>Example today reported revenue" + ending + "</p>").revenue.value, 95_100_000_000);
});


test("keeps a separately stated reported comparison when an adjusted one follows inline or in parentheses", () => {
  const revenue = "Example today reported revenue for the fourth quarter ended September 26, 2026, of $95.1 billion";
  for (const compare of [" (up 12% from a year ago)", ", up 12% from a year ago and up 14% in constant currency", " (up 12% from a year ago and up 14% in constant currency)", ", up 12% from a year ago and up 14% on a constant-currency basis"]) {
    const release = parse(revenue + compare + ".");
    assert.equal(release.revenue.value, 95_100_000_000);
    assert.deepEqual(release.revenue.yoy, { value: 12, direction: "up" });
  }
  const report = parse(revenue + ". Data Center segment revenue was $50 billion (up 8% year over year).");
  assert.deepEqual(report.segment.results.yoy, { value: 8, direction: "up" });
  assert.equal(parse(revenue + " (in constant currency), up 12% from a year ago."), null);
});

test("preserves a company-total paragraph boundary without letting a segment label pass", () => {
  const title = "<h1>Example Reports Fourth Quarter Results</h1>";
  const part = " for the fourth quarter ended September 26, 2026, was $95.1 billion, up 12% from a year ago.";
  const total = parse(title + "<p>Revenue" + part + "</p>");
  assert.equal(total.revenue.value, 95_100_000_000);
  assert.deepEqual(total.revenue.yoy, { value: 12, direction: "up" });
  assert.equal(parse(title + "<p>Cloud revenue" + part + "</p>"), null);
  assert.equal(parse(title + "<script><p>Revenue" + part + "</p></script>"), null);
  assert.equal(parse(title + "<ix:hidden><p>Revenue" + part + "</p></ix:hidden>"), null);
});

test("company revenue text cannot borrow growth from a neighboring segment paragraph", () => {
  const first = "<h1>Example Report.</h1><p>Revenue for the fourth quarter ended September 26, 2026 was $95.1 billion</p>";
  const next = "<p>Cloud services were up 12% from a year ago.</p>";
  const report = parse(first + next);
  assert.equal(report.revenue.value, 95_100_000_000);
  assert.equal(report.revenue.yoy, undefined);
});

test("new quarterly-release prose does not borrow growth from the next paragraph", () => {
  const a = "<p>The Company announced results for its fiscal 2026 fourth quarter ended September 26, 2026. The company posted quarterly revenue of $114.5 billion</p>";
  const b = "<p>Services revenue was $30 billion, up 20 percent year over year.</p>";
  const r = parse(a+b);
  assert.equal(r.revenue.value, 114_500_000_000);
  assert.equal(r.revenue.yoy, undefined);
  assert.equal(parse(a.replaceAll("p>", "div>")+b.replaceAll("p>", "div>")).revenue.yoy, undefined);
});

test("an explicitly company-attributed dated revenue sentence does not require the word today", () => {
  const ending = " for the fourth quarter ended September 26, 2026, of $95.1 billion, up 12% from a year ago.";
  const r = parse("<h1>Quarterly results</h1><p>The company reported revenue" + ending + "</p>");
  assert.equal(r.revenue.value, 95_100_000_000);
  assert.equal(r.revenue.yoy.value, 12);
  assert.equal(parse("<p>The company reported cloud revenue" + ending + "</p>"), null);
});

test("an explicit sequential basis takes precedence over the lead's default year-over-year basis", () => {
  const mixed = parse(yoyLead + "<p>Revenue was $92.3 billion and increased 5% sequentially and 19% year over year.</p>");
  assert.deepEqual(mixed.revenue, { value: 92_300_000_000, qoq: { value: 5, direction: "up" }, yoy: { value: 19, direction: "up" } });
  const sequential = parse(yoyLead + "<p>Revenue was $92.3 billion and increased 5% sequentially.</p>");
  assert.deepEqual(sequential.revenue, { value: 92_300_000_000, qoq: { value: 5, direction: "up" } });
  const fallback = parse(yoyLead + "<p>Revenue was $92.3 billion and increased 19%</p><p>Devices declined 6% sequentially.</p>");
  assert.deepEqual(fallback.revenue, { value: 92_300_000_000, yoy: { value: 19, direction: "up" } });
});


test("period headings never coerce a qualified or conflicting comparison into year-over-year growth", () => {
  const revenue = yoyLead + "<p>Revenue was $92.3 billion and increased ";
  for (const phrase of ["over the prior quarter", "versus the preceding quarter", "compared with the previous quarter"]) {
    const r = parse(revenue + "19% " + phrase + ".</p>");
    assert.deepEqual(r.revenue, { value: 92_300_000_000, qoq: { value: 19, direction: "up" } });
  }
  for (const phrase of ["19% against a comparable period", "19% from a year ago and 10% year over year", "19% compared with a year earlier, up 10% year over year", "19% in constant currency and 15%", "19% on a constant-currency basis and increased 15%"]) {
    assert.deepEqual(parse(revenue + phrase + ".</p>").revenue, { value: 92_300_000_000 });
  }
  assert.deepEqual(parse(revenue + "19% (up 21% in constant currency).</p>").revenue,
    { value: 92_300_000_000, yoy: { value: 19, direction: "up" } });
});


test("reported growth survives separate leading adjustment clauses without borrowing an adjusted percentage", () => {
  const cases = [
    [" (in constant currency, up 14% year over year)", undefined],
    [" (in constant currency, up 14% year over year), up 5% year over year", 5],
    [", up 5% year over year (in constant currency, up 14% year over year)", 5],
    [", up 5% year over year, in constant currency, up 14% year over year", 5],
    [", up 5% year over year and on an adjusted basis, up 14% year over year", 5],
    [" (on a non-GAAP basis, up 14% year over year)", undefined],
  ];
  for (const [text, expected] of cases) {
    const report = parse(head + explicitCompanyReport.replace(", up 12 percent year over year", text));
    assert.equal(report.revenue.value, 114_500_000_000, text);
    assert.equal(report.revenue.yoy?.value, expected, text);
    const rendered = renderEarningsRelease(report, false, false, new Set([url]));
    assert.doesNotMatch(rendered.text, /up 14% from a year earlier/);
  }
});


test("one leading adjustment scopes coordinated year and quarter comparisons within a note", () => {
  const cases = [
    [" (on an adjusted basis, up 3% sequentially and up 14% year over year)", undefined],
    [" (in constant currency, up 14% year over year and up 3% sequentially)", undefined],
    [" (in constant currency, up 14% year over year; up 3% sequentially), up 5% year over year", 5],
    [", up 5% year over year (on a non-GAAP basis, up 3% sequentially and up 14% year over year)", 5],
  ];
  for (const [text, yoy] of cases) {
    const report = parse(head + explicitCompanyReport.replace(", up 12 percent year over year", text));
    assert.equal(report.revenue.value, 114_500_000_000, text);
    assert.equal(report.revenue.yoy?.value, yoy, text);
    assert.equal(report.revenue.qoq, undefined, text);
  }
});


test("an annual header supplies the nominal primary comparison beside explicitly sequential growth", () => {
  const revenue = yoyLead + "<p>Revenue was $92.3 billion and increased ";
  for (const text of ["19% (up 5% sequentially)", "19% and up 5% from the previous quarter", "19% (up 5% quarter over quarter, up 21% in constant currency)"]) {
    const report = parse(revenue + text + ".</p>");
    assert.deepEqual(report.revenue, { value: 92_300_000_000, qoq: { value: 5, direction: "up" }, yoy: { value: 19, direction: "up" } }, text);
  }
  for (const text of ["19% (up 5% year over year)", "19% and increased 8% against a comparable period", "19% (down 19% year over year)"]) {
    assert.deepEqual(parse(revenue + text + ".</p>").revenue, { value: 92_300_000_000 }, text);
  }
  assert.deepEqual(parse(revenue + "19% (up 19% year over year).</p>").revenue,
    { value: 92_300_000_000, yoy: { value: 19, direction: "up" } });
});


test("a company revenue sentence does not borrow EPS or segment changes later in the same sentence", () => {
  const examples = [
    " and diluted earnings per share of $2.18, up 12 percent year over year",
    ", while services revenue rose to $30 billion, up 20% year over year",
    " and operating income was $45.9 billion, up 21% year over year",
    ", up 5% year over year, with net income of $20 billion, up 30% year over year",
  ];
  for (const [index, text] of examples.entries()) {
    const report = parse(head + explicitCompanyReport.replace(", up 12 percent year over year", text));
    assert.equal(report.revenue.value, 114_500_000_000, text);
    assert.equal(report.revenue.yoy?.value, index === 3 ? 5 : undefined, text);
  }
  const legacy = parse("<p>Revenue for the fourth quarter ended September 26, 2026 was $95.1 billion and EPS was $2, up 12% year over year.</p>");
  assert.equal(legacy.revenue.yoy, undefined);
});

test("consolidated table units and same-sentence titles cannot launder an adjusted total", () => {
  for (const hint of ["on a non-GAAP basis", "on an adjusted basis", "in constant currency", "pro forma", "excluding the impact of FX"]) {
    assert.equal(parse(companyDate + twoYearTable.replace("except for per share information and percentages", hint)), null, hint);
    assert.equal(parse(companyDate + twoYearTable.replace("The following table", hint + ", the following table")), null, hint);
  }
  assert.deepEqual(parse(companyDate + twoYearTable).revenue, { value: 127_577_000_000, yoy: { value: 25, direction: "up" } });
});


test("a second money amount or another changed metric cannot complete a revenue comparison", () => {
  for (const other of ["and diluted EPS of $3.10", "and basic EPS of $2.10", "and net earnings of $1.8 billion",
    "while the company’s gross profit was $18 billion", "while operating revenue on a separate product was €18 billion", "and diluted EPS rose 17% year over year",
    "and diluted EPS", "with subscription revenue", "and available seats", "while unrelated results"]) {
    const tail = other.includes("year over year") ? " " + other : " " + other + ", up 17% year over year";
    const report = parse(head + explicitCompanyReport.replace(", up 12 percent year over year", tail));
    assert.equal(report.revenue.value, 114_500_000_000, tail);
    assert.equal(report.revenue.yoy, undefined, tail);
  }
  const cited = parse(head + explicitCompanyReport.replace(", up 12 percent year over year", ", up 12 percent year over year and EPS rose to USD 3.10"));
  assert.equal(cited.revenue.yoy.value, 12);
});
