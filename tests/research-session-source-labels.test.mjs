import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getVenueMarketSessionCalendar, labelVenueSessionSources } from "../lib/venue-market-sessions.ts";

test("official Nasdaq session sources have distinct descriptive labels and preserve their exact URLs", () => {
  const calendar = getVenueMarketSessionCalendar("XNAS");
  assert.ok(calendar);
  const links = labelVenueSessionSources(calendar.sourceUrls);

  assert.deepEqual(links.map(({ url }) => url), [
    "https://www.nasdaq.com/market-activity/stock-market-holiday-schedule",
    "https://www.nasdaq.com/holiday-trading-hours",
    "https://www.nasdaq.com/docs/2027-trading-calendar",
    "https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-77",
    "https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-79",
    "https://listingcenter.nasdaq.com/rulebook/nasdaq/rules/nasdaq-equity-1",
  ]);
  assert.deepEqual(links.map(({ label }) => label), [
    "Nasdaq Trading Schedule",
    "Nasdaq U.S. Holiday & Trading Hours",
    "Nasdaq 2027 Trading Calendar",
    "Nasdaq 23/5 Launch Alert",
    "Nasdaq Christmas 2026 Equity Hours Alert",
    "Nasdaq Equity 1 Trading Hours Rule",
  ]);
  assert.equal(new Set(links.map(({ accessibleName }) => accessibleName)).size, links.length);
  assert.ok(links.every(({ accessibleName, label }) => accessibleName === `${label}, opens in a new tab`));
});

test("unknown sources use distinct neutral link names without exposing their URLs as text", () => {
  const urls = ["https://feeds.example/private-calendar", "https://calendar.example/extra-hours"];
  const links = labelVenueSessionSources(urls);
  assert.deepEqual(links.map(({ url }) => url), urls);
  assert.deepEqual(links.map(({ label }) => label), [
    "Additional venue-session source 1",
    "Additional venue-session source 2",
  ]);
  assert.equal(new Set(links.map(({ accessibleName }) => accessibleName)).size, 2);
  assert.ok(links.every(({ accessibleName, label }) => accessibleName === `${label}, opens in a new tab`));
  assert.ok(links.every(({ label }) => !urls.some((url) => label.includes(url))));
});

test("the Company context renders descriptive source links with a visible keyboard focus", async () => {
  const read = path => readFile(new URL(path, import.meta.url), "utf8");
  const [component, styles] = await Promise.all([
    read("../app/ui/research-instrument-context.tsx"),
    read("../app/ui/research-instrument-context.module.css"),
  ]);
  assert.match(component, /labelVenueSessionSources\(context\.provenance\.calendar\?\.sourceUrls \?\? \[\]\)/);
  assert.match(component, /href=\{source\.url\}[^>]*aria-label=\{source\.accessibleName\}/);
  assert.doesNotMatch(component, /new URL\(url\)\.hostname/);
  assert.match(styles, /\.sources a:focus-visible\s*\{[^}]*outline:[^}]*var\(--mint-2/);
  assert.match(styles, /\.sources a\s*\{[^}]*color:\s*var\(--mint-2/);
  assert.match(styles, /\.sources a\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(styles, /var\(--accent/);
});

test("Futures context distinguishes calendar links and keeps Bitget availability separate", async () => {
  const read = path => readFile(new URL(path, import.meta.url), "utf8");
  const [component, styles] = await Promise.all([
    read("../app/ui/discovered-perpetual-context.tsx"),
    read("../app/ui/discovered-perpetual-context.module.css"),
  ]);
  assert.match(component, /labelVenueSessionSources\(session\?\.provenance\.calendar\?\.sourceUrls \?\? \[\]\)/);
  assert.match(component, /href=\{source\.url\}[^>]*aria-label=\{source\.accessibleName\}/);
  assert.match(styles, /\.sources a:focus-visible\s*\{[^}]*outline:[^}]*var\(--mint-2/);
  assert.match(styles, /\.sources a\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(component, /does not define Bitget perpetual availability/);
  assert.doesNotMatch(component, /new URL\(url\)\.hostname/);
});
