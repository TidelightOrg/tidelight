import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { simpleResearchClaimLabel, simpleResearchEvidenceNote } from "../lib/research-simple-copy.ts";

test("Simple evidence notes explain unknown answers and source limits in plain language", () => {
  assert.equal(simpleResearchEvidenceNote(true), "Try a different source or make your question more specific.");
  assert.equal(simpleResearchEvidenceNote(false), "The quotes below appear in the source. Support and challenge labels are AI interpretations, not fact checks.");
});

test("Simple claim labels reuse the existing support, challenge, and context terms", () => {
  assert.equal(simpleResearchClaimLabel("supports"), "Supports");
  assert.equal(simpleResearchClaimLabel("contradicts"), "Challenges");
  assert.equal(simpleResearchClaimLabel("context"), "Context");
  assert.equal(simpleResearchClaimLabel("unexpected"), "");
});

test("Simple result hides model confidence while Full retains detailed evidence labels", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /simpleResearchClaimLabel\(item\.stance\)/);
  assert.match(workspace, /simpleResearchEvidenceNote\(brief\.answer_status === "insufficient_evidence"\)/);
  assert.match(workspace, /Math\.round\(item\.confidence \* 100\)[\s\S]*model confidence[\s\S]*QUOTE MATCHED[\s\S]*SUPPORT UNVERIFIED/);
  assert.match(workspace, /mode === "mini" \? "ANSWER UNKNOWN" : "INSUFFICIENT EVIDENCE"/);
});

test("Simple evidence language is available in Simplified Chinese", async () => {
  const translations = JSON.parse(await readFile(new URL("../app/i18n/zh-CN.json", import.meta.url), "utf8"));
  for (const key of [
    "Supports",
    "Challenges",
    "Context",
    "ANSWER UNKNOWN",
    "We could not find a quote in the source that matches this question.",
    "Try a different source or make your question more specific.",
    "The quotes below appear in the source. Support and challenge labels are AI interpretations, not fact checks.",
  ]) assert.equal(typeof translations[key], "string", `Missing Simplified Chinese entry for ${key}`);
});
