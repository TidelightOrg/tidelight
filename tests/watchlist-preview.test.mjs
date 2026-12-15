import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import { resolveResearchEntry } from "../lib/research-entry.ts";

const source = file => readFile(new URL("../app/" + file, import.meta.url), "utf8");
const [page, board, preview] = await Promise.all([
  source("watchlist/page.tsx"), source("ui/watchlist-board.tsx"), source("ui/watchlist-preview.tsx"),
]);

test("each public example opens a supported research company without assuming a spot pair", () => {
  const tickers = Array.from(page.matchAll(/\{ symbol: "([A-Z]+)", company_name:/g), match => match[1]).slice(0, 4);
  assert.equal(tickers.length, 4);
  for (const symbol of tickers) {
    const entry = resolveResearchEntry({ symbol });
    assert.equal(entry.kind, "workspace");
    assert.equal(entry.ticker, symbol);
  }
  assert.ok(preview.includes("/research?symbol=${encodeURIComponent(selected.symbol)}"));
  assert.ok(preview.includes('type="radio"'));
  assert.ok(preview.includes('href="/login?next=%2Fwatchlist"'));
  assert.doesNotMatch(preview, /<form|addWatchlistItem|removeWatchlistItem/);
});

test("list failures and uncertain identity stay distinct from guest examples and a private empty list", () => {
  assert.match(page, /error \? <p className="action-error" role="alert">Your watchlist couldn’t load\.[^\n]+: <WatchlistBoard/);
  assert.match(board, /if \(!authUnavailable && !signedIn\) return <WatchlistPreview/);
  assert.ok(board.includes("action={addWatchlistItem}"));
  assert.ok(board.includes("action={removeWatchlistItem.bind(null, item.id)}"));
});
