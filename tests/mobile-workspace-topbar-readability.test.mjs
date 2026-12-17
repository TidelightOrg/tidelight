import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("mobile workspace controls stay readable and fit narrow screens", async () => {
  const [css, layout, shell, theme] = await Promise.all([
    readFile(new URL("../app/product-design-polish.css", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/workspace-shell.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/theme-provider.tsx", import.meta.url), "utf8"),
  ]);
  const topbarRules = css.slice(
    css.indexOf("@media (max-width: 780px)"),
    css.indexOf(':root[data-theme="dark"] .workspace-label'),
  );

  assert.ok(layout.indexOf('import "./product-design-polish.css"') > layout.indexOf('import "./mobile-polish.css"'));
  assert.match(topbarRules, /\.mobile-utility-controls\s*\{[^}]*max-width:\s*none !important[^}]*min-width:\s*max-content !important/s);
  assert.match(topbarRules, /\.mobile-utility > b\s*\{[^}]*font-size:\s*12px !important[^}]*letter-spacing:\s*0 !important/s);
  assert.match(topbarRules, /\.experience-switch button\s*\{[^}]*min-width:\s*44px !important[^}]*min-height:\s*44px !important[^}]*font-size:\s*12px !important/s);
  assert.match(topbarRules, /\.theme-quick-option\s*\{[^}]*width:\s*44px !important[^}]*height:\s*44px !important/s);
  assert.match(topbarRules, /\.top-signin\s*\{[^}]*min-height:\s*44px !important[^}]*font-size:\s*12px !important/s);
  assert.match(topbarRules, /@media \(max-width: 375px\)[\s\S]*?\.mobile-utility > b\s*\{[^}]*display:\s*none !important/s);
  assert.match(topbarRules, /\.mobile-menu-toggle\s*\{[^}]*width: 44px !important[^}]*height: 44px !important/);
  assert.match(shell, /className="mobile-theme"><ThemeQuickSwitch/);
  assert.match(shell, /aria-label=\{mobileMenuOpen \? "Close workspace navigation" : "Open workspace navigation"\}/);
  assert.match(theme, /aria-label=\{option\.label\} aria-pressed=\{option\.selected\}/);
  assert.match(theme, /aria-label=\{translate\("Simple workspace view"\)\}/);
});

test("workspace switch contrast follows the active theme and desktop controls leave space for the breadcrumb", async () => {
  const css = await readFile(new URL("../app/product-design-polish.css", import.meta.url), "utf8");
  const header = css.slice(0, css.indexOf("@media (max-width: 780px)"));
  assert.match(header, /\.topbar \.experience-switch button\[aria-pressed="false"\]\s*\{[^}]*color:\s*var\(--text-secondary\)/);
  assert.match(header, /\.top-actions :is\(\.experience-switch button, \.top-signin\)[^{]*\.breadcrumb\s*\{[^}]*font-size:\s*12px/);
  assert.match(header, /\.top-actions \.theme-quick-option\s*\{[^}]*width:\s*28px[^}]*height:\s*28px/);
  assert.match(header, /\.top-actions \.top-signin\s*\{[^}]*white-space:\s*nowrap/);
  const narrow = header.slice(header.indexOf("@media (min-width: 781px)"));
  assert.match(narrow, /\.top-actions\s*\{[^}]*flex:\s*none/);
  assert.match(narrow, /\.breadcrumb b\s*\{[^}]*overflow-wrap:\s*anywhere/);
});
