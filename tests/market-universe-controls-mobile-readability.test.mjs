import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("mobile market search and filters use readable, touch-sized controls", async () => {
  const css = await readFile(new URL("../app/mobile-polish.css", import.meta.url), "utf8");

  assert.match(css, /\.app-shell \.universe-search \{[^}]*height: 44px !important[^}]*min-height: 44px !important/);
  assert.match(css, /\.app-shell \.universe-search input \{[^}]*min-height: 44px[^}]*font-size: 16px !important/);
  assert.match(css, /\.app-shell \.universe-filters \{[^}]*flex-wrap: wrap[^}]*overflow: visible/);
  assert.match(css, /\.app-shell \.universe-filters button \{[^}]*min-height: 44px !important[^}]*font-size: 12px !important/);
  assert.match(css, /@media \(max-width: 780px\) \{[\s\S]*?\.app-shell \.universe-filters button/);
});
