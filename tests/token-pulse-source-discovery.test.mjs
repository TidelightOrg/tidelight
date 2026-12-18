import test from "node:test";
import assert from "node:assert/strict";
import { selectTokenPulseDiscovery, parseTokenPulseCommunity } from "../lib/token-pulse-sources.ts";

const asOf = Date.parse("2026-12-18T13:00:00Z");
const at = (offset) => new Date(asOf + offset).toISOString();
const item = (url, options = {}) => ({ url, title: "NVIDIA reports results", publisher: "First publisher", publishedAt: at(-3600000), channel: "News", ...options });
const run = (items, relevant = () => true) => selectTokenPulseDiscovery(items, asOf, relevant);

test("stale, future and malformed links cannot shadow eligible same-headline sources", () => {
  const good = item("https://news.example/fresh");
  assert.deepEqual(run([
    item("https://news.example/old", { publishedAt: at(-15 * 86400000) }),
    item("https://news.example/future", { publishedAt: at(1) }),
    item("https://user:pass@news.example/bad"),
    good,
  ]).items, [good]);
});

test("same headlines from different publishers, times or items are not conflated", () => {
  const first = item("https://one.example/a");
  const second = item("https://two.example/a", { publisher: "Second publisher", publishedAt: at(-1) });
  const laterSource = item("https://one.example/b", { publishedAt: at(-2) });
  assert.deepEqual(run([first, second, laterSource]).items, [second, laterSource, first]);
});

test("ordinary canonical URL equivalents dedupe without rewriting the selected link or distinct query and anchor", () => {
  const chosen = item("https://NEWS.example:443/story?q=NVDA#earnings", { publishedAt: at(-10) });
  const duplicate = item("https://news.example/story?q=NVDA#earnings");
  const otherIssuer = item("https://news.example/story?q=AMD#earnings");
  const otherAnchor = item("https://news.example/story?q=NVDA#guidance");
  const trackerUnproven = item("https://news.example/story?q=NVDA&utm_source=x#earnings");
  assert.deepEqual(run([duplicate, chosen, otherIssuer, otherAnchor, trackerUnproven]).items,
    [chosen, otherIssuer, otherAnchor, trackerUnproven]);
});

test("byte counts, relevance, unknown dates and invalid items preserve discovery gates", () => {
  const oversize = item(`https://news.example/${"é".repeat(1000)}`);
  const malformed = item("https://news.example/bad-date", { publishedAt: "unknown" });
  const neither = item("https://news.example/irrelevant", { title: "Different issue" });
  const unknownTime = item("https://news.example/community", { channel: "Community", publishedAt: null });
  const good = item("https://news.example/fresh");
  const result = run([oversize, malformed, neither, unknownTime, good], source => source.title.startsWith("NVIDIA"));
  assert.equal(result.omittedOversizedLinks, 1);
  assert.deepEqual(result.items, [good, unknownTime]);
  assert.deepEqual(selectTokenPulseDiscovery([good], NaN, () => true).items, []);
});

test("malformed and duplicate rows do not consume the 24-public-source limit", () => {
  const safe = Array.from({ length: 25 }, (_, i) => item(`https://news.example/report/${i}`));
  const result = run([item("https://user@news.example/bad"),safe[0],...safe]);
  assert.deepEqual(result.items, safe.slice(0,24));
});

test("malformed community rows are isolated and invalid optional text never reaches saved-field slicing", () => {
  const rows = parseTokenPulseCommunity({ data: { children: [
    null, { data: { title: 42, permalink: "/r/test/comments/bad-title" } },
    { data: { title: "Bad route", permalink: 42 } },
    { data: { title: "Bad time", permalink: "/r/test/comments/bad-time", created_utc: 1e30 } },
    { data: { title: "NVIDIA valid community mention", permalink: "/r/test/comments/ok", subreddit_name_prefixed: 42, selftext: 42 } },
  ] } });
  assert.deepEqual(rows, [{ title: "NVIDIA valid community mention", url: "https://www.reddit.com/r/test/comments/ok", publisher: "Reddit", publishedAt: null, snippet: "", channel: "Community" }]);
  assert.deepEqual(parseTokenPulseCommunity({ data: { children: {} } }), []);
});
