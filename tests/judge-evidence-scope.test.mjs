import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const judgePage = await readFile(new URL("../app/judge/page.tsx", import.meta.url), "utf8");

test("Judge Mode labels the old route capture as historical availability evidence", () => {
  assert.match(judgePage, /HISTORICAL ROUTE CHECK · 24 OCT 2026/);
  assert.match(judgePage, /Historical HTTP responses only/);
  assert.match(judgePage, /NOT A JOURNEY TEST/);
  assert.match(judgePage, /did not verify page rendering, source retrieval, evidence quality, AI synthesis, sign-in, or paper actions/);
  assert.doesNotMatch(judgePage, /Seven public routes returned HTTP 200/);
  assert.doesNotMatch(judgePage, /7 \/ 7 PASS/);
});

test("Judge entry distinguishes the editable Full question from public replay navigation", () => {
  const entry = judgePage.slice(judgePage.indexOf('<div className="judge-entry">'), judgePage.indexOf('<aside className="judge-hero-card"'));
  assert.match(entry, /Full view required · No sign-in[\s\S]*aria-describedby="judge-full-note"/);
  const href = entry.match(/href="(\/flow\?[^"]+)"/)?.[1];
  assert.ok(href);
  const { searchParams } = new URL(href, "https://tidelight.app");
  assert.equal(searchParams.get("demo"), "1");
  assert.equal(searchParams.get("question"), "Should I review rNVDA, the tokenized exposure to Nvidia, after an after-hours earnings event?");
  assert.match(entry, /href="#research-title"/);
  assert.match(judgePage, /id="research-title" tabIndex=\{-1\}/);
  assert.match(entry, /href="\/evidence"/);
  assert.doesNotMatch(entry, /onClick|setExperienceMode|localStorage|<form/);
});
