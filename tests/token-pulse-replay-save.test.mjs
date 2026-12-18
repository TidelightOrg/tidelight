import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { filterPersistableTokenPulseSources, selectTokenPulseDiscovery } from "../lib/token-pulse-sources.ts";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Overview token pulse stores news and community items using an allowed research source type", async () => {
  const route = await read("../app/api/research/token-pulse/route.ts");
  const schema = await read("../supabase/migrations/20261004104708_initial_tidelight_research_schema.sql");
  assert.match(schema, /source_type text not null default 'web' check \(source_type in \('web','market_data','filing','user_note'\)\)/);
  assert.match(route, /research_sources"\)\.upsert\(persistableItems\.map\(item => \(\{[\s\S]*?source_type: "web"/);
  assert.doesNotMatch(route, /source_type: item\.channel\.toLowerCase\(\)/);
  assert.match(route, /researchRunId/);
  assert.match(route, /selectTokenPulseDiscovery\(gathered, asOf, item =>/);
  assert.match(route, /savePulseReplaySource\(supabase, user\.id,/);
  assert.match(route, /research_runs"\)\.insert\(\{ user_id: userId,/);
  assert.match(route, /omittedOversizedLinks/);
  assert.match(route, /No eligible recent sources remain[\s\S]*?omittedOversizedLinks/);
  assert.match(route, /2,000 UTF-8 bytes or 4,096 characters/);
});

test("an oversized Token Pulse source link is omitted while valid evidence remains persistable", () => {
  const sources = [
    { title: "valid", url: "https://example.com/release" },
    { title: "too long", url: `https://example.com/${"x".repeat(5_000)}` },
  ];
  const result = filterPersistableTokenPulseSources(sources);
  assert.deepEqual(result.items, [sources[0]]);
  assert.equal(result.omittedOversizedLinks, 1);
});

test("filters oversize and otherwise ineligible discovery links before deduplication and source selection", () => {
  const asOf = Date.parse("2026-12-18T13:00:00Z");
  const title = "Same reported headline";
  const recent = new Date(asOf - 1_000).toISOString();
  const stale = new Date(asOf - 15 * 86_400_000).toISOString();
  const accepted = { title, publishedAt: recent, url: "https://example.com/valid" };
  const longBytes = { title, publishedAt: recent, url: `https://example.com/${"é".repeat(1_100)}` };
  const malformed = { title, publishedAt: recent, url: "https://user@example.com/valid" };
  const staleDuplicate = { ...accepted, publishedAt: stale };
  const duplicate = { ...accepted, url: "https://EXAMPLE.com:443/valid" };
  const distinct = { ...accepted, url: "https://other.example/valid" };
  const picked = selectTokenPulseDiscovery([longBytes, malformed, staleDuplicate, accepted, duplicate, distinct], asOf, () => true);
  assert.equal(picked.omittedOversizedLinks, 1);
  assert.deepEqual(picked.items, [accepted, distinct]);
  assert.deepEqual(filterPersistableTokenPulseSources(picked.items).items, [accepted, distinct]);
});
