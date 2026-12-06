import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("API Explorer controls and supporting copy meet the developer readability floor", async () => {
  const [css, page, explorer] = await Promise.all([
    readFile(new URL("../app/developers/console/explorer-polish.css", import.meta.url), "utf8"),
    readFile(new URL("../app/developers/console/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/developers/console/explorer.tsx", import.meta.url), "utf8"),
  ]);

  assert.ok(page.indexOf('import "./explorer-polish.css"') > page.indexOf('import "./console-premium.css"'));
  assert.match(css, /\.tic-console \.tic-code-tabs button\{[^}]*min-height:44px[^}]*font-size:12px/);
  assert.match(css, /\.tic-console \.tic-code-example \.tic-panel-head button,\.tic-console \.tic-history-clear,\.tic-console \.tic-explorer-history-list button\{min-height:44px[^}]*font-size:12px/);
  assert.match(css, /\.tic-console \.tic-explorer-output pre,\.tic-console \.tic-code-example pre\{font-size:12px\}/);
  assert.match(css, /\.tic-console \.tic-explorer-route small,[\s\S]*\.tic-console \.tic-explorer-reference dd\{font-size:12px\}/);
  assert.match(explorer, /aria-label="Choose code language"/);
  assert.match(explorer, /aria-label="JSON response"/);
});
