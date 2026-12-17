import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { researchAnswerParity, researchOutlookParity, tokenGuidanceParity } from "./fixtures/research-answer-parity.mjs";
import { readFile } from "node:fs/promises";
import YAML from "yaml";
import { makeResearchAnswer } from "../lib/research-answer.ts";

const mockedModules = {
  "next/server": "export const NextResponse = Response;",
  "@/lib/tic/worker-health": "export const withStatusWorkerHeartbeat = (_name, run) => run();",
  "@/lib/supabase/admin": "export const createAdminClient = () => globalThis.snapshotQueue.admin; export const safeSupabaseFailureCode = () => 'unknown';",
  "@/lib/tic/credentials": "export const RESEARCH_SCOPE = 'research'; export const finishUsage = async () => {}; export const apiError = (status, code) => new Response(JSON.stringify({error: code}), {status}); export const authorizeDeveloperRequest = async () => ({ admin: globalThis.snapshotQueue.admin, projectId: 'project-test', usageId: 'usage-test', requestId: 'request-test' });",
  "server-only": "",
  "@/lib/bitget-market": "export const STOCK_PERP_UNIVERSE = ['NVDAUSDT','AMDUSDT']; export async function getBitgetMarketUniverse() { return globalThis.snapshotMocks?.market ? globalThis.snapshotMocks.market() : {assets:[]}; } export async function getBitgetStockPerp() { return globalThis.snapshotMocks?.perpetual ? globalThis.snapshotMocks.perpetual() : null; } export function getIssuerName(ticker) { return ticker; }",
  "@/lib/agent-flow-sources": "export async function gatherIssuerEvidenceWithCoverage() { return globalThis.snapshotMocks?.feeds ?? { items: [], succeeded: 0, failed: 0 }; }",
  "@/lib/agentkey-flow-sources": "export function agentKeyIssuerEvidence() { throw Error('custom research must not invoke AgentKey'); }",
  "@/lib/research-answer-server": "export const synthesizeResearch = (...args) => globalThis.snapshotMocks.synthesize(...args);",
  "@/lib/bitget-instrument-catalog": "export async function getBitgetCatalogObservation() { return globalThis.snapshotMocks.catalog(); }",
  "@/lib/research-answer-sec": "export const getIssuerEarningsEvidence = (...args) => globalThis.snapshotMocks.filingEvidence(...args);",
  "@/lib/sec-fundamentals": "export const getSecCompanyResearch = (...args) => globalThis.snapshotMocks.sec(...args); export const getSecCompanyIdentity = async () => null;",
};
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "@/lib/tic/research-snapshot") return { url: new URL("../lib/tic/research-snapshot.ts", import.meta.url).href, shortCircuit: true };
  if (["@/lib/research-answer", "@/lib/research-answer-filing", "@/lib/research-market-scope", "@/lib/agent-flow-policy", "@/lib/instrument-identity"].includes(specifier)) return { url: new URL(`../lib/${specifier.split("/").at(-1)}.ts`, import.meta.url).href, shortCircuit: true };
  if (Object.hasOwn(mockedModules, specifier)) return { url: `data:text/javascript,${encodeURIComponent(mockedModules[specifier])}`, shortCircuit: true };
  return nextResolve(specifier, context);
} });
const { buildCompanySnapshot, runCompanySnapshot } = await import("../lib/tic/research-snapshot.ts");
const { POST: runResearchWorker } = await import("../app/api/cron/tic-research/route.ts");
const { GET: readPublicResearchJob } = await import("../app/api/v1/research/jobs/[jobId]/route.ts");
hooks.deregister();

test("feed counts remain optional integer schema fields in the OpenAPI contract", async () => {
  const yaml = await readFile(new URL("../docs/tic-openapi.yaml", import.meta.url), "utf8");
  const { coverage } = YAML.parse(yaml).components.schemas.CompanySnapshot.properties.evidence.properties;
  for (const key of ["public_feed_requests_succeeded", "public_feed_requests_failed"]) {
    assert.deepEqual(Object.keys(coverage.properties[key]).sort(), ["description", "minimum", "type"]);
    assert.equal(coverage.properties[key].type, "integer");
    assert.ok(!coverage.required.includes(key));
  }
});

test("snapshot counts the projected evidence and retains AgentKey provenance at the cap", () => {
  const source = (index, via = "Public feeds") => ({
    title: `NVIDIA item ${index}`,
    url: `https://source-${index}.example/nvidia`,
    publisher: index < 2 ? `${"x".repeat(120)}${index}` : `Publisher ${index}`,
    publishedAt: "2026-11-18T12:00:00Z",
    snippet: "",
    via,
  });
  const snapshot = buildCompanySnapshot({
    ticker: "NVDA", assets: [], perpetual: null, generatedAt: 0,
    feeds: { items: Array.from({ length: 40 }, (_, index) => source(index)), succeeded: 6, failed: 2 },
    agentEvidence: [source(5, "AgentKey"), source(40, "AgentKey"), source(40, "AgentKey")],
  });
  const { items, coverage } = snapshot.evidence;
  assert.equal(items.length, 40);
  assert.deepEqual(items.filter(item => item.discovered_via === "AgentKey").map(item => item.url), [source(5).url, source(40).url]);
  assert.equal(new Set(items.map(item => item.url)).size, 40);
  assert.deepEqual(coverage, {
    query_count: 8, public_feed_requests_succeeded: 6, public_feed_requests_failed: 2,
    lookback_days: 30, returned_items: 40, publishers: 39, source_domains: 40,
    retrieved_at: snapshot.generated_at,
  });
});

test("the model-off API job result preserves the SEC acceptance timestamp, direct answer and citation without changing the wire contract", async t => {
  const asOf = "2026-11-17T21:25:00.000Z";
  const publishedAt = "2026-11-17T21:20:51.000Z";
  const url = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/exhibit.htm";
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  const previous = process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  delete process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  t.after(() => {
    if (previous !== undefined) process.env.TIC_RESEARCH_ANSWER_SYNTHESIS = previous;
    delete globalThis.snapshotMocks;
  });
  const question = "What changed for NVDA after its latest earnings, and which risks could alter the view?";
  globalThis.snapshotMocks = {
    feeds: { succeeded: 1, failed: 0, items: [
      { title: "Newer discovery pointer", url: url.replace("www.sec.gov", "WWW.SEC.GOV:443"), publisher: "Headline service", publishedAt: asOf, snippet: "Discovery only.", via: "Public feeds" },
      { title: "Broken discovery pointer", url: "https://", publisher: "Headline service", publishedAt: asOf, snippet: "", via: "Public feeds" },
    ] },
    sec: async (ticker, _site, options) => { assert.equal(ticker, "NVDA"); assert.equal(options.asOf, asOf); return { cik: "0001045810", financials: { quarterly: [] } }; },
    filingEvidence: async (cik, freeze, asked) => {
      assert.equal(cik, "0001045810"); assert.equal(freeze, asOf); assert.equal(asked, question);
      return {
        latestNoticeAt: publishedAt,
        sources: [{ title: "Synthetic earnings release for cutoff test", publisher: "SEC EDGAR", url, publishedAt, snippet: "Synthetic earnings-day source.", via: "Official source" }],
        release: { periodEnd: "2026-10-25", fiscal: null, publishedAt, url, revenue: { value: 11e9, qoq: { direction: "up", value: 12 }, yoy: { direction: "up", value: 20 } } },
      };
    },
    synthesize: () => assert.fail("model must stay off"),
  };
  const result = await runCompanySnapshot("NVDA", { question });
  assert.equal(result.generated_at, asOf);
  assert.equal(result.answer.status, "partial");
  assert.match(result.answer.sections[0].text, /\$11B.*12%.*previous quarter.*20%.*year earlier/);
  assert.deepEqual(result.answer.sections[0].sourceUrls, [url]);
  assert.equal(result.evidence.items[0].published_at, publishedAt);
  assert.equal(result.evidence.items[0].url, url);
  assert.equal(result.evidence.items[0].discovered_via, "Official source");
  assert.equal(result.evidence.items.length, 1);
  assert.equal(result.question, question);
});

test("the API snapshot preserves published SEC evidence when discovery and AgentKey repeat it or supply unusable links", () => {
  const publishedAt = "2026-11-17T21:20:51.000Z";
  const url = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/exhibit.htm";
  const source = { title: "Official earnings exhibit", publisher: "SEC EDGAR", url, publishedAt, snippet: "Quarterly earnings source.", via: "Official source" };
  const feed = { ...source, url: url.replace("www.sec.gov", "WWW.SEC.GOV:443"), title: "Discovery mirror", publishedAt: "2026-11-17T21:24:00Z", via: "Public feeds" };
  const agent = { ...source, title: "AgentKey pointer", publisher: "AgentKey", publishedAt: "2026-11-17T21:24:30Z", via: "AgentKey" };
  const result = buildCompanySnapshot({
    ticker: "NVDA", assets: [], perpetual: null, agentEvidence: [agent], officialSources: [source], generatedAt: Date.parse(publishedAt),
    feeds: { items: [feed, { ...feed, url: "https://" }], succeeded: 1, failed: 0 },
    answer: makeResearchAnswer([{ ticker: "NVDA", text: "An official fixture", sourceUrls: [url], status: "partial" }], 1),
  });
  assert.deepEqual(result.answer.sections[0].sourceUrls, [url]);
  assert.deepEqual(result.evidence.items, [{ title: source.title, publisher: source.publisher, url, published_at: publishedAt,
    snippet: source.snippet, discovered_via: source.via }]);
  assert.equal(result.evidence.coverage.returned_items, 1);
  assert.equal(result.evidence.coverage.source_domains, 1);
});

test("developer answers survive a Bitget outage without promoting market context or changing answer limits", async t => {
  const { asOf, publishedAt, url, questions, expected } = researchAnswerParity;
  const source = { title: "SEC earnings exhibit", url, publisher: "SEC EDGAR", via: "Official source", publishedAt, snippet: "Synthetic earnings example." };
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  const previous = process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  delete process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  t.after(() => {
    if (previous !== undefined) process.env.TIC_RESEARCH_ANSWER_SYNTHESIS = previous;
    delete globalThis.snapshotMocks;
  });
  globalThis.snapshotMocks = {
    sec: async () => ({ cik: "0001045810", financials: { quarterly: [] } }),
    filingEvidence: async () => ({ sources: [source], latestNoticeAt: publishedAt,
      release: { periodEnd: "2026-10-25", fiscal: null, publishedAt, url, revenue: { value: 11e9 } } }),
    synthesize: () => assert.fail("model must stay off"),
  };
  const clean = await Promise.all(questions.map(question => runCompanySnapshot("NVDA", { question })));
  globalThis.snapshotMocks.market = async () => { throw new Error("synthetic Spot transport outage"); };
  globalThis.snapshotMocks.perpetual = async () => { throw new Error("synthetic perpetual transport outage"); };
  const failedMarket = await Promise.all(questions.map(question => runCompanySnapshot("NVDA", { question })));
  assert.deepEqual(clean.map(reply => reply.answer), expected);
  for (const [index, reply] of failedMarket.entries()) {
    assert.deepEqual(reply.answer, clean[index].answer);
    assert.deepEqual(reply.evidence, clean[index].evidence);
    assert.deepEqual(reply.market, { tokenized_equity_spot: [], stock_perpetual: null });
    assert.ok(reply.limitations.includes("Bitget spot data was unavailable for this research snapshot."));
    assert.ok(reply.limitations.includes("Bitget stock-perpetual data was unavailable for this research snapshot."));
  }
});

test("the developer API answers a plain model-off guidance follow-up or states what it cannot verify", async t => {
  const { asOf, url, publishedAt, previousQuestion, followUp, evidence, expected, unavailable } = researchOutlookParity;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  const previous = process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  delete process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  t.after(() => {
    if (previous !== undefined) process.env.TIC_RESEARCH_ANSWER_SYNTHESIS = previous;
    delete globalThis.snapshotMocks;
  });
  const request = { question: followUp, priorContext: { question: previousQuestion, answer: ["Prior verified answer."] } };
  globalThis.snapshotMocks = {
    sec: async () => ({ cik: "0001045810", financials: { quarterly: [] } }),
    filingEvidence: async (cik, freeze, lookup) => {
      assert.equal(cik, "0001045810");
      assert.equal(freeze, asOf);
      assert.equal(lookup, `${followUp} (following: ${previousQuestion})`);
      return evidence;
    },
    synthesize: () => assert.fail("model must stay off"),
  };
  const reply = await runCompanySnapshot("NVDA", request);
  assert.deepEqual(reply.answer, expected);
  assert.deepEqual(reply.market, { tokenized_equity_spot: [], stock_perpetual: null });
  assert.ok(reply.evidence.items.some(item => item.url === url && item.published_at === publishedAt));
  globalThis.snapshotMocks.sec = async () => ({ cik: "0000002488", financials: { quarterly: [] } });
  globalThis.snapshotMocks.filingEvidence = async () => evidence;
  assert.deepEqual((await runCompanySnapshot("NVDA", request)).answer, unavailable);
  globalThis.snapshotMocks.sec = async () => ({ cik: "0001045810", financials: { quarterly: [] } });
  globalThis.snapshotMocks.filingEvidence = async () => ({ ...evidence, release: { ...evidence.release, outlook: undefined } });
  assert.deepEqual((await runCompanySnapshot("NVDA", request)).answer, unavailable);
});

test("the API uses the same token issuer scope, preserves SEC clocks and never borrows a cross-ticker filing", async t => {
  const { asOf, url, publishedAt, followUp, evidence } = researchOutlookParity;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  const model = process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  process.env.TIC_RESEARCH_ANSWER_SYNTHESIS = "1";
  t.after(() => {
    if (model === undefined) delete process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
    else process.env.TIC_RESEARCH_ANSWER_SYNTHESIS = model;
    delete globalThis.snapshotMocks;
  });
  let catalogReads = 0, catalog = null;
  globalThis.snapshotMocks = {
    sec: async () => ({ cik: "0001045810", financials: { quarterly: [] } }),
    filingEvidence: async () => evidence,
    catalog: () => { catalogReads++; return catalog; },
    synthesize: () => assert.fail("bridged guidance needs only the official sources"),
  };
  const ask = (question = tokenGuidanceParity.priorQuestion) => runCompanySnapshot("NVDA", {
    question: followUp, priorContext: { question, answer: ["Unverified old answer."] },
  });
  assert.equal((await ask()).answer.limitation, tokenGuidanceParity.limitation);
  catalog = tokenGuidanceParity.catalog;
  const good = await ask();
  assert.deepEqual(good.answer, tokenGuidanceParity.answer);
  assert.equal(good.evidence.items.find(item => item.url === url).published_at, publishedAt);
  assert.equal(good.evidence.items.find(item => item.url === tokenGuidanceParity.tokenSource).published_at, null);
  assert.match(good.evidence.items.find(item => item.url === tokenGuidanceParity.tokenSource).snippet, /21:24:58.000Z/);
  assert.deepEqual(good.market, { tokenized_equity_spot: [], stock_perpetual: null });
  for (const other of ["rAMD outlook", "Compare rNVDA and rAMD", "rUNKNOWN outlook", "rNVDA on another venue"]) {
    assert.equal((await ask(other)).answer.limitation, tokenGuidanceParity.limitation, other);
  }
  assert.equal(catalogReads, 2);
});

test("the API worker persists exact trusted scope, rejects legacy ambiguity, and strips stored metadata on public GET", async t => {
  const { asOf, url, publishedAt, followUp, evidence, expected } = researchOutlookParity;
  const model = process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  const priorSecret = process.env.TIC_RESEARCH_CRON_SECRET;
  const claims = process.env.TIC_RESEARCH_CLAIMS_PER_TICK;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  delete process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  delete process.env.TIC_RESEARCH_CLAIMS_PER_TICK;
  process.env.TIC_RESEARCH_CRON_SECRET = "worker-fixture";
  t.after(() => {
    for (const [name, value] of [["TIC_RESEARCH_ANSWER_SYNTHESIS", model], ["TIC_RESEARCH_CRON_SECRET", priorSecret], ["TIC_RESEARCH_CLAIMS_PER_TICK", claims]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    delete globalThis.snapshotMocks;
    delete globalThis.snapshotQueue;
  });
  const firstId = "7feb924f-73e9-4d12-860b-fd753315b3bf";
  const nextId = "168f8ac0-eb55-4ca2-a799-d8d866197fb1";
  const rows = new Map();
  let claimed, catalog, proofs = 0;
  globalThis.snapshotMocks = {
    sec: async () => ({ cik: "0001045810", financials: { quarterly: [] } }),
    filingEvidence: async () => evidence,
    catalog: () => { proofs++; return catalog; },
    synthesize: () => assert.fail("model must stay off"),
  };
  globalThis.snapshotQueue = { admin: {
    from(table) {
      assert.equal(table, "tic_research_jobs");
      return {
        clauses: {}, select() { return this; }, eq(key, value) { this.clauses[key] = value; return this; },
        async maybeSingle() {
          assert.equal(this.clauses.project_id, "project-test");
          const row = rows.get(this.clauses.id);
          if (this.clauses.ticker) assert.equal(row.ticker, this.clauses.ticker);
          if (this.clauses.status) assert.equal(row.status, this.clauses.status);
          return { data: row, error: null };
        },
      };
    },
    async rpc(name, args) {
      if (name === "claim_tic_research_job_v2") return { data: [claimed] };
      assert.equal(name, "complete_tic_research_job");
      assert.equal(args.p_lease_token, claimed.lease_token);
      rows.set(args.p_id, { ...claimed, status: "complete", result: args.p_result });
      return { data: "complete" };
    },
  } };
  const follow = async (question, i, previous) => {
    claimed = { id: i % 2 ? firstId : nextId, ticker: "NVDA", lease_token: "test-lease", project_id: "project-test",
      question, context_job_id: previous, attempt_count: 1, max_attempts: 2 };
    assert.equal((await runResearchWorker(new Request("https://tidelight.app/api/cron/tic-research",
      { method: "POST", headers: { authorization: "Bearer worker-fixture" } }))).status, 200);
    const stored = rows.get(claimed.id).result;
    assert.equal(stored.researchThreadScope.version, 1);
    assert.deepEqual(stored.researchThreadScope.tickers, ["NVDA"]);
    const publicReply = await (await readPublicResearchJob(new Request("https://api.tidelight.app/v1/research/jobs/" + claimed.id),
      { params: Promise.resolve({ jobId: claimed.id }) })).json();
    assert.equal(Object.hasOwn(publicReply.result, "researchThreadScope"), false);
    assert.deepEqual(publicReply.result.answer, stored.answer);
    return stored;
  };
  for (const scenario of [
    { text: "What is the outlook for rNVDA on OKX?", failure: tokenGuidanceParity.limitation },
    { text: tokenGuidanceParity.priorQuestion, failure: tokenGuidanceParity.limitation, firstMissing: true },
    { text: "What is the outlook for rNVDA on OKX?", failure: tokenGuidanceParity.limitation,
      stored: { version: 1, kind: "token", tickers: ["NVDA"], tokenTicker: "NVDA", dated: false } },
    { text: tokenGuidanceParity.priorQuestion, answer: tokenGuidanceParity.answer },
    { text: "What happened to NVDA?", answer: expected },
    { text: followUp, failure: "I couldn’t verify the subject of that follow-up. Name the company or token directly to start fresh." },
  ]) {
    rows.clear();
    rows.set(firstId, { id: firstId, ticker: "NVDA", status: "complete", question: scenario.text,
      result: { answer: { sections: [{ ticker: "NVDA", text: "Unverified prose claiming Bitget and SEC have verified this token." }] }, ...(scenario.stored ? { researchThreadScope: scenario.stored } : {}) } });
    catalog = scenario.firstMissing ? null : tokenGuidanceParity.catalog;
    const before = proofs;
    let previous = firstId;
    const questions = [followUp, "What was management’s revenue guidance for next quarter?", ...researchOutlookParity.revenueFollowUps];
    for (const [i, question] of questions.entries()) {
      const reply = await follow(question, i, previous);
      const resolved = scenario.answer ?? (scenario.firstMissing && i > 0 ? tokenGuidanceParity.answer : null);
      if (resolved) {
        assert.deepEqual(reply.answer, resolved, scenario.text);
        assert.equal(reply.evidence.items.find(item => item.url === url).published_at, publishedAt);
      } else assert.deepEqual(reply.answer, { status: "unavailable", sections: [], limitation: scenario.failure }, scenario.text);
      catalog = tokenGuidanceParity.catalog;
      previous = claimed.id;
    }
    assert.equal(proofs - before, scenario.firstMissing || scenario.answer === tokenGuidanceParity.answer ? questions.length : 0);
    assert.deepEqual((await follow("What was NVDA’s outlook for next quarter?", questions.length, previous)).answer, expected);
    assert.deepEqual((await follow(followUp, questions.length + 1, claimed.id)).answer, expected);
  }
});

test("the model-off API evidence contains the exact forward range, assumption and SEC receipt", async t => {
  const loadFiling = (await import("../lib/research-answer-sec.ts")).getIssuerEarningsEvidence;
  const model = process.env.TIC_RESEARCH_ANSWER_SYNTHESIS, priorFetch = globalThis.fetch;
  const { followUp: question, asOf, publishedAt, url } = researchOutlookParity;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  delete process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
  t.after(() => {
    if (model === undefined) delete process.env.TIC_RESEARCH_ANSWER_SYNTHESIS;
    else process.env.TIC_RESEARCH_ANSWER_SYNTHESIS = model;
    globalThis.fetch = priorFetch;
    delete globalThis.snapshotMocks;
  });
  const sentence = "Revenue is expected to be between $120 billion and $130 billion for the following quarter.";
  const accession = "0001045810-26-000088";
  const recent = { form: ["8-K"], reportDate: ["2026-11-17"], acceptanceDateTime: [publishedAt], accessionNumber: [accession], items: ["2.02,9.01"] };
  globalThis.fetch = async raw => {
    const ref = String(raw);
    if (ref === "https://data.sec.gov/submissions/CIK0001045810.json") return Response.json({ cik: 1045810, filings: { recent } });
    if (ref === url.replace("exhibit.htm", accession + "-index.htm")) return new Response("<h1>Form 8-K</h1><p>SEC Accession No. " + accession +
      "</p><p>Item 2.02: Results of Operations and Financial Condition</p><p>CIK: 0001045810</p><table><tr><td>2</td><td>Earnings exhibit</td><td><a href='exhibit.htm'>file</a></td><td>EX-99.1</td><td>900</td></tr></table>");
    if (ref === url) return new Response("<h1>Example reports Third Quarter Fiscal 2027 results</h1><p>Example today reported revenue for the third quarter ended October 25, 2026, of $115.8 billion, up 20% from the previous quarter.</p><p>" +
      "Historical statement context. ".repeat(115) + "</p><h2>Outlook</h2><p>The outlook includes an additional week. " + sentence + "</p>");
    assert.fail("Unmocked URL: " + ref);
  };
  globalThis.snapshotMocks = {
    sec: async () => ({ cik: "0001045810", financials: { quarterly: [] } }),
    filingEvidence: loadFiling,
    feeds: { succeeded: 1, failed: 0, items: [{ url, title: "Headline copy of the release", snippet: "Unverified headline", publisher: "Discovery", publishedAt: asOf, via: "Public feeds" }] },
    synthesize: () => assert.fail("model must stay off"),
  };
  const result = await runCompanySnapshot("NVDA", { question, priorContext: {
    question: "What changed for NVDA after its latest earnings?", answer: [],
  } });
  assert.equal(result.answer.status, "answered");
  assert.deepEqual(result.answer.sections[0].sourceUrls, [url]);
  assert.match(result.answer.sections[0].text, /Q4 FY2027 revenue of \$120B to \$130B, including an extra week/);
  const related = result.evidence.items.filter(item => item.url === url);
  assert.equal(related.length, 1);
  assert.equal(related[0].published_at, publishedAt);
  assert.equal(related[0].publisher, "SEC EDGAR");
  assert.ok(related[0].snippet.startsWith(sentence));
  assert.ok(related[0].snippet.includes("includes an additional week"));
  assert.ok(related[0].snippet.length <= 400);
  for (const question of researchOutlookParity.revenueFollowUps) {
    const follow = await runCompanySnapshot("NVDA", { question,
      priorContext: { question: researchOutlookParity.previousQuestion, answer: [] } });
    assert.deepEqual(follow.answer, result.answer, question);
    assert.deepEqual(follow.evidence.items.filter(item => item.url === url), related, question);
  }
  for (const unsupportedQuestion of ["What was management’s EPS guidance for next quarter?", "What was AMD’s outlook for next quarter?",
    "What about next quarter?", "What about next quarter’s EPS guidance?", "What about EPS guidance for next quarter?",
    "What is next quarter’s EPS guidance?", "What about AMD’s revenue guidance for next quarter?",
    "What is next quarter’s revenue guidance for a sandbox portfolio?"]) {
    const unavailable = await runCompanySnapshot("NVDA", { question: unsupportedQuestion });
    assert.equal(unavailable.answer.status, "unavailable");
    assert.ok(unavailable.evidence.items.find(item => item.url === url).snippet.startsWith("Example reports"), unsupportedQuestion);
  }
  const historical = await runCompanySnapshot("NVDA", { question: "What about revenue guidance for next quarter as of November 10?" });
  assert.deepEqual(historical.answer, researchOutlookParity.unavailable);
  assert.ok(historical.evidence.items.every(item => !item.snippet.includes(sentence)), "an unsupported date never promotes the latest outlook passage");
});
