import {parseEarningsRelease,renderEarningsRelease} from "../lib/research-earnings-release.ts";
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
