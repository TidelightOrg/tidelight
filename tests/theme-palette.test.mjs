import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Light and Dark palettes support automatic and device preferences", async () => {
  const provider = await readFile(new URL("../app/ui/theme-provider.tsx", import.meta.url), "utf8");
  const layout = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(provider, /export type Theme = "dark" \| "white"/);
  assert.match(provider, /const DEFAULT_THEME: Theme = "dark"/);
  assert.match(provider, /id: "dark", name: "Dark"/);
  assert.match(provider, /id: "white", name: "White"/);
  assert.match(provider, /id: "auto", label: "Automatic"/);
  assert.match(provider, /id: "device", label: "Device"/);
  assert.ok(provider.includes('icon: "sun"'));
  assert.ok(provider.includes('icon: "device"'));
  assert.ok(provider.includes('icon: "moon"'));
  assert.match(provider, /value === "white" \|\| value === "dark"/);
  assert.ok(layout.includes("themeMode === \"manual\" && validTheme(savedTheme)"));
  assert.match(css, /\.theme-picker\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /:root\[data-theme="white"\]\{color-scheme:light/);
  assert.match(css, /:root\[data-theme="dark"\]\{color-scheme:dark/);
});

test("P&L cards only expose and render Dark and White palettes", async () => {
  const card = await readFile(new URL("../app/ui/pnl-share-card.tsx", import.meta.url), "utf8");
  assert.match(card, /\{ id: "dark", label: "Dark" \}/);
  assert.match(card, /\{ id: "white", label: "White" \}/);
  assert.match(card, /const \[theme, setTheme\] = useState<Theme>\("dark"\)/);
  assert.doesNotMatch(card, /^  (?:daylight|night|blue): \{/m);
});

test("public research replays render in the White and Dark palettes", async () => {
  const replay = await readFile(new URL("../app/replay/[token]/shared-replay.css", import.meta.url), "utf8");
  assert.match(replay, /:root\[data-theme="white"\] \.shared-replay-page\{background:#fff/);
  assert.match(replay, /:root\[data-theme="dark"\] \.shared-replay-page\{background:#090a0c/);
});

test("package secondary actions retain readable contrast in White theme", async () => {
  const css = await readFile(new URL("../app/developers/packages/package-clarity.css", import.meta.url), "utf8");
  assert.match(css, /:root\[data-theme="white"\] \.tic-packages-page a\.tic-button:not\(\.tic-primary\)/);
  assert.match(css, /background-color: #fff !important;/);
  assert.match(css, /color: #17221e !important;/);
  assert.match(css, /border-color: #dfe5e2 !important;/);
});

test("package lifecycle walkthrough stays readable and touch-sized", async () => {
  const css = await readFile(new URL("../app/developers/packages/package-clarity.css", import.meta.url), "utf8");
  const controls = css.match(/\.tic-packages-page \.tic-package-lifecycle-controls button\s*\{([^}]*)\}/s);
  const code = css.match(/\.tic-packages-page \.tic-package-lifecycle-code pre\s*\{([^}]*)\}/s);
  assert.ok(controls);
  assert.match(controls[1], /min-height:\s*44px/);
  assert.ok(code);
  assert.match(code[1], /font-size:\s*12px/);
  assert.match(code[1], /line-height:\s*1\.7/);
  assert.match(css, /\.tic-package-lifecycle-fields > span, \.tic-package-lifecycle-controls > span\) \{\s*font-size: max\(var\(--tic-meta\), \.75rem\);/);
  assert.match(css, /\.tic-package-lifecycle-copy > p,\s*\.tic-packages-page \.tic-package-lifecycle-note \{\s*font-size: var\(--tic-secondary\);/);
});

test("developer usage period buttons remain readable and touch-sized", async () => {
  const css = await readFile(new URL("../app/developers/console/console-premium.css", import.meta.url), "utf8");
  assert.match(css, /\.tic-usage-range button\{[^}]*min-width:64px[^}]*min-height:44px[^}]*font:12px var\(--font\)/);
});
