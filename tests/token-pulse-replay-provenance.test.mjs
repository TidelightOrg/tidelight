import test from "node:test";
import assert from "node:assert/strict";
import { tokenPulseReplayProvenance } from "../lib/token-pulse-replay-provenance.ts";

const article = { title: "NVIDIA title", url: "https://news.example/title", publisher: "Publisher", publishedAt: null, channel: "News" };
const official = { title: "Official filing", url: "https://www.sec.gov/Archives/official.htm", publisher: "SEC EDGAR", publishedAt: "2026-12-18T00:00:00Z", channel: "Official", snippet: "RAW_PASSAGE" };

test("verified identity and allowed provenance labels survive without raw passage or URL change", () => {
  const value = tokenPulseReplayProvenance("rNVDA", [official, article], { issuer: "NVIDIA Corp" });
  assert.equal(value.issuer, "NVIDIA Corp");
  assert.deepEqual(value.sources.map(source => [source.url,source.via]), [[official.url,"Official source"],[article.url,"Public feeds"]]);
  assert.doesNotMatch(JSON.stringify(value), /RAW_PASSAGE/);
});
test("no issuer or official source is asserted for an unverified discovery result", () => {
  const value = tokenPulseReplayProvenance("NVDA", [official, article, {...article,channel:"Community"}]);
  assert.equal(value.issuer, "NVDA");
  assert.deepEqual(value.sources.map(source => source.via), ["Public feeds","Public feeds","Public feeds"]);
});
