import test from "node:test";
import assert from "node:assert/strict";
import { readTokenPulseBitgetReference } from "../lib/token-pulse-bitget-reference.ts";
import { getTokenPulseSecEvidence } from "../lib/research-answer-sec.ts";
import { loadTokenPulsePrimaryEvidence } from "../lib/token-pulse-primary.ts";

const spot = "https://api.bitget.com/api/v3/market/instruments?category=SPOT&symbol=RNVDAUSDT";
const reality = "https://api.bitget.com/api/v3/reality/market/stock-info?symbol=RNVDAUSDT";
const secTickers = "https://www.sec.gov/files/company_tickers.json";
const submissionsUrl = "https://data.sec.gov/submissions/CIK0001045810.json";
const accession = "0001045810-26-000088";
const archive = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/";
const index = archive + accession + "-index.htm";
const press = archive + "fixture-earnings.htm";
const publishedAt = "2026-11-17T21:20:51Z";
const asOf = Date.parse("2026-11-17T21:20:52Z");
const instrument = { symbol: "RNVDAUSDT", category: "SPOT", baseCoin: "rNVDA", quoteCoin: "USDT",
  isReality: "yes", instrumentType: "stock", isin: "US67066G1040" };
const underlying = { symbol: "RNVDAUSDT", code: "NVDA" };
const bitgetJson = (data, attrs = {}) => Response.json({ code: "00000", requestTime: Date.now(), data, ...attrs });
const signal = () => new AbortController().signal;

test("targeted Bitget transport uses only two immutable exact Get URLs, never bulk or Futures", async () => {
  const calls = [];
  const answer = await readTokenPulseBitgetReference("NVDA", signal(), async (url, opts) => {
    calls.push(url);
    assert.equal(opts.method, "GET");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.cache, "no-store");
    return bitgetJson([url === spot ? instrument : underlying]);
  });
  assert.deepEqual(calls, [spot, reality]);
  assert.equal(answer.url, reality);
  assert.equal(answer.publishedAt, null);
});

test("missing/stale/future UTC timestamp, duplicate rows, contradictions and oversize fail closed", async () => {
  const cases = [
    () => bitgetJson([underlying], { requestTime: undefined }),
    () => bitgetJson([underlying], { requestTime: Date.now() - 31_000 }),
    () => bitgetJson([underlying], { requestTime: Date.now() + 6_000 }),
    () => bitgetJson([underlying], { requestTime: new Date().toISOString() }),
    () => bitgetJson([underlying, { ...underlying }]),
    () => bitgetJson([{ ...underlying, code: "AMD" }]),
    () => bitgetJson([{ ...underlying, symbol: "RAMDUSDT" }]),
    () => bitgetJson([underlying], { extensive: "x".repeat(8192) }),
    () => new Response("{}", { headers: { "content-length": "8193", "content-type": "application/json" } }),
    () => new Response("{}", { status: 429 }),
  ];
  for (const invalid of cases) {
    let secRead = 0;
    const candidate = await loadTokenPulsePrimaryEvidence("rNVDA", asOf, {
      reference: (ticker, activeSignal) => readTokenPulseBitgetReference(ticker, activeSignal, async url => url === spot ? bitgetJson([instrument]) : invalid()),
      sec: async () => { secRead++; return null; },
    });
    assert.equal(candidate, null);
    assert.equal(secRead, 0);
  }
  for (const spotRow of [{ ...instrument, category: "USDT-FUTURES" }, { ...instrument, underlyingCode: "AMD" },
    { ...instrument, isin: "CA1234567890" }, { ...instrument, baseCoin: "NVDA" }]) {
    assert.equal(await readTokenPulseBitgetReference("NVDA", signal(), async url => bitgetJson([url === spot ? spotRow : underlying])), null);
  }
});

test("a cold verified primary result uses four SEC documents, one shared CIK record and no extras", async () => {
  const original = globalThis.fetch;
  const sec = [];
  const header = "<p>SEC Accession No. " + accession + "</p><p>Item 2.02: Results of Operations and Financial Condition</p><p>CIK: 0001045810</p>";
  const exhibit = (type, file) => '<tr><td>1</td><td>Release</td><td><a href="' + file + '">file</a></td><td>' + type + '</td><td>120</td></tr>';
  const html = `<p>NVIDIA Reports Financial Results for Third Quarter Fiscal 2027</p>
    <p>Revenue for the third quarter ended October 25, 2026 was $123.0 billion, up 20% from the previous quarter and up 103% from a year ago.</p><p>RAW_ISSUER_PASSAGE_MUST_NOT_LEAK</p>`;
  try {
    globalThis.fetch = async (url, opts) => {
      sec.push(url);
      assert.equal(opts.redirect, "error");
      assert.equal(opts.cache, "no-store");
      assert.ok(opts.signal instanceof AbortSignal);
      if (url === secTickers) return Response.json({ 0: { ticker: "NVDA", cik_str: 1045810, title: "NVIDIA synthetic fixture" } });
      if (url === submissionsUrl) return Response.json({ cik: 1045810, name: "NVIDIA synthetic fixture", exchanges: ["Nasdaq"], filings: { recent: {
        form: ["8-K", "10-Q/A"], reportDate: ["2026-11-17", "2026-10-25"], filingDate: ["2026-11-17", "2026-12-09"],
        acceptanceDateTime: [publishedAt, "2026-12-09T21:41:29Z"], accessionNumber: [accession, "0001045810-26-000101"],
        primaryDocument: ["notice.htm", "later-10q.htm"], items: ["2.02,9.01", ""] } } });
      if (url === index) return new Response(header + "<table>" + exhibit("EX-99.1", "fixture-earnings.htm") +
        exhibit("EX-99.2", "fixture-commentary.htm") + exhibit("EX-99.3", "fixture-supplement.htm") + "</table>");
      if (url === press) return new Response(html);
      throw Error("Unexpected evidence request");
    };
    const unsupported = await getTokenPulseSecEvidence("NOTR", asOf, signal());
    assert.equal(unsupported, null);
    assert.deepEqual(sec, [secTickers]);
    const model = await loadTokenPulsePrimaryEvidence("rNVDA", asOf, {
      reference: (ticker, activeSignal) => readTokenPulseBitgetReference(ticker, activeSignal, async url => bitgetJson([url === spot ? instrument : underlying])),
      sec: getTokenPulseSecEvidence,
    });
    assert.deepEqual(sec, [secTickers, submissionsUrl, index, press]);
    assert.ok(model);
    assert.equal(model.publishedAt, publishedAt);
    assert.deepEqual(model.filingUrls, [press]);
    assert.match(model.overview, /\$123B/);
    assert.match(model.overview, /103%/);
    assert.match(model.significance, /not how rNVDA moved/);
    assert.doesNotMatch(JSON.stringify(model), /RAW_ISSUER_PASSAGE_MUST_NOT_LEAK|Dec 9/);
    const later = await loadTokenPulsePrimaryEvidence("rNVDA", Date.parse("2026-12-10T01:00:00Z"), {
      reference: (ticker, activeSignal) => readTokenPulseBitgetReference(ticker, activeSignal, async url => bitgetJson([url === spot ? instrument : underlying])),
      sec: getTokenPulseSecEvidence,
    });
    assert.equal(later.earlierRelease, true);
    assert.equal(model.earlierRelease, false);
    assert.match(later.overview, /later periodic filing.+Dec 9, 2026.+not checked/);
    assert.match(later.overview, /As reported.+8-K on Nov 17, 2026/);
    assert.deepEqual(later.filingUrls, [press]);
    assert.deepEqual(sec, [secTickers, submissionsUrl, index, press, submissionsUrl, index, press]);
  } finally { globalThis.fetch = original; }
});
