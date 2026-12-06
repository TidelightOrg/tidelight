import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("mobile market cards keep quote and instrument context readable", async () => {
  const css = await readFile(new URL("../app/mobile-polish.css", import.meta.url), "utf8");

  assert.match(css, /\.universe-status \{[^}]*font-size: 10px/);
  assert.match(css, /\.universe-source small \{[^}]*font-size: 11px/);
  assert.match(css, /\.universe-stats small \{[^}]*font-size: 11px/);
  assert.match(css, /\.universe-identity b \{[^}]*font-size: 12px/);
  assert.match(css, /\.universe-identity span \{[^}]*font-size: 11px/);
  assert.match(css, /\.universe-range small \{[^}]*font-size: 10px/);
  assert.match(css, /\.universe-card-foot \{[^}]*font-size: 11px/);
  assert.match(css, /\.universe-token-details \{[^}]*font-size: 11px/);
  assert.doesNotMatch(css, /\.universe-card-foot \{[^}]*font-size: [56]px/);
  assert.doesNotMatch(css, /\.universe-token-details \{[^}]*font-size: [56]px/);
  assert.match(css, /@media \(max-width: 560px\) \{[\s\S]*?\.universe-grid \{ grid-template-columns: 1fr !important; \}/);
});
