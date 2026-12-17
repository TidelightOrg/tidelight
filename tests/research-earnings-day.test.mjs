import assert from "node:assert/strict";
import test from "node:test";
import { getIssuerEarningsEvidence, selectEarningsNotice, selectEarningsExhibits } from "../lib/research-answer-sec.ts";
import { filingAnswer } from "../lib/research-answer-filing.ts";
import { buildEvidenceGraph } from "../lib/evidence-graph.ts";
import { withEvidenceGraphExcerpts } from "../app/ui/research-source-excerpts.ts";

const cik = "0001045810";
const question = "What changed for NVDA after its latest earnings, and which risks could alter the view?";
const asOf = "2026-11-17T21:20:51.000Z";
const official = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/";
const filings = [
  ["10-Q","2026-10-25","2026-12-09","2026-12-09T21:41:29.000Z","0001045810-26-000101","later.htm",""],
  ["8-K","2026-11-17","2026-11-17",asOf,"0001045810-26-000088","event.htm","2.02,9.01"],
  ["10-Q","2026-07-26","2026-08-26","2026-08-26T20:00:00.000Z","0001045810-26-000077","prior.htm",""],
];
const fields = ["form","reportDate","filingDate","acceptanceDateTime","accessionNumber","primaryDocument","items"];
const snapshot = (rows=filings) => ({cik: Number(cik), filings: {recent:Object.fromEntries(fields.map((field,i)=>[field,rows.map(row=>row[i])]))}});
const html = '<h1>Form 8-K - Current report</h1><p>SEC Accession No. 0001045810-26-000088</p><p>Item 2.02: Results of Operations and Financial Condition</p><p>Example (Filer) CIK: <a>0001045810</a></p>';
const row = (num, href, type) => '<tr><td>'+num+'</td><td>Exhibit</td><td><a href="'+href+'">file</a></td><td>'+type+'</td><td>700</td></tr>';
const indexHTML = html + '<table>'+row(2,'/Archives/edgar/data/1045810/000104581026000088/release.htm','EX-99.1')+row(3,'comment.htm','EX-99.2')+row(4,'supplement.htm','EX-99.3')+'</table>';
const release = `<h1>Example Announces Third Quarter Fiscal 2027 Results</h1>
<p>Example today reported revenue for the third quarter ended October 25, 2026, of $115.8 billion, up 20% from the previous quarter and up 103% from a year ago.</p>
<h2>Outlook</h2><p>Our fourth-quarter outlook includes an additional week. Revenue is expected to be $130.0 billion, plus or minus 3%. We are not assuming any Data Center compute revenue from China.</p>
<h2>Highlights</h2><h3>Data Center</h3><p>Third-quarter revenue was $107.6 billion, up 21% from the previous quarter and up 110% from a year ago.</p>`;
const comment = '<h1>CFO Commentary on Third Quarter Fiscal 2027 Results</h1><p>Our commitments take effect only if the operators secure financing to purchase the data center infrastructure and the related compute capacity is deployed.</p>';
const supplement = '<h1>Supplemental Financial Information for the Quarter Ended October 25, 2026</h1><p>Two direct customers accounted for 18% and 17% of accounts receivable.</p><p>For the third quarter of fiscal year 2027, three direct customers represented 14 %, 11 %, and 11 % of total revenue.</p>';
const prior = {id:"10-Q:2026-07-26:revenue",label:"Revenue",value:96.2e9,unit:"USD",periodEnd:"2026-07-26",filedAt:"2026-08-26",form:"10-Q",sourceUrl:"https://data.sec.gov/api/xbrl/companyfacts/CIK0001045810.json"};

test("Item 2.02 selection respects the SEC acceptance instant, not the report or filing day", () => {
  assert.equal(selectEarningsNotice(cik,snapshot(),Date.parse(asOf)-1),null);
  const chosen=selectEarningsNotice(cik,snapshot(),Date.parse(asOf));
  assert.equal(chosen.publishedAt,asOf);
  assert.equal(chosen.indexUrl,official+"0001045810-26-000088-index.htm");
  assert.equal(selectEarningsNotice(cik,snapshot([filings[0],[...filings[1].slice(0,-1),"7.01,9.01"]]),Date.parse(asOf)),null);
  assert.equal(selectEarningsNotice("0000000011",snapshot(),Date.parse(asOf)),null);
});

test("the same-accession official index allows exact numbered exhibits and rejects other issuers, encoded paths and conflicts", () => {
  const event=selectEarningsNotice(cik,snapshot(),Date.parse(asOf));
  assert.deepEqual(selectEarningsExhibits(indexHTML,event),{press:official+"release.htm",comment:official+"comment.htm",supplement:official+"supplement.htm"});
  for (const target of ["https://third-party.test/release.htm","../release.htm","/Archives/edgar/data/2488/000000248826000188/release.htm","rele%61se.htm","release.htm?x=1"])
    assert.equal(selectEarningsExhibits(indexHTML.replace("/Archives/edgar/data/1045810/000104581026000088/release.htm",target),event),null);
  assert.equal(selectEarningsExhibits(indexHTML.replace("2.02:", "7.01:"),event),null);
  assert.equal(selectEarningsExhibits(indexHTML+row(5,"alternate.htm","EX-99.1"),event),null);
});

test("the model-off answer uses earnings-day release, distinct comparisons and sourced risks before the later 10-Q", async () => {
  const previous=globalThis.fetch, calls=[];
  try {
    globalThis.fetch=async (url,options)=>{
      calls.push(url);
      assert.equal(options.redirect,"error");
      if (url.startsWith("https://data.sec.gov/submissions/")) return Response.json(snapshot());
      if (url.endsWith("-index.htm")) return new Response(indexHTML);
      if (url===official+"release.htm") return new Response(release);
      if (url===official+"comment.htm") return new Response(comment);
      if (url===official+"supplement.htm") return new Response(supplement);
      if (url.endsWith("prior.htm")) return new Response("");
      throw Error("Unexpected request "+url);
    };
    const bundle=await getIssuerEarningsEvidence(cik,asOf,question);
    assert.ok(bundle.release);
    assert.equal(bundle.release.periodEnd,"2026-10-25");
    assert.equal(bundle.latestPublishedReportEnd,"2026-07-26");
    const answer=filingAnswer(question,[prior],Date.parse(asOf),bundle.sources,bundle);
    assert.match(answer.text,/\$115\.8B/);
    assert.match(answer.text,/20%.*previous quarter/);
    assert.match(answer.text,/103%.*year earlier/);
    assert.match(answer.text,/\$107\.6B.*[Dd]ata [Cc]enter|[Dd]ata [Cc]enter.*\$107\.6B/);
    assert.match(answer.text,/\$130B.*3%.*extra week/);
    assert.match(answer.text,/China|Chinese/);
    assert.match(answer.text,/financ.*deploy/);
    assert.match(answer.text,/36%/);
    assert.doesNotMatch(answer.text,/\b18%\b|\b17%\b/);
    assert.ok(!calls.some(url=>url.endsWith("later.htm")));
    const follow=filingAnswer("Does NVIDIA name those customers?",[],Date.parse(asOf),bundle.sources,bundle);
    assert.match(follow.text,/14%, 11%, 11%.*not name them/);
    assert.deepEqual(follow.sourceUrls,[official+"supplement.htm"]);
  } finally {globalThis.fetch=previous;}
});

test("an accepted but unreadable new release does not turn an older quarter into the latest answer", async () => {
  const previous=globalThis.fetch;
  try {
    globalThis.fetch=async url=>String(url).includes("submissions/")?Response.json(snapshot()):new Response("",{status:404});
    const bundle=await getIssuerEarningsEvidence(cik,asOf,question);
    assert.equal(bundle.release,null);
    assert.equal(filingAnswer(question,[prior],Date.parse(asOf),bundle.sources,bundle),null);
  } finally {globalThis.fetch=previous;}
});

test("a second issuer format preserves period and the table’s distinct year and quarter bases", async () => {
  const { parseEarningsRelease } = await import("../lib/research-earnings-release.ts");
  const amdHeadline = "<h1>Example Semiconductor Reports Third Quarter 2026 Financial Results</h1>";
  const table = "<h2>GAAP Quarterly Financial Results</h2><p>Q3'26 Q3'25 Y&#47;Y Q2'26 Q&#47;Q Revenue ($M) $13,377 $9,246 Up 45% $11,536 Up 16%</p>";
  const statementPeriod = "<p>Three Months Ended September 26, 2026 June 27, 2026 September 27, 2025</p>";
  const segment = "<p>Data Center segment revenue was a record $8.5 billion, up 97% year-over-year.</p>";
  const url = "https://www.sec.gov/Archives/edgar/data/2488/000000248826000188/sample-exhibit.htm";
  const accepted = "2026-11-03T21:16:27.000Z";
  const input = { html: amdHeadline + table + statementPeriod + segment, url, accepted, asOf: Date.parse(accepted) };
  const parsed = parseEarningsRelease(input);
  assert.equal(parsed.periodEnd, "2026-09-26");
  assert.equal(parsed.revenue.value, 13_377_000_000);
  assert.deepEqual(parsed.revenue.qoq, {value:16,direction:"up"});
  assert.deepEqual(parsed.revenue.yoy, {value:45,direction:"up"});
  assert.deepEqual(parsed.segment.results.yoy, {value:97,direction:"up"});
  assert.equal(parseEarningsRelease({...input, asOf:Date.parse(accepted)-1}),null);
  assert.equal(parseEarningsRelease({...input, html:input.html.replace("Q3'25","Q2'25")}),null);
});

test("prose comparisons keep decimals and avoid claiming risks whose evidence was excluded", async () => {
  const { parseEarningsRelease, renderEarningsRelease } = await import("../lib/research-earnings-release.ts");
  const inputs = release.replace("20% from the previous quarter","16.5% from the previous quarter")
    .replace("103% from a year ago", "103.2% from a year ago")
    .replace("21% from the previous quarter","15.4% from the previous quarter")
    .replace("110% from a year ago","112.3% from a year ago");
  const result = parseEarningsRelease({ html: inputs, url: official+"release.htm", accepted: asOf, asOf: Date.parse(asOf) });
  assert.equal(result.revenue.qoq.value,16.5);
  assert.equal(result.revenue.yoy.value,103.2);
  assert.equal(result.segment.results.qoq.value,15.4);
  const withheld = { ...result, outlook: undefined, concentration: { values: [40], url: official+"supplement.htm" } };
  const rendered = renderEarningsRelease(withheld,false,true,new Set([result.url]));
  assert.match(rendered.text,/does not establish which risks/);
  assert.doesNotMatch(rendered.text,/40%/);
});

test("Item 2.02 amendments fence older guidance from the exact EDGAR acceptance instant", async () => {
  const previous = globalThis.fetch;
  const acceptance = "2026-11-18T21:20:51.000Z";
  const amendmentId = "0001045810-26-000089";
  const amendedArchive = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000089/";
  const original = filings[1];
  const amendment = ["8-K/A", original[1], "2026-11-18", acceptance, amendmentId, "amended.htm", "2.02;9.01"];
  const revisedIndex = '<h1>Form 8-K/A - Current report amendment</h1><p>SEC Accession No. ' + amendmentId +
    '</p><p>Item 2.02: Results of Operations and Financial Condition</p><p>Example (Filer) CIK: <a>0001045810</a></p>' +
    '<table>' + row(2, "revised-release.htm", "EX-99.1") + '</table>';
  const ask = "What was management’s outlook for next quarter?";
  const answer = (at, bundle) => filingAnswer(ask, [prior], at, bundle.sources, bundle,
    { cik, ticker: "NVDA", companyName: "NVIDIA Corporation" });
  let rows = [original, amendment];
  let hasRevisedRelease = false;
  const visited = [];
  try {
    globalThis.fetch = async raw => {
      const url = String(raw);
      visited.push(url);
      if (url.includes("/submissions/")) return Response.json(snapshot(rows));
      if (url === amendedArchive + amendmentId + "-index.htm") return new Response(revisedIndex);
      if (url === amendedArchive + "revised-release.htm") return hasRevisedRelease ?
        new Response(release.replace("$130.0 billion", "$125.0 billion")) : new Response("", { status: 404 });
      if (url === official + original[4] + "-index.htm") return new Response(indexHTML);
      if (url === official + "release.htm") return new Response(release);
      return new Response("", { status: 404 });
    };
    const cut = Date.parse(acceptance);
    const before = await getIssuerEarningsEvidence(cik, cut - 1, ask);
    assert.match(answer(cut - 1, before).text, /\$130B/);
    assert.equal(visited.some(url => url.startsWith(amendedArchive)), false);
    for (const at of [cut, cut + 1]) {
      visited.length = 0;
      const pending = await getIssuerEarningsEvidence(cik, at, ask);
      assert.equal(pending.latestNoticeAt, acceptance);
      assert.equal(pending.release, null);
      assert.equal(answer(at, pending), null);
      assert.equal(visited.some(url => url.startsWith(official)), false);
    }
    rows.reverse();
    hasRevisedRelease = true;
    const revised = await getIssuerEarningsEvidence(cik, cut, ask);
    assert.match(answer(cut, revised).text, /\$125B/);
    assert.deepEqual(answer(cut, revised).sourceUrls, [amendedArchive + "revised-release.htm"]);
    assert.equal(revised.sources[0].publishedAt, acceptance);
    assert.match(revised.sources[0].title, /^SEC 8-K\/A/);
    rows = [original, [...amendment.slice(0, -1), "7.01,9.01"]];
    visited.length = 0;
    assert.match(answer(cut, await getIssuerEarningsEvidence(cik, cut, ask)).text, /\$130B/);
    assert.equal(visited.some(url => url.startsWith(amendedArchive)), false);
    rows = [original, [amendment[0], original[1], original[2], asOf, ...amendment.slice(4)]];
    assert.equal(selectEarningsNotice(cik, snapshot(rows), Date.parse(asOf)).accession, amendmentId);
    rows = [original, amendment, [...amendment.slice(0, 4), "0001045810-26-000090", ...amendment.slice(5)]];
    visited.length = 0;
    const conflicting = await getIssuerEarningsEvidence(cik, cut, ask);
    assert.equal(conflicting.latestNoticeAt, acceptance);
    assert.equal(answer(cut, conflicting), null);
    assert.ok(visited.every(url => url.includes("/submissions/")));
    rows = [original, [amendment[0], amendment[1], "2026-11-31", "2026-11-31T21:20:51Z", ...amendment.slice(4)]];
    assert.equal(selectEarningsNotice(cik, snapshot(rows), Date.parse("2026-12-05")).accession, original[4]);
  } finally { globalThis.fetch = previous; }
});

test("the official guidance passage reaches Room and the compact API excerpt before surrounding text", async () => {
  const before = globalThis.fetch;
  const ask = "What was management’s outlook for next quarter?";
  const filler = "<p>" + "This paragraph discusses historical operating results and additional disclosures. ".repeat(45) + "</p>";
  const stem = release.split("<h2>Outlook</h2>")[0] + filler;
  const pressURL = official + "release.htm";
  let earningsHtml = "";
  try {
    globalThis.fetch = async raw => {
      const url = String(raw);
      if (url.includes("/submissions/")) return Response.json(snapshot([filings[1]]));
      if (url === official + filings[1][4] + "-index.htm") return new Response(indexHTML);
      if (url === pressURL) return new Response(earningsHtml);
      return new Response("", {status: 404});
    };
    for (const quarter of ["Q4", "the following quarter", "next quarter"]) {
      const sentence = "For " + quarter + ", revenue is expected to be $130.0 billion, plus or minus 3%.";
      earningsHtml = stem + "<h2>Outlook</h2><p>Our outlook includes an additional week. " + sentence +
        " We are not assuming any Data Center compute revenue from China.</p>";
      for (const retrieval of [ask, ask + " (following: What changed for NVDA after its earnings?)"]) {
        const presentation = { question: ask, issuer: { cik, ticker: "NVDA" }, facts: [], allowGuidance: true };
        const bundle = await getIssuerEarningsEvidence(cik, asOf, retrieval, presentation);
        const answer = filingAnswer(ask, [], Date.parse(asOf), bundle.sources, bundle, { cik, ticker: "NVDA" });
        assert.deepEqual(answer.sourceUrls, [pressURL]);
        assert.ok(answer.text.includes("$130B (±3%)"));
        const evidence = bundle.sources[0];
        assert.equal(evidence.publishedAt, asOf);
        assert.ok(evidence.snippet.startsWith(sentence), quarter);
        assert.ok(evidence.snippet.slice(0, 400).includes("includes an additional week"));
        assert.ok(evidence.snippet.slice(0, 400).includes("not assuming any Data Center compute revenue from China"));
        const graph = buildEvidenceGraph({ question: ask, asOf, synthesisMode: "source_only",
          assets: [{ticker: "NVDA", issuer: "NVIDIA", summary: answer.text, stance: "unclear", confidence: 0, sources: bundle.sources}] });
        const [display] = withEvidenceGraphExcerpts([{ ...evidence, snippet: undefined }], graph);
        assert.equal(display.url, pressURL);
        assert.equal(display.publishedAt, asOf);
        assert.ok(display.snippet.startsWith(sentence), quarter);
      }
      const regular = await getIssuerEarningsEvidence(cik, asOf, question);
      assert.ok(regular.sources[0].snippet.startsWith("Example Announces"));
      for (const request of [
        { question: ask, issuer: { cik, ticker: "NVDA" }, facts: [], allowGuidance: Promise.resolve(false) },
        { question: "What was AMD’s outlook for next quarter?", issuer: { cik, ticker: "NVDA" }, facts: [], allowGuidance: true },
        { question: "What was NVDA’s outlook for next quarter?", issuer: { cik: "0000002488", ticker: "NVDA" }, facts: [], allowGuidance: true },
      ]) {
        const unavailable = await getIssuerEarningsEvidence(cik, asOf, ask, request);
        assert.ok(unavailable.sources[0].snippet.startsWith("Example Announces"));
      }
    }
    earningsHtml = stem + "<h2>Outlook</h2><p>For next quarter, revenue is expected to be $37 billion; revenue is expected to be $40 billion.</p>";
    const unresolved = await getIssuerEarningsEvidence(cik, asOf, ask);
    assert.equal(filingAnswer(ask, [], Date.parse(asOf), unresolved.sources, unresolved, {cik,ticker:"NVDA"}), null);
    assert.ok(unresolved.sources[0].snippet.startsWith("Example Announces"));
  } finally { globalThis.fetch = before; }
});
