import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("the landing page's primary example opens Simple research with the question ready", async () => {
  const source = await readFile(new URL("../app/ui/landing-lead.tsx", import.meta.url), "utf8");

  assert.equal((source.match(/href=\{`\/research\?question=\$\{encodeURIComponent\(earningsQuestion\[language\]\)\}`\}/g) ?? []).length, 2);
  assert.doesNotMatch(source, /href=\{`\/flow\?question=\$\{encodeURIComponent\(earningsQuestion\[language\]\)\}`\}/);
});
