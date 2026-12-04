import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { resolveResearchEntry } from "../lib/research-entry.ts";

test("the research entry opens the existing simple research workspace", async () => {
  const page = await readFile(new URL("../app/research/page.tsx", import.meta.url), "utf8");
  const entry = resolveResearchEntry({});

  assert.deepEqual(entry, { kind: "workspace", ticker: null, question: "" });
  assert.match(page, /<ResearchWorkspace/);
  assert.match(page, /resolveResearchEntry\(await searchParams\)/);
});

test("supported company links preselect the company and keep a plain question", () => {
  assert.deepEqual(resolveResearchEntry({ symbol: "RNVDAUSDT" }), {
    kind: "workspace",
    ticker: "NVDA",
    question: "What changed in the latest company news?",
  });
  assert.deepEqual(resolveResearchEntry({ symbol: "aapl", question: "  Why did it move?  " }), {
    kind: "workspace",
    ticker: "AAPL",
    question: "Why did it move?",
  });
});

test("unsupported markets keep the existing full research route and encoded question", () => {
  const symbol = "NVDA & AI/云";
  const entry = resolveResearchEntry({ symbol });
  assert.equal(entry.kind, "redirect");
  if (entry.kind !== "redirect") return;

  const destination = new URL(entry.location, "https://tidelight.app");
  assert.equal(destination.origin, "https://tidelight.app");
  assert.equal(destination.pathname, "/flow");
  assert.deepEqual([...destination.searchParams], [["q", symbol]]);
});

test("question query values are bounded before the research form renders", () => {
  const question = ` ${"x".repeat(800)} `;
  const entry = resolveResearchEntry({ question });
  assert.equal(entry.kind, "workspace");
  if (entry.kind !== "workspace") return;
  assert.equal(entry.question.length, 500);
});
