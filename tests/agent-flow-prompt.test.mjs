import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Research synthesis prompts use compact source IDs and validate against the resolved URLs", async () => {
  const provider = await readFile(new URL("../lib/research-answer-server.ts", import.meta.url), "utf8");
  const policy = await readFile(new URL("../lib/agent-flow-policy.ts", import.meta.url), "utf8");
  assert.match(provider, /supportingEvidence and counterEvidence item is \{text,sourceIds\}/);
  assert.match(provider, /expandResearchCitations\(raw, packedByTicker\)/);
  assert.match(provider, /reading\.citedUrls\.length > 0/);
  assert.match(provider, /stance is bullish, bearish, mixed, or unclear/);
  assert.match(provider, /confidence is a number from 0 to 1/);
  assert.match(policy, /text: string; citedUrls: string\[\]/);
});
