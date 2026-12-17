import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describeInstrumentFreshness } from "../lib/instrument-identity.ts";

test("market universe and radar use the shared future-safe quote freshness policy", async () => {
  const [universe, radar, translations] = await Promise.all([
    readFile(new URL("../app/ui/market-universe.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/market-radar.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/i18n/zh-CN.json", import.meta.url), "utf8").then(JSON.parse),
  ]);
  const capturedAt = Date.parse("2026-12-03T09:00:00.000Z");
  assert.equal(describeInstrumentFreshness({ providerTimestampMs: capturedAt + 60_001, evaluatedAtMs: capturedAt }).status, "unverified");

  assert.ok(universe.includes('import { describeInstrumentFreshness } from "@/lib/instrument-identity";'));
  assert.ok(universe.includes("evaluatedAtMs: now"));
  assert.ok(universe.includes("countFreshBitgetRealityQuotes(payload.assets, now, payload.staleAfterMs)"));
  assert.ok(universe.includes("staleAfterMs }"));
  assert.ok(universe.includes('label: timestamp === null ? "Timestamp unavailable" : "Timestamp unverified"'));
  assert.ok(!universe.includes("Math.max(0, Date.now() - timestamp)"));

  assert.ok(radar.includes('import { describeInstrumentFreshness } from "@/lib/instrument-identity";'));
  assert.ok(radar.includes("evaluatedAtMs: now"));
  assert.ok(radar.includes("staleAfterMs: snapshot.staleAfterMs"));
  assert.ok(radar.includes('return translate("Timestamp unverified")'));
  assert.ok(radar.includes("Math.trunc((now - timestamp) / 1000)"));
  assert.ok(!radar.includes("Math.max(0, Math.floor((now - timestamp) / 1000))"));
  assert.equal(translations["Timestamp unverified"], "时间戳未验证");
});
