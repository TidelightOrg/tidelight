import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";
import YAML from "yaml";

const mockedModules = {
  "server-only": "",
  "@/lib/bitget-market": "export const STOCK_PERP_UNIVERSE = ['NVDAUSDT']; export function getBitgetMarketUniverse() {} export function getBitgetStockPerp() {} export function getIssuerName(ticker) { return ticker; }",
  "@/lib/agent-flow-sources": "export function gatherIssuerEvidenceWithCoverage() {}",
  "@/lib/agentkey-flow-sources": "export function agentKeyIssuerEvidence() {}",
  "@/lib/research-answer": "export const makeResearchAnswer = (...args) => globalThis.snapshotMocks.answer(...args);",
  "@/lib/research-answer-server": "export const synthesizeResearch = (...args) => globalThis.snapshotMocks.synthesize(...args);",
  "@/lib/research-answer-filing": "export const filingAnswer = (...args) => globalThis.snapshotMocks.filingAnswer(...args);",
  "@/lib/research-answer-sec": "export const getResearchFilingEvidence = (...args) => globalThis.snapshotMocks.filingEvidence(...args);",
  "@/lib/sec-fundamentals": "export const getSecCompanyResearch = (...args) => globalThis.snapshotMocks.sec(...args);",
  "@/lib/agent-flow-policy": "export const buildFlowInstrumentDefinitions = () => []; export const isTokenizedMarketQuestion = () => false;",
  "@/lib/instrument-identity": "export function canonicalKindForMarketAsset() {}",
};
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (Object.hasOwn(mockedModules, specifier)) return { url: `data:text/javascript,${encodeURIComponent(mockedModules[specifier])}`, shortCircuit: true };
  return nextResolve(specifier, context);
} });
const { buildCompanySnapshot } = await import("../lib/tic/research-snapshot.ts");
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
