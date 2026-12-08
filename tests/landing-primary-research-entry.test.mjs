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
