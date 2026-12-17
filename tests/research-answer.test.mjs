import test from "node:test";
import assert from "node:assert/strict";
import { explicitTradeResearch, expandResearchCitations, makeResearchAnswer, packResearchSources, restorePublicSynthesisEvidence } from "../lib/research-answer.ts";

const official = { title: "Quarterly report", url: "https://www.sec.gov/report", snippet: "Company-reported revenue.", publisher: "SEC", publishedAt: "2026-12-09", via: "Official source" };
const next = { ...official, url: "https://example.org/earnings", via: "Public feeds", title: "Earnings and customer risks", snippet: "e".repeat(900) };
const question = "What changed after latest earnings, and which risks could alter the view?";

test("evidence pack reserves room for official sources and trims noisy passages", () => {
  const feed = Array.from({ length: 20 }, (_, index) => ({ ...next, url: `https://example.org/topic/${index}`, title: "Unrelated quote updates" }));
  const packed = packResearchSources([...feed, next, official], question);
  assert.equal(packed.length, 10);
  assert.equal(packed[0].source, official);
  assert.equal(packed[1].source, next);
  assert.equal(packed[1].context.excerpt.length, 520);
  assert.doesNotMatch(JSON.stringify(packed[0].context), /https:\/\//);
});

test("provider citations are scoped to the right company and cannot invent URLs", () => {
  const asset = { ticker: "NVDA", sourceIds: ["S1", "S99", "https://invented.example"], citedUrls: ["https://invented.example"], supportingEvidence: [{ text: "Headline from other company", sourceIds: ["S2"] }] };
  const result = expandResearchCitations({ assets: [asset] }, { NVDA: packResearchSources([official], question), TSLA: [{ id: "S2", source: next }] });
  assert.deepEqual(result.assets[0].citedUrls, [official.url]);
  assert.deepEqual(result.assets[0].supportingEvidence[0].citedUrls, []);
});

test("answer contract separates substantiated partial text from the no-answer state", () => {
  assert.equal(makeResearchAnswer([], 1).status, "unavailable");
  const row = { ticker: "NVDA", text: "Revenue rose", sourceUrls: [official.url], status: "answered" };
  assert.equal(makeResearchAnswer([row], 1).status, "answered");
  assert.equal(makeResearchAnswer([row], 2).status, "partial");
  assert.equal(makeResearchAnswer([{ ...row, status: "partial" }], 1).status, "partial");
  assert.deepEqual(makeResearchAnswer([{ ...row, sourceUrls: ["javascript:alert(1)"] }], 1).sections, []);
});

test("ordinary earnings, funding and export questions do not ask for a trade", () => {
  assert.equal(explicitTradeResearch(question), false);
  assert.equal(explicitTradeResearch("How do new trade restrictions affect NVIDIA?"), false);
  assert.equal(explicitTradeResearch("Can you review a trade setup for NVDA?"), true);
});

test("synthesis keeps the primary record for a repeated document and drops malformed evidence", () => {
  const duplicate = { ...official, url: "https://WWW.SEC.GOV:443/report", title: "Later headline", via: "Public feeds", publishedAt: "2026-12-16" };
  const bad = { ...next, title: "Broken discovery link", url: "https://" };
  for (const pack of [
    [official, duplicate, bad], [bad, duplicate, official], [official, { ...duplicate, url: official.url }],
    [{ ...duplicate, via: "Issuer primary source" }, official],
  ]) {
    const result = packResearchSources(pack, question);
    assert.equal(result.length, 1);
    assert.deepEqual(result[0].source, official);
  }
});

test("only bounded, well-formed HTTPS references become citations; separate passages stay distinct", () => {
  const row = { ticker: "NVDA", text: "Revenue rose", sourceUrls: [
    "https://", "http://example.org", "https:example.org", "https://example.org/embedded whitespace",
    "https://example.org/" + "é".repeat(1_002), official.url, "https://WWW.SEC.GOV:443/report", official.url + "#footnote",
  ], status: "partial" };
  const answer = makeResearchAnswer([row], 1);
  assert.equal(answer.status, "partial");
  assert.deepEqual(answer.sections[0].sourceUrls, [official.url, official.url + "#footnote"]);
});

test("AgentKey evidence cannot displace discovery after its two reserved slots are filled", () => {
  const fallbackFeeds = Array.from({ length: 8 }, (_, index) => ({
    ...next, url: `https://example.org/feed/${index}`, title: "Other market news",
  }));
  const attachedEvidence = Array.from({ length: 6 }, (_, index) => ({
    ...next, url: `https://example.org/agent/${index}`, via: "AgentKey",
  }));
  const packed = packResearchSources([...attachedEvidence, ...fallbackFeeds, official], question);
  assert.equal(packed.length, 10);
  assert.deepEqual(packed.map(({ source }) => source), [
    official, ...fallbackFeeds.slice(0, 7), ...attachedEvidence.slice(0, 2),
  ]);
  assert.deepEqual(packResearchSources(attachedEvidence, question).map(({ source }) => source),
    attachedEvidence.slice(0, 2));
});

test("a duplicate AgentKey URL cannot hide a public discovery source", () => {
  const canonical = { ...next, url: "https://example.org/evidence" };
  const alias = { ...canonical, url: "https://EXAMPLE.ORG:443/evidence", via: "AgentKey" };
  const attached = Array.from({ length: 2 }, (_, index) => ({
    ...next, url: `https://example.org/attached/${index}`, via: "AgentKey",
  }));
  for (const sources of [
    [...attached, alias, canonical, official],
    [official, canonical, alias, ...attached],
  ]) {
    assert.deepEqual(packResearchSources(sources, question).map(({ source }) => source),
      [official, canonical, ...attached]);
  }
});

test("caller-preselected AgentKey aliases use public excerpts for synthesis without changing published links", () => {
  const publicCopy = { ...next, url: "https://example.org/collision", snippet: "Independently retrieved public evidence" };
  const agentAlias = { ...publicCopy, url: "https://EXAMPLE.ORG:443/collision", via: "AgentKey", snippet: "AgentKey excerpt" };
  const attached = Array.from({ length: 2 }, (_, i) => ({
    ...next, url: `https://example.org/attached/${i}`, via: "AgentKey",
  }));
  const notPublished = { ...next, url: "https://example.org/not-published" };
  const visible = [official, ...attached, agentAlias];
  const packed = packResearchSources(restorePublicSynthesisEvidence(visible, [publicCopy, notPublished]), question);
  assert.deepEqual(packed.map(({ source }) => source.url), [official.url, agentAlias.url, ...attached.map(source => source.url)]);
  assert.equal(packed[1].context.excerpt, publicCopy.snippet);
  assert.equal(packed[1].context.kind, "Public feeds");
  assert.equal(visible[3], agentAlias);
  assert.equal(visible[3].via, "AgentKey");
});
