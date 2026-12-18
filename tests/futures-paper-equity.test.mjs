import assert from "node:assert/strict";
import test from "node:test";
import { parsePaperCashBalance, summarizePaperEquity } from "../lib/futures-paper-equity.ts";

const now = Date.parse("2026-12-12T06:20:00Z");
const held = {symbol: "NVDAUSDT", direction: "long", margin: 80, quantity: 2, entry_fill: 100};
const nvda = {symbol: "NVDAUSDT", lastPrice: 120, providerTimestamp: now - 1_000};
const meta = {symbol: "METAUSDT", lastPrice: 400, providerTimestamp: now - 1_000};
const unmarked = {reservedMargin: 80, subtotal: 900, unrealized: null, equity: null};

test("paper cash-only equity has no reserved margin or unrealized P&L", () => {
  assert.deepEqual(summarizePaperEquity(900, null, meta, now), {
    reservedMargin: 0, subtotal: 900, unrealized: 0, equity: 900,
  });
});

test("gross long or short unrealized P&L needs the matching fresh held quote", () => {
  assert.deepEqual(summarizePaperEquity(820, held, nvda, now), {
    reservedMargin: 80, subtotal: 900, unrealized: 40, equity: 940,
  });
  assert.deepEqual(summarizePaperEquity(820, {...held, direction: "short"}, nvda, now), {
    reservedMargin: 80, subtotal: 900, unrealized: -40, equity: 860,
  });
  assert.equal(summarizePaperEquity(820, held, {...nvda, lastPrice: 100}, now).equity, 900);
});

test("switching to another contract never loses held margin or uses that contract's price", () => {
  assert.deepEqual(summarizePaperEquity(820, held, meta, now), unmarked);
  assert.deepEqual(summarizePaperEquity(820, held, null, now), unmarked);
  assert.equal(summarizePaperEquity(820, held, nvda, now + 25_000).equity, 940);
  assert.deepEqual(summarizePaperEquity(820, held, nvda, now + 60_000), unmarked);
});

test("missing or future-dated timestamps and invalid prices are not valued", () => {
  assert.deepEqual(summarizePaperEquity(820, held, nvda, null), unmarked);
  assert.deepEqual(summarizePaperEquity(820, held, {...nvda, providerTimestamp: null}, now), unmarked);
  assert.deepEqual(summarizePaperEquity(820, held, {...nvda, providerTimestamp: now + 5_001}, now), unmarked);
  assert.deepEqual(summarizePaperEquity(820, held, {...nvda, lastPrice: 0}, now), unmarked);
});

test("a saved zero is not missing and malformed balances are not coerced to zero", () => {
  for (const value of [0, "0.00"]) assert.equal(parsePaperCashBalance(value), 0);
  assert.equal(parsePaperCashBalance(10000), 10000);
  assert.equal(parsePaperCashBalance("820.50"), 820.5);
  for (const value of [null, undefined, "", " ", false, "-1", -1, Infinity, "0x10", "1e5", "1.009"]) {
    assert.equal(parsePaperCashBalance(value), null);
  }
});

test("missing paper cash does not create subtotal or equity, even with a fresh held trade", () => {
  assert.deepEqual(summarizePaperEquity(null, null, null, now), {
    reservedMargin: 0, subtotal: null, unrealized: 0, equity: null,
  });
  assert.deepEqual(summarizePaperEquity(null, held, nvda, now), {
    reservedMargin: 80, subtotal: null, unrealized: 40, equity: null,
  });
  assert.equal(summarizePaperEquity(0, null, null, now).equity, 0);
});
