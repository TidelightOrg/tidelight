import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { createResearchDraft, parseResearchDraft, researchResumePath } from "../lib/research-draft.ts";
import { safeInternalRedirect } from "../lib/auth/safe-redirect.ts";

test("a signed-out research draft has a safe, company-scoped return route", () => {
  const now = 1_800_000_000_000;
  const draft = createResearchDraft({
    question: "Why did AAPL move?",
    briefQuestion: "Why did AAPL move? for AAPL (Apple)",
    company: "AAPL",
    sources: [{ title: "Release", url: "https://example.com/release", excerpt: "Company source text" }],
  }, now);
  const next = researchResumePath(draft.company);

  assert.deepEqual(parseResearchDraft(draft, now), draft);
  assert.equal(safeInternalRedirect(next, "https://tidelight.app"), next);
});

test("research sign-in saves and restores the draft, and Google keeps the safe return path", async () => {
  const [workspace, login, callback] = await Promise.all([
    readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/login/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/auth/callback/route.ts", import.meta.url), "utf8"),
  ]);

  assert.match(workspace, /sessionStorage\.setItem\(RESEARCH_DRAFT_STORAGE_KEY/);
  assert.match(workspace, /new URLSearchParams\(window\.location\.search\)\.get\("resume"\) !== "1"/);
  assert.match(workspace, /router\.push\(`\/login\?next=\$\{encodeURIComponent\(researchResumePath\(company\)\)\}`\)/);
  assert.match(workspace, /if \(draftSaved\) router\.push/);
  assert.match(workspace, /target="_blank" rel="noreferrer">\{translate\("Open sign-in in another tab"\)\}/);
  assert.match(login, /redirectTo: `\$\{window\.location\.origin\}\/auth\/callback\?next=\$\{encodeURIComponent\(requestedNext\(\)\)\}`/);
  assert.match(callback, /safeInternalRedirect\(url\.searchParams\.get\("next"\), url\.origin\)/);
});
