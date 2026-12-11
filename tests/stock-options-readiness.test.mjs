import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { assessStockOptionsResponse } from "../lib/stock-options-readiness.ts";

const observedAt = Date.parse("2026-12-11T10:54:00.000Z");
const freshnessLimitMs = 60_000;

test("the observed Bitget authentication error stays unavailable and exposes no data", async () => {
  const fixture = JSON.parse(await readFile(new URL("./fixtures/stock-options/bitget-invalid-access-key.json", import.meta.url), "utf8"));
  const assessment = assessStockOptionsResponse("option-expiry-date", fixture, observedAt, freshnessLimitMs);
  assert.deepEqual(assessment, {
    state: "authentication_required",
    displayable: false,
    providerRequestTime: Date.parse("2026-12-11T10:53:07.128Z"),
  });
  assert.equal("data" in assessment, false);
});

test("an empty expiry fixture does not become a listing", () => {
  const response = {
    code: "00000",
    requestTime: observedAt,
    data: { expiryDate: [] },
  };
  const assessment = assessStockOptionsResponse("option-expiry-date", response, observedAt, freshnessLimitMs);
  assert.equal(assessment.state, "empty");
  assert.equal(assessment.displayable, false);
  assert.equal("data" in assessment, false);
});

test("old provider snapshots are marked stale before their payload is reviewed", () => {
  const response = {
    code: "00000",
    requestTime: observedAt - freshnessLimitMs - 1,
    data: { strikePriceInfo: [{ price: "fixture-only" }] },
  };
  const assessment = assessStockOptionsResponse("option-chain-info", response, observedAt, freshnessLimitMs);
  assert.equal(assessment.state, "stale");
  assert.equal(assessment.displayable, false);
});

test("even a fresh documented payload requires review and never exposes options fields", () => {
  const response = {
    code: "00000",
    requestTime: observedAt,
    data: { secuQuote: [{ impliedVolatility: "fixture-only", volume: "fixture-only" }] },
  };
  const assessment = assessStockOptionsResponse("option-quote", response, observedAt, freshnessLimitMs);
  assert.deepEqual(assessment, {
    state: "review_required",
    displayable: false,
    providerRequestTime: observedAt,
  });
  assert.equal("impliedVolatility" in assessment, false);
  assert.equal("volume" in assessment, false);
});

test("documented call and put volume fields are validated but never returned", () => {
  const response = {
    code: "00000",
    requestTime: observedAt,
    data: { c: "0", p: "12" },
  };
  const assessment = assessStockOptionsResponse("option-volume", response, observedAt, freshnessLimitMs);
  assert.equal(assessment.state, "review_required");
  assert.equal(assessment.displayable, false);
  assert.equal("c" in assessment, false);
  assert.equal("p" in assessment, false);
});

test("malformed and future-dated responses fail closed", () => {
  assert.equal(assessStockOptionsResponse("option-chain-info", { code: "00000", requestTime: "bad", data: {} }, observedAt, freshnessLimitMs).state, "invalid_response");
  assert.equal(assessStockOptionsResponse("option-chain-info", { code: "00000", requestTime: observedAt + 1, data: { strikePriceInfo: [] } }, observedAt, freshnessLimitMs).state, "invalid_response");
  assert.equal(assessStockOptionsResponse("option-chain-info", { code: "00000", requestTime: observedAt, data: {} }, observedAt, freshnessLimitMs).state, "invalid_response");
});
