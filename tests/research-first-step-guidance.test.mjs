import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("an empty Simple or Full submission names the next action and returns focus to the question", async () => {
  const [workspace, translations] = await Promise.all([
    readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/i18n/zh-CN.json", import.meta.url), "utf8").then(JSON.parse),
  ]);

  assert.match(workspace, /if \(!cleaned\) \{\s*setError\(translate\("Add a research question above to continue\."\)\);\s*questionInput\.current\?\.focus\(\);\s*return;/);
  assert.match(workspace, /<textarea id="research-question" ref=\{questionInput\}/);
  assert.match(workspace, /aria-describedby=\{error && !briefQuestion \? "research-question-error" : undefined\}/);
  assert.match(workspace, /aria-invalid=\{Boolean\(error && !briefQuestion\)\}/);
  assert.match(workspace, /<p id="research-question-error" className="form-error" role="alert">/);
  assert.match(workspace, /!question\.trim\(\) \? translate\("Enter a research question"\) : mode === "mini" \? translate\("Choose a source to read"\) : translate\("Analyze"\)/);
  assert.equal(typeof translations["Enter a research question"], "string");
  assert.equal(typeof translations["Add a research question above to continue."], "string");
});

test("the example and multiline keyboard flow still open source selection without submitting a query", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");

  assert.match(workspace, /event\.key === "Enter" && !event\.shiftKey && !event\.nativeEvent\.isComposing/);
  assert.match(workspace, /event\.currentTarget\.form\?\.requestSubmit\(\)/);
  assert.match(workspace, /onClick=\{\(\) => \{ setQuestion\(suggestion\); openBrief\(suggestion\); \}\}/);
  assert.match(workspace, /const sourceStarters = getResearchSourceStarters\(briefQuestion \|\| question, company\)/);
});
