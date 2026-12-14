import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { initialResearchCompany, researchCompaniesMentioned, researchQuestionCompanyIssue, resolveResearchEntry, scopeResearchQuestion } from "../lib/research-entry.ts";

test("the research entry opens the existing simple research workspace", async () => {
  const page = await readFile(new URL("../app/research/page.tsx", import.meta.url), "utf8");
  const entry = resolveResearchEntry({});

  assert.deepEqual(entry, { kind: "workspace", ticker: null, question: "" });
  assert.match(page, /<ResearchWorkspace/);
  assert.match(page, /resolveResearchEntry\(await searchParams\)/);
});

test("the Simple research button names the source-selection step and is translated", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
  const translations = JSON.parse(await readFile(new URL("../app/i18n/zh-CN.json", import.meta.url), "utf8"));

  assert.match(workspace, /!question\.trim\(\) \? translate\("Enter a research question"\) : mode === "mini" \? translate\("Choose a source to read"\) : translate\("Analyze"\)/);
  assert.match(workspace, /researchQuestionCompanyIssue\(cleaned, company\)/);
  assert.equal(typeof translations["Choose a source to read"], "string");
  assert.equal(typeof translations["Simple research covers one company at a time. Choose one company above or switch to Full view to compare companies."], "string");
  assert.equal(typeof translations["Your question mentions {mentioned} ({mentionedTicker}), but {selected} ({selectedTicker}) is selected. Choose the matching company above or edit your question."], "string");
});

test("changing the selected company clears a previous question-scope error", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");

  assert.match(workspace, /<select aria-label="Choose a company" value=\{company\} onChange=\{\(event\) => \{ setCompany\(event\.target\.value as ResearchTicker\); setError\(""\); \}\}/);
});

test("research questions detect supported company names and whole tickers", () => {
  assert.deepEqual(researchCompaniesMentioned("What did Apple announce after NVIDIA earnings?"), ["AAPL", "NVDA"]);
  assert.deepEqual(researchCompaniesMentioned("What changed for msft?"), ["MSFT"]);
  assert.deepEqual(researchCompaniesMentioned("Do pineapples affect Amazon's sales?"), ["AMZN"]);
  assert.deepEqual(researchCompaniesMentioned("How are market conditions changing?"), []);
});

test("the initial Simple company follows one unambiguous company mention", () => {
  assert.equal(initialResearchCompany("What changed for Apple?"), "AAPL");
  assert.equal(initialResearchCompany("What changed for TSLA?"), "TSLA");
  assert.equal(initialResearchCompany("Compare Apple and Tesla"), "NVDA");
  assert.equal(initialResearchCompany("What changed for Apple?", "MSFT"), "MSFT");
});

test("Simple research flags company mismatches and multi-company questions before scoping", () => {
  assert.deepEqual(researchQuestionCompanyIssue("What did Apple announce?", "NVDA"), { kind: "mismatch", ticker: "AAPL" });
  assert.deepEqual(researchQuestionCompanyIssue("Compare Tesla and NVIDIA", "TSLA"), { kind: "multiple", tickers: ["NVDA", "TSLA"] });
  assert.equal(researchQuestionCompanyIssue("What changed for NVIDIA?", "NVDA"), null);
  assert.equal(researchQuestionCompanyIssue("What changed recently?", "NVDA"), null);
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

test("repeated query keys use the first value instead of failing during rendering", () => {
  assert.deepEqual(resolveResearchEntry({ symbol: ["AAPL", "NVDA"] }), {
    kind: "workspace",
    ticker: "AAPL",
    question: "What changed in the latest company news?",
  });
  assert.deepEqual(resolveResearchEntry({ q: ["  first question  ", "second question"] }), {
    kind: "workspace",
    ticker: null,
    question: "first question",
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

test("company context stays in the research question without exceeding its limit", () => {
  assert.equal(scopeResearchQuestion("Why did the stock move?", "AAPL"), "Why did the stock move? for AAPL (Apple)");
  assert.equal(scopeResearchQuestion("x".repeat(500), "AAPL"), null);
});

test("full-view market research keeps a linked issuer in the submitted question", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /const companyContext = mode === "mini" \|\| initialCompany \?/);
  assert.match(workspace, /scopeResearchQuestion\(cleaned, company\)/);
});
