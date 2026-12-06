import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("desktop market search and filters keep readable sizing at medium widths", async () => {
  const [css, layout] = await Promise.all([
    readFile(new URL("../app/product-design-polish.css", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
  ]);

  assert.ok(layout.indexOf('import "./product-design-polish.css"') > layout.indexOf('import "./mobile-polish.css"'));
  assert.match(css, /@media \(min-width: 781px\) \{[\s\S]*?\.app-shell \.universe-search \{[^}]*height: 44px[^}]*min-height: 44px/);
  assert.match(css, /\.app-shell \.universe-search input \{[^}]*font-size: 13px/);
  assert.match(css, /\.app-shell \.universe-filters button \{[^}]*min-height: 40px[^}]*font-size: 12px/);
  assert.match(css, /@media \(min-width: 781px\) and \(max-width: 929px\) \{[\s\S]*?\.app-shell \.universe-controls \{[^}]*flex-direction: column/);
});
