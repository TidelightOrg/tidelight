import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  DEFAULT_MARKET_QUOTE_STALE_AFTER_MS,
  describeSourceAwareQuoteQuality,
} from "../lib/source-aware-market-data.ts";

const now = 1_800_000_000_000;

test("comparison freshness explanation distinguishes provider age from recent retrieval", async () => {
  const missingProviderTime = describeSourceAwareQuoteQuality({
    quote: { providerTimestampMs: null, observedAtMs: now, session: "unknown" },
    evaluatedAtMs: now,
  });
  assert.equal(missingProviderTime.quoteFreshness, "unverified");
  assert.equal(missingProviderTime.retrievalFreshness, "fresh");

  const staleProviderTime = describeSourceAwareQuoteQuality({
    quote: {
      providerTimestampMs: now - DEFAULT_MARKET_QUOTE_STALE_AFTER_MS - 1,
      observedAtMs: now,
      session: "unknown",
    },
    evaluatedAtMs: now,
  });
  assert.equal(staleProviderTime.quoteFreshness, "stale");
  assert.equal(staleProviderTime.retrievalFreshness, "fresh");

  const page = await readFile(new URL("../app/markets/compare/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes("A recent retrieval does not establish quote freshness; a provider timestamp is required."));
});
