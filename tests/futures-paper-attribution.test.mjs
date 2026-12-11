import assert from "node:assert/strict";
import test from "node:test";
import {
  createFuturesPaperMarketEvidence,
  verifyFuturesPaperMarketEvidence,
} from "../lib/futures-paper-market-evidence.ts";
import {
  calculatePaperLastPriceToEntry,
  findPaperPositionDecision,
  findPaperPositionOpeningFill,
} from "../lib/futures-paper-attribution.ts";

const captureTime = Date.parse("2026-12-10T12:00:00.000Z");
const fourHours = 4 * 60 * 60 * 1000;
const candles = Array.from({ length: 60 }, (_, index) => ({
  timestamp: captureTime - (60 - index) * fourHours,
  providerTimestamp: captureTime,
  open: 100 + index,
  high: 103 + index,
  low: 99 + index,
  close: 101 + index,
  volume: 1000,
  turnover: 101_000,
}));

const position = {
  id: "position-record-1",
  symbol: "NVDAUSDT",
  direction: "long",
  quantity: "2",
  entry_fill: "100",
  entry_fee: "2",
  opened_at: "2026-12-10T11:00:00.000Z",
};

test("paper market capture hashes exact completed Bitget 4H candle inputs", () => {
  const { evidence, digest } = createFuturesPaperMarketEvidence({
    symbol: "NVDAUSDT",
    capturedAt: captureTime,
    providerTimestamp: captureTime,
    candles,
  });

  assert.equal(evidence.provider, "Bitget");
  assert.equal(evidence.marketCategory, "USDT-FUTURES");
  assert.equal(evidence.source, "https://api.bitget.com/api/v3/market/candles");
  assert.equal(evidence.candles.length, 60);
  assert.equal(verifyFuturesPaperMarketEvidence(evidence, digest), true);
  assert.equal(verifyFuturesPaperMarketEvidence({ ...evidence, candles: evidence.candles.map((candle, index) => index ? candle : { ...candle, close: candle.close + 1 }) }, digest), false);
});

test("market capture rejects open candles, malformed OHLC, and mismatched provider times", () => {
  assert.throws(() => createFuturesPaperMarketEvidence({
    symbol: "NVDAUSDT",
    capturedAt: captureTime,
    providerTimestamp: captureTime,
    candles: candles.map((candle, index) => index === candles.length - 1 ? { ...candle, timestamp: captureTime - 1 } : candle),
  }));
  assert.throws(() => createFuturesPaperMarketEvidence({
    symbol: "NVDAUSDT",
    capturedAt: captureTime,
    providerTimestamp: captureTime,
    candles: candles.map((candle, index) => index === 5 ? { ...candle, low: candle.high + 1 } : candle),
  }));
  assert.throws(() => createFuturesPaperMarketEvidence({
    symbol: "NVDAUSDT",
    capturedAt: captureTime,
    providerTimestamp: captureTime,
    candles: candles.map((candle, index) => index === 5 ? { ...candle, providerTimestamp: captureTime - 1 } : candle),
  }));
});

test("opening fill and AI decision must match the persisted paper position", () => {
  const fill = {
    id: "fill-record-1",
    decision_id: "decision-record-1",
    symbol: "NVDAUSDT",
    action: "open_long",
    direction: "long",
    quantity: "2",
    fill_price: "100",
    created_at: position.opened_at,
  };
  assert.equal(findPaperPositionOpeningFill(position, [fill]), fill);
  assert.equal(findPaperPositionOpeningFill(position, [{ ...fill, symbol: "AMDUSDT" }]), null);
  assert.equal(findPaperPositionOpeningFill(position, [{ ...fill, fill_price: "101" }]), null);

  const decision = { id: "decision-record-1", symbol: "NVDAUSDT", action: "open_long", outcome: "filled", as_of: position.opened_at, created_at: position.opened_at, snapshot: {} };
  assert.equal(findPaperPositionDecision(position, fill, [decision]), decision);
  assert.equal(findPaperPositionDecision(position, fill, [{ ...decision, action: "open_short" }]), null);
  assert.equal(findPaperPositionDecision(position, { ...fill, decision_id: "unlinked" }, [decision]), null);
});

test("paper attribution uses last traded price when mark price differs", () => {
  const now = Date.parse("2026-12-10T12:00:00.000Z");
  const current = calculatePaperLastPriceToEntry({
    position,
    quote: { symbol: "NVDAUSDT", lastPrice: 110, markPrice: 150, providerTimestamp: now },
    evaluatedAt: now,
  });
  assert.equal(current.status, "fresh");
  assert.equal(current.amount, 18, "uses lastPrice 110, not markPrice 150");
  assert.equal(current.providerTimestamp, now);

  const stale = calculatePaperLastPriceToEntry({
    position,
    quote: { symbol: "NVDAUSDT", lastPrice: 110, markPrice: 150, providerTimestamp: now - 60_001 },
    evaluatedAt: now,
  });
  assert.equal(stale.status, "stale");
  assert.equal(stale.amount, null);
  const wrongInstrument = calculatePaperLastPriceToEntry({
    position,
    quote: { symbol: "AMDUSDT", lastPrice: 110, markPrice: 150, providerTimestamp: now },
    evaluatedAt: now,
  });
  assert.equal(wrongInstrument.status, "unavailable");
  assert.equal(wrongInstrument.amount, null);

  const markPriceOnly = calculatePaperLastPriceToEntry({
    position,
    quote: { symbol: "NVDAUSDT", lastPrice: null, markPrice: 150, providerTimestamp: now },
    evaluatedAt: now,
  });
  assert.equal(markPriceOnly.status, "unverified");
  assert.equal(markPriceOnly.amount, null, "does not substitute markPrice when lastPrice is unavailable");
});

test("populated paper attribution resolves its fill and saved decision without exchange access", () => {
  const now = Date.parse("2026-12-10T12:00:00.000Z");
  const fill = {
    id: "fill-record-1",
    decision_id: "decision-record-1",
    symbol: "NVDAUSDT",
    action: "open_long",
    direction: "long",
    quantity: "2",
    fill_price: "100",
    created_at: position.opened_at,
  };
  const decision = {
    id: "decision-record-1",
    symbol: "NVDAUSDT",
    action: "open_long",
    outcome: "filled",
    as_of: position.opened_at,
    created_at: position.opened_at,
    snapshot: { agent: { rationale: "Paper-only fixture decision" } },
  };
  const openingFill = findPaperPositionOpeningFill(position, [fill]);
  const linkedDecision = findPaperPositionDecision(position, openingFill, [decision]);
  const attribution = calculatePaperLastPriceToEntry({
    position,
    quote: { symbol: "NVDAUSDT", lastPrice: 110, providerTimestamp: now },
    evaluatedAt: now,
  });

  assert.equal(openingFill?.id, fill.id);
  assert.equal(linkedDecision?.id, decision.id);
  assert.equal(attribution.status, "fresh");
  assert.equal(attribution.amount, 18);
});
