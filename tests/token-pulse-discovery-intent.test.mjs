import test from "node:test";
import assert from "node:assert/strict";
import { tokenPulseDiscoveryIntent, tokenPulseRealityTicker } from "../lib/token-pulse-primary.ts";

test("bare short names or symbols request neutral discovery, never issuer authority", () => {
  for (const literal of ["NVDA","NVIDIA","BTC","SOL","META","rnvda"]) {
    assert.deepEqual(tokenPulseDiscoveryIntent(literal), { kind: "unclassified", lookup: literal, literal });
    assert.equal(tokenPulseRealityTicker(literal), null);
  }
});
test("explicit neutral USDT pairs bound headline relevance without asserting issuer or product", () => {
  for (const [literal, lookup] of [["NVDAUSDT","NVDA"],["BTCUSDT","BTC"],["btcusdt","btc"]]) {
    assert.deepEqual(tokenPulseDiscoveryIntent(literal), { kind: "unclassified", lookup, literal });
    assert.equal(tokenPulseRealityTicker(literal), null);
  }
});
test("Reality-shaped input keeps the existing first-party verification path", () => {
  for (const literal of ["rNVDA","RNVDAUSDT"]) assert.deepEqual(tokenPulseDiscoveryIntent(literal), { kind: "reality-requested", lookup: "NVDA", literal });
});
test("explicit equity vocabulary changes discovery only; broad queries stay neutral", () => {
  for (const literal of ["NVIDIA stock","shares of Nvidia","QQQ ETF","US equity"]) {
    assert.deepEqual(tokenPulseDiscoveryIntent(literal), { kind: "issuer-requested", lookup: literal, literal });
    assert.equal(tokenPulseRealityTicker(literal), null);
  }
  const literal = "stocksampler";
  assert.deepEqual(tokenPulseDiscoveryIntent(literal), { kind: "unclassified", lookup: null, literal });
});
