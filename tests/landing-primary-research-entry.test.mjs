import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("the landing page's primary action opens Simple research with the question ready", async () => {
  const source = await readFile(new URL("../app/ui/landing-lead.tsx", import.meta.url), "utf8");

  assert.match(source, /const researchHref = `\/research\?question=\$\{encodeURIComponent\(earningsQuestion\[language\]\)\}`;/);
  assert.match(source, /<Link className=\{styles\.primary\} href=\{researchHref\}>/);
  assert.doesNotMatch(source, /<Link className=\{styles\.preview\}/);
  assert.doesNotMatch(source, /href=\{`\/flow\?question=\$\{encodeURIComponent\(earningsQuestion\[language\]\)\}`\}/);
});

test("the home example links to a published NVIDIA replay and exposes its quote limitation", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const [lead, judge] = await Promise.all([read("../app/ui/landing-lead.tsx"), read("../app/judge/page.tsx")]);
  const replay = lead.match(/href="\/replay\/([a-f0-9-]+)"/)?.[1];
  assert.ok(replay);
  const record = judge.split("\n").find(line => line.includes(replay));
  assert.match(record, /symbol: "NVDA".*quote stale/);
  assert.match(lead, /quote was stale/);
  assert.match(lead, /href="\/guide"/);
});
