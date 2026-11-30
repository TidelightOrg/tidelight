import test from "node:test";
import assert from "node:assert/strict";
import { briefSearchFilter, briefSearchLimit, briefStatusValues, readBriefSearch } from "../lib/saved-briefs.ts";

test("saved brief search bounds Unicode input and validates status and page controls", () => {
  const before = "2026-11-29T17:00:00+00:00~33333333-3333-4333-8333-000000000001";
  assert.deepEqual(readBriefSearch("  Nvidia\t earnings  ", "progress", before), { term: "Nvidia earnings", status: "progress", before });
  assert.deepEqual(readBriefSearch(null, "queued", "invalid"), { term: "", status: "all", before: null });
  assert.equal(readBriefSearch("🌊".repeat(100), null, null).term, "🌊".repeat(briefSearchLimit));
  assert.deepEqual(briefStatusValues("progress"), ["queued", "collecting", "analyzing"]);
  assert.deepEqual(briefStatusValues("failed"), ["failed"]);
  assert.equal(briefStatusValues("all"), null);
});

test("saved brief search treats punctuation as text in the question and saved summaries", () => {
  const term = String.raw`"Nvidia" (A+B), 50% [Q3] \ market.*`;
  const filters = briefSearchFilter(term);
  const predicates = [...filters.matchAll(/([\w>\-]+)\.imatch\.("(?:\\.|[^"\\])*")/g)];
  assert.equal(predicates.length, 8);
  assert.equal(predicates.map(match => match[0]).join(","), filters);
  assert.equal(predicates[0][1], "question");
  assert.equal(predicates.at(-1)[1], "summary->assets->2->>summary");
  for (const predicate of predicates) {
    const pattern = new RegExp(JSON.parse(predicate[2]), "i");
    assert.ok(pattern.test("Before: " + term.toUpperCase() + " after."));
    assert.equal(pattern.test(term.replace("A+B", "AAAB")), false);
    assert.equal(pattern.test(term.replace("market.*", "market moves")), false);
  }
});
