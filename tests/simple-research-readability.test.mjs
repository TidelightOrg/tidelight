import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("Simple research uses readable type and touch-sized controls without restyling Full", async () => {
  const css = await readFile(new URL("../app/readability-polish.css", import.meta.url), "utf8");
  const simpleRulesStart = css.indexOf(".mini-research-hero .hero-description");
  assert.notEqual(simpleRulesStart, -1, "Simple research rules should exist in the shared polish stylesheet");
  const simpleRules = css.slice(simpleRulesStart);

  assert.match(simpleRules, /\.mini-research-hero \.hero-description\s*\{[^}]*font-size:\s*16px/s);
  assert.match(simpleRules, /\.mini-research-dialog \.brief-intro,[\s\S]*?font-size:\s*15px/);
  assert.match(simpleRules, /\.mini-research-dialog \.evidence-status-note,[\s\S]*?font:\s*14px\/1\.65 var\(--font\)/);
  assert.match(simpleRules, /\.mini-research-dialog \.source-starter-use\s*\{[^}]*min-height:\s*48px/s);
  assert.match(simpleRules, /\.mini-research-dialog \.brief-bottom button\s*\{[^}]*min-height:\s*44px/s);
  assert.doesNotMatch(simpleRules, /(?:^|\n)\.brief-dialog\s*\{/);
});
