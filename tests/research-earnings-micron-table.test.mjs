import {parseEarningsRelease,renderEarningsRelease,renderForwardRevenueOutlook} from "../lib/research-earnings-release.ts";
import assert from "node:assert/strict";
import test from "node:test";
const accepted="2026-12-17T21:02:00Z", at=Date.parse(accepted);
const url="https://www.sec.gov/Archives/edgar/data/723125/000072312526000042/a2027q1ex991-pressrelease.htm";
const headline="<h1>Micron Reports First Quarter of Fiscal 2027</h1><p>Micron today reported revenue for the first quarter ended November 26, 2026, of $63.613 billion, up 17.3% from the previous quarter.</p>";
const guidance="<h2>Business Outlook</h2><p>The following table presents Micron’s guidance for the second quarter of 2027:</p><table><tr><td>FQ2-27</td><td>GAAP<sup>(1)</sup> Outlook</td><td>Non-GAAP<sup>(2)</sup> Outlook</td></tr><tr><td>Revenue</td><td>$68.0 billion ± $1.5 billion</td><td>$68.0 billion &plusmn; $1.5 billion</td></tr></table>";
const segment="<table><tr><td>Other business unit</td><td>Revenue</td><td>$9 billion</td></tr></table>";
const read=(html,asOf=at)=>parseEarningsRelease({html,url,accepted,asOf});
const found=read(headline+segment+guidance);
assert.equal(found.revenue.value,63_613_000_000);
assert.equal(found.outlook.estimate,68_000_000_000);
assert.equal(found.outlook.amountBand,1_500_000_000);
assert.match(renderEarningsRelease(found,false,true,new Set([url])).text,/\$68B.*±\$1\.5B/);
assert.equal(read(headline+guidance,at-1),null);
for (const bad of [
 guidance.replace("FQ2-27","FQ2-28"),guidance.replace("second quarter of 2027","third quarter of 2027"),
 guidance.replace("Revenue</td>","Cloud Revenue</td>"),guidance.replace("&plusmn; $1.5 billion","&plusmn; $1.5 million"),
 guidance.replace("$68.0 billion &plusmn;","$69.0 billion &plusmn;"),guidance.replace("± $1.5 billion","± 1.5%"),
 guidance.replace("Business Outlook","Business unit"),guidance+guidance,
 guidance.replace("</table>","<tr><td>Revenue</td><td>$68 billion ± $1.5 billion</td><td>$68 billion ± $1.5 billion</td></tr></table>"),
 "<!--"+guidance+"-->",
]) assert.equal(read(headline+segment+bad).outlook,undefined, bad);
console.log("17 focused checks passed");
const actualHead="<h1>Micron Reports First Quarter of Fiscal 2027</h1><p>Micron announced results for its first quarter of fiscal 2027, which ended December 3, 2026.</p>";
const columns = ["FQ1-27","FQ4-26","FQ1-26","FQ1-27","FQ4-26","FQ1-26"];
const row=(cells)=>"<tr>"+cells.map(x=>"<td>"+x+"</td>").join("")+"</tr>";
const results="<table>"+row([])+row(["Quarterly Financial Results"])+row(["(in millions, except per share amounts)","GAAP (1)","Non-GAAP (2)"])+row(columns)+row(["Revenue",...["63,613","54,229","13,643","63,613","54,229","13,643"].flatMap(x=>["$",x])])+"</table>";
const rawGuidance=guidance.replace("2027:</p>","2027&#58;</p>").replace("<table>","<table><tr><td></td></tr>");
const fully=read(actualHead+segment+results+rawGuidance);
assert.equal(fully.periodEnd,"2026-12-03");
assert.equal(fully.revenue.value,63_613_000_000);
assert.equal(fully.revenue.yoy.value,366.3);
assert.equal(fully.revenue.qoq.value,17.3);
assert.equal(fully.outlook.amountBand,1_500_000_000);
assert.equal(read(actualHead+segment+results+rawGuidance,at-1),null);
for(const invalid of [
 results.replaceAll("<td>$</td>","<td>€</td>"),
 results.replace("63,613","0"),
 results.replace("FQ4-26","FQ3-26"),
 results.replace("in millions","in thousands"),
 results.replace("Quarterly Financial Results","Quarterly Business Unit Financial Results"),
 results.replace("63,613","63,614"),
 "<ix:hidden>"+results+"</ix:hidden>",results+results
]) assert.equal(read(actualHead+segment+invalid+rawGuidance),null);
console.log("15 focused reported-revenue assertions passed");

assert.equal(read(headline+results.replace("63,613","63,614")+guidance),null);
assert.equal(read(headline.replace("$63.613 billion","$65.613 billion")+results+guidance),null);
assert.equal(read(actualHead+results+guidance,NaN),null);
assert.equal(read(actualHead+results+guidance,Infinity),null);
assert.equal(read(actualHead+results+guidance,-Infinity),null);
const plausible="<h2>Outlook</h2><p>For the second quarter of fiscal 2027: Revenue is expected to be $72 billion.</p>";
assert.equal(read(headline+plausible).outlook.estimate,72_000_000_000);
assert.equal(read(headline+plausible+guidance).outlook,undefined);
assert.equal(read(headline+plausible+guidance.replace("FQ2-27","FQ2-29")).outlook,undefined);
console.log("8 conflict/cutoff checks passed");
test("consistent midpoint-only prose preserves the independently verified table tolerance", () => {
  const prose = plausible.replace("$72 billion", "$68 billion");
  for (const html of [prose + guidance, guidance + prose]) {
    const answer = read(headline + html).outlook;
    assert.equal(answer?.estimate, 68_000_000_000);
    assert.equal(answer?.amountBand, 1_500_000_000);
  }
  const equivalentTable = guidance.replaceAll("$68.0 billion", "$80.0 billion").replaceAll("$1.5 billion", "$4 billion");
  const percentageProse = plausible.replace("$72 billion", "$80 billion, plus or minus 5%");
  assert.equal(read(headline + percentageProse + equivalentTable).outlook?.amountBand, 4_000_000_000);
  assert.equal(read(headline + percentageProse.replace("5%", "6%") + equivalentTable).outlook, undefined);
  assert.equal(read(headline + prose.replace("$68 billion", "between $66 billion and $70 billion") + guidance).outlook, undefined);
});

test("a retraction in the same outlook section withholds table guidance without erasing reported revenue", () => {
  for (const [html, notice] of [
    [guidance, "<p>That guidance was withdrawn.</p>"],
    [guidance, "<p>The company has rescinded its outlook.</p>"],
    [guidance.replace("</table>", "<tr><td colspan='3'>Guidance has been suspended.</td></tr></table>"), ""],
  ]) {
    const answer = read(headline + html + notice);
    assert.equal(answer?.revenue.value, 63_613_000_000);
    assert.equal(answer?.outlook, undefined);
    assert.doesNotMatch(renderEarningsRelease(answer, false, true, new Set([url])).text, /\$68B/);
  }
  const unrelated = "<h2>Highlights</h2><p>A previously announced project was withdrawn.</p>";
  assert.equal(read(headline + guidance + unrelated).outlook?.amountBand, 1_500_000_000);
  assert.equal(read(headline + guidance + "<!-- That guidance was withdrawn. -->").outlook?.amountBand, 1_500_000_000);
});

test("verified matching prose keeps the calendar and market assumptions beside the table's exact range", () => {
  const prose = "<h2>Outlook</h2><p>Our second-quarter outlook includes an additional week. " +
    "For the second quarter of fiscal 2027: Revenue is expected to be $68 billion. " +
    "We are not assuming any Data Center compute revenue from China.</p>";
  assert.match(renderForwardRevenueOutlook(read(headline + prose)).text, /extra week/);
  for (const html of [prose + guidance, guidance + prose]) {
    const release = read(headline + html);
    const answer = renderForwardRevenueOutlook(release);
    assert.equal(release.outlook.amountBand, 1_500_000_000);
    assert.match(answer.text, /\$68B \(±\$1\.5B\), including an extra week/);
    assert.match(answer.text, /no Data Center compute sales from China/);
    assert.match(release.outlook.evidenceExcerpt, /includes an additional week/);
    assert.match(release.outlook.evidenceExcerpt, /not assuming any Data Center compute revenue from China/);
    assert.deepEqual(answer.sourceUrls, [url]);
  }
  assert.equal(read(headline + prose.replace("$68 billion", "$70 billion") + guidance).outlook, undefined);
});

test("linked historical reporting dates cannot override the dated current fiscal quarter", () => {
  const quarterTitle = "<h1>Micron Reports Second Quarter of Fiscal 2027</h1>";
  const explicitCurrent = "<p>Micron today reported revenue for the second quarter ended March 4, 2027, of $68 billion.</p>";
  const historical = "<p>The first quarter of fiscal 2027, which ended December 3, 2026, was previously reported.</p>";
  const linkedCurrent = "<p>Micron announced results for its second quarter of fiscal 2027, which ended March 4, 2027.</p>";
  const olderExplicit = "<p>Results for the first quarter ended December 3, 2026, were already released.</p>";
  const periods = ["FQ2-27", "FQ1-27", "FQ2-26", "FQ2-27", "FQ1-27", "FQ2-26"];
  const values = ["68,000", "63,613", "17,000", "68,000", "63,613", "17,000"];
  const table = "<table>" + row(["Quarterly Financial Results"]) +
    row(["(in millions, except per share amounts)", "GAAP (1)", "Non-GAAP (2)"]) + row(periods) +
    row(["Revenue", ...values.flatMap(value => ["$", value])]) + "</table>";
  const accepted = "2027-03-18T21:02:00Z";
  const replay = (html, asOf = Date.parse(accepted)) => parseEarningsRelease({ html: quarterTitle + html, url, accepted, asOf });
  for (const html of [explicitCurrent + historical, historical + explicitCurrent, explicitCurrent + historical + table,
    historical + explicitCurrent + table, olderExplicit + historical + linkedCurrent + table]) {
    const value = replay(html);
    assert.equal(value?.periodEnd, "2027-03-04");
    assert.deepEqual(value?.fiscal, { quarter: 2, year: 2027 });
    assert.equal(value?.revenue.value, 68_000_000_000);
    assert.equal(replay(html, Date.parse(accepted) - 1), null);
  }
  const fiscalFirst = parseEarningsRelease({
    html: "<h1>Fiscal 2027 Second Quarter Results</h1>" + historical + explicitCurrent + table,
    url, accepted, asOf: Date.parse(accepted),
  });
  assert.equal(fiscalFirst?.periodEnd, "2027-03-04");
  assert.deepEqual(fiscalFirst?.fiscal, { quarter: 2, year: 2027 });
  assert.equal(replay(historical + olderExplicit + table), null);
  assert.equal(replay(explicitCurrent + linkedCurrent.replace("March 4", "March 5") + table), null);
  const generalCurrent = explicitCurrent.replace("second quarter ended", "quarter ended");
  assert.equal(replay(generalCurrent + linkedCurrent.replace("March 4", "March 5") + table), null);
  assert.equal(replay(generalCurrent + linkedCurrent + table).periodEnd, "2027-03-04");
});

test("same ordinal comparisons do not compete with the reported fiscal year", () => {
  const current = headline.replace("November 26, 2026", "December 3, 2026");
  const titleOnly = current.slice(0, current.indexOf("</h1>") + 5);
  const undatedHistory = "<p>This compares with the first quarter ended November 27, 2025.</p>";
  const datedHistory = "<p>Revenue for the first quarter of fiscal year 2026 ended November 27, 2025, was $13.643 billion.</p>";
  for (const history of [undatedHistory, datedHistory, undatedHistory + datedHistory]) {
    for (const doc of [current + history, titleOnly + history + current.slice(titleOnly.length), actualHead + history]) {
      const release = read(doc + results + guidance);
      assert.equal(release?.periodEnd, "2026-12-03");
      assert.deepEqual(release.fiscal, { quarter: 1, year: 2027 });
      assert.equal(release.revenue.value, 63_613_000_000);
      assert.equal(release.outlook.estimate, 68_000_000_000);
    }
  }
  const wrongYear = "<p>Results for the first quarter of fiscal 2026 ended December 4, 2026, are comparative.</p>";
  assert.equal(read(current + wrongYear + results).periodEnd, "2026-12-03");
  assert.equal(read(titleOnly + wrongYear + results), null);
  assert.equal(read(titleOnly + undatedHistory + datedHistory + results), null);
  assert.equal(read(current + "<p>The first quarter ended December 4, 2026.</p>" + results), null);
  assert.equal(read(current + datedHistory.replace("fiscal year 2026", "fiscal year 2027") + results), null);
  const qualifiedRevenue = current.replace("first quarter ended", "first quarter of fiscal year 2027 ended");
  assert.equal(read(qualifiedRevenue).revenue.value, 63_613_000_000);
  const wrongProse = current.replace("$63.613 billion", "$72.613 billion").slice(titleOnly.length);
  assert.equal(read(titleOnly + "<p>Revenue for the first quarter ended November 27, 2025, was $13.643 billion.</p>" + wrongProse + results), null);
});

test("recognized table revenue may only differ through stated prose rounding", () => {
  const rewrite = value => headline.replace("$63.613 billion", value);
  for (const acceptedProse of ["$63.6 billion", "$63.61 billion", "$64 billion", "$63,613 million", "$63,613.0 million"]) {
    const release = read(rewrite(acceptedProse) + results + guidance);
    assert.equal(release?.revenue.value, 63_613_000_000, acceptedProse);
    assert.equal(release.revenue.yoy.value, 366.3);
    assert.equal(release.outlook.amountBand, 1_500_000_000);
  }
  for (const disagreeingProse of ["$63.7 billion", "$63.62 billion", "$63 billion", "$63,614 million",
    "$63.613000000000001 billion", "$63.60 billion", "$63.6 million"]) {
    assert.equal(read(rewrite(disagreeingProse) + results + guidance), null, disagreeingProse);
  }
  const withTotal = value => results.replaceAll("63,613", value);
  assert.equal(read(rewrite("$63.7 billion") + withTotal("63,650")).revenue.value, 63_650_000_000);
  assert.equal(read(rewrite("$63.6 billion") + withTotal("63,650")), null);
  assert.ok(read(rewrite("$63.6 billion") + withTotal("63,649.999999999")));
  const summary = "<p>Revenue for the first quarter ended November 26, 2026 was $65.0 billion.</p>";
  assert.equal(read(rewrite("$63.6 billion") + summary + results), null);
  assert.equal(read(rewrite("$63.6 billion") + summary.replace("$65.0 billion", "$63.61 billion") + results).revenue.value, 63_613_000_000);
  const companyNote = "<p>Results for the first quarter ended December 3, 2026. The Company reported quarterly revenue of $63.6 billion.</p>";
  assert.equal(read(actualHead + companyNote + results).revenue.value, 63_613_000_000);
  assert.equal(read(actualHead + companyNote.replace("$63.6 billion", "$63.7 billion") + results), null);
});
