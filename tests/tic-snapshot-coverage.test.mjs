import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { researchAnswerParity, researchOutlookParity } from "./fixtures/research-answer-parity.mjs";
import { readFile } from "node:fs/promises";
import YAML from "yaml";
import { makeResearchAnswer } from "../lib/research-answer.ts";

const mockedModules = {
  "server-only": "",
  "@/lib/bitget-market": "export const STOCK_PERP_UNIVERSE = ['NVDAUSDT']; export async function getBitgetMarketUniverse() { return globalThis.snapshotMocks?.market ? globalThis.snapshotMocks.market() : {assets:[]}; } export async function getBitgetStockPerp() { return globalThis.snapshotMocks?.perpetual ? globalThis.snapshotMocks.perpetual() : null; } export function getIssuerName(ticker) { return ticker; }",
  "@/lib/agent-flow-sources": "export async function gatherIssuerEvidenceWithCoverage() { return globalThis.snapshotMocks?.feeds ?? { items: [], succeeded: 0, failed: 0 }; }",
  "@/lib/agentkey-flow-sources": "export function agentKeyIssuerEvidence() { throw Error('custom research must not invoke AgentKey'); }",
  "@/lib/research-answer-server": "export const synthesizeResearch = (...args) => globalThis.snapshotMocks.synthesize(...args);",
  "@/lib/research-answer-sec": "export const getIssuerEarningsEvidence = (...args) => globalThis.snapshotMocks.filingEvidence(...args);",
  "@/lib/sec-fundamentals": "export const getSecCompanyResearch = (...args) => globalThis.snapshotMocks.sec(...args); export const getSecCompanyIdentity = async () => null;",
  "@/lib/agent-flow-policy": "export const buildFlowInstrumentDefinitions = () => []; export const isTokenizedMarketQuestion = () => false;",
  "@/lib/instrument-identity": "export function canonicalKindForMarketAsset() {}",
};
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (["@/lib/research-answer", "@/lib/research-answer-filing"].includes(specifier)) return { url: new URL(`../lib/${specifier.split("/").at(-1)}.ts`, import.meta.url).href, shortCircuit: true };
  if (Object.hasOwn(mockedModules, specifier)) return { url: `data:text/javascript,${encodeURIComponent(mockedModules[specifier])}`, shortCircuit: true };
  return nextResolve(specifier, context);
} });
const { buildCompanySnapshot, runCompanySnapshot } = await import("../lib/tic/research-snapshot.ts");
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
