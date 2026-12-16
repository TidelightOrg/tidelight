import test from "node:test";
import assert from "node:assert/strict";
import { explicitTradeResearch, expandResearchCitations, makeResearchAnswer, packResearchSources } from "../lib/research-answer.ts";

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
