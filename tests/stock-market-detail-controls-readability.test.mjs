import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("stock detail controls and supporting market data remain readable on phones", async () => {
  const [css, sessionCss, shareCss, layout] = await Promise.all([
    readFile(new URL("../app/stock-market.css", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/market-session-indicator.module.css", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/chart-share-button.module.css", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
  ]);

  assert.ok(layout.indexOf('import "./stock-market.css"') > layout.indexOf('import "./globals.css"'));
  assert.match(css, /\.stock-workspace \.stock-stat span\{font-size:9px\}/);
  assert.match(css, /\.stock-workspace \.stock-market-state small\{font-size:9px\}/);
  assert.match(css, /\.stock-workspace \.stock-tabs button\{min-height:40px;font-size:11px\}/);
  assert.match(css, /@media\(max-width:780px\)\{[\s\S]*?\.stock-workspace \.stock-tabs button\{min-height:44px/);
  assert.match(css, /\.stock-workspace \.asset-intervals button\{min-width:40px;min-height:40px/);
  assert.match(css, /@media\(max-width:780px\)\{[\s\S]*?\.stock-workspace \.asset-intervals button\{min-width:44px;min-height:44px/);
  assert.match(css, /@media\(max-width:430px\)\{[\s\S]*?\.stock-workspace \.stock-market-state\{flex-direction:column/);
  assert.match(css, /@media\(max-width:360px\)\{[\s\S]*?\.stock-workspace \.stock-tabs button\{padding-inline:11px\}/);
  assert.match(css, /\.stock-workspace \.stock-issuer-chip\{white-space:nowrap\}/);
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.stock-workspace \.stock-chart-panel \.asset-chart-actions\{width:100%;justify-content:flex-end\}/);
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.stock-workspace \.stock-detail-grid \.asset-facts dt\{color:var\(--muted\);font-size:11px/);
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.stock-workspace \.stock-detail-grid \.asset-facts dd\{color:var\(--text\);font-size:12px/);
  assert.match(css, /@media\(max-width:360px\)\{[\s\S]*?\.stock-workspace \.stock-detail-grid \.asset-facts>div\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /@media\(max-width:360px\)\{[\s\S]*?\.stock-workspace \.stock-detail-grid \.asset-facts dd\{text-align:left\}/);
  assert.match(css, /\.stock-workspace \.stock-market-state>details>summary\{width:100%;max-width:none\}/);
  assert.match(css, /\.stock-workspace \.session-sheet-head>button\{width:44px;height:44px\}/);
  assert.match(sessionCss, /\.summary\{[^}]*min-height:44px/);
  assert.match(sessionCss, /\.summaryCopy b\{[^}]*13px/);
  assert.match(sessionCss, /\.summaryCopy small\{[^}]*12px/);
  assert.match(sessionCss, /\.close\{display:grid;[^}]*width:44px;height:44px/);
  assert.match(shareCss, /\.button\{[^}]*width:44px;height:44px/);
});
