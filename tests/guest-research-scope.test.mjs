import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { openGuestResearchScope, sealGuestResearchScope } from "../lib/guest-research-scope.ts";

const secret = "synthetic-guest-scope-test-key";
const now = Date.parse("2026-11-17T21:25:00.000Z");
const contracts = ["NVDAUSDT"];
const state = { version: 1, kind: "token", tickers: ["NVDA"], tokenTicker: null, dated: false };

test("a guest scope authenticates its bounded structured context and does not send prose, proof, or old IDs", () => {
  const signed = sealGuestResearchScope(state, secret, now);
  assert.ok(signed.startsWith("tlr1."));
  assert.deepEqual(openGuestResearchScope(signed, secret, now, contracts), state);
  assert.equal(openGuestResearchScope(signed, "different key", now, contracts), null);
  assert.equal(openGuestResearchScope(signed, secret, now + 7_200_000, contracts), null);
  assert.equal(openGuestResearchScope(signed, secret, now - 1, contracts), null);
  assert.equal(openGuestResearchScope(signed, secret, now, ["AMDUSDT"]), null);
  assert.equal(openGuestResearchScope(signed.replace(/\.[A-Za-z0-9_-]{43}$/, `.${"0".repeat(43)}`), secret, now, contracts), null);
  assert.equal(openGuestResearchScope(sealGuestResearchScope({ ...state, sources: ["https://invalid.test/"] }, secret, now), secret, now, contracts), null);
  assert.equal(openGuestResearchScope(sealGuestResearchScope({ ...state, tokenTicker: "AMD" }, secret, now), secret, now, contracts), null);
  const [, payload, sig] = signed.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(payload, "base64url")), { scope: state, expires: now + 7_200_000 });
  assert.notEqual(sig, createHmac("sha256", secret).update(payload).digest("base64url"));
});

test("the Room submits the signed guest scope and retries the current narrowed result", async () => {
  const source = await readFile(new URL("../app/ui/agent-flow-desk.tsx", import.meta.url), "utf8");
  assert.match(source, /followFrom\?\.guestThreadScope\s*\?\s*\{\s*followUpScope: followFrom\.guestThreadScope/);
  assert.match(source, /setFollowFrom\(result\.researchRunId \|\| result\.guestThreadScope \? result : previousTurn\)/);
});
