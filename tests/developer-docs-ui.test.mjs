import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("developer documentation keeps copy, navigation, and mobile text readable", async () => {
  const [css, platform, page] = await Promise.all([
    readFile(new URL("../app/developers/docs/docs-premium.css", import.meta.url), "utf8"),
    readFile(new URL("../app/developers/platform-polish.css", import.meta.url), "utf8"),
    readFile(new URL("../app/developers/docs/page.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(css, /\.tic-docs \.tic-code-toolbar\{min-height:44px\}/);
  assert.match(css, /\.tic-docs \.tic-code-copy\{min-height:44px;font-size:12px\}/);
  assert.match(css, /\.tic-docs \.tic-doc-layout table\{font-size:13px\}/);
  assert.match(css, /\.tic-docs \.tic-doc-layout table th\{font-size:12px\}/);
  assert.match(css, /@media\(max-width:800px\)\{\s*\.tic-docs \.tic-doc-layout aside a\{min-height:44px;font-size:13px\}/);
  assert.match(css, /@media\(max-width:600px\)\{\s*\.tic-docs \.tic-doc-layout article>p\{font-size:15px\}/);
  assert.match(platform, /\.tic-doc-layout pre\{[^}]*font-size:10px!important/);
  const lastMobileRules = css.slice(css.lastIndexOf("@media(max-width:600px)"));
  assert.match(lastMobileRules, /\.tic-docs \.tic-code-card pre\{font-size:12px!important\}/);
  assert.ok(page.indexOf('import "../platform-polish.css"') < page.indexOf('import "./docs-premium.css"'));
});
