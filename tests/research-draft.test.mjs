import assert from "node:assert/strict";
import test from "node:test";
import { createResearchDraft, parseResearchDraft, RESEARCH_DRAFT_MAX_AGE_MS, researchResumePath } from "../lib/research-draft.ts";

const source = { title: "Company release", url: "https://example.com/release", excerpt: "Public company source" };

test("a research draft returns to its company route with bounded source details", () => {
  const now = 1_800_000_000_000;
  const draft = createResearchDraft({
    question: "What changed?",
    briefQuestion: "What changed for AAPL (Apple)?",
    company: "AAPL",
    sources: [source],
  }, now);

  assert.equal(researchResumePath("AAPL"), "/research?resume=1&symbol=AAPL");
  assert.deepEqual(parseResearchDraft(draft, now), draft);
});

test("expired, malformed, or oversized research drafts are not restored", () => {
  const now = 1_800_000_000_000;
  const draft = createResearchDraft({ question: "Question", briefQuestion: "Question for NVDA", company: "NVDA", sources: [source] }, now);

  assert.equal(parseResearchDraft(draft, now + RESEARCH_DRAFT_MAX_AGE_MS + 1), null);
  assert.equal(parseResearchDraft({ ...draft, company: "GOOG" }, now), null);
  assert.equal(parseResearchDraft({ ...draft, sources: [{ ...source, excerpt: "x".repeat(6_001) }] }, now), null);
  assert.equal(parseResearchDraft(null, now), null);
});
