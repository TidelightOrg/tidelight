import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  createFuturesPaperMarketEvidence,
  verifyFuturesPaperMarketEvidence,
} from "../lib/futures-paper-market-evidence.ts";
import {
  buildPaperPortfolioAttribution,
  summarizePaperFillWindow,
  findPaperPositionDecision,
  findPaperPositionOpeningFill,
  paperLastPriceAttributionCopy,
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
  const current = buildPaperPortfolioAttribution({
    position,
    fills: [{ id: "fill-1", decision_id: "decision-1", symbol: "NVDAUSDT", action: "open_long", direction: "long", quantity: "2", fill_price: "100", created_at: position.opened_at }],
    decisions: [{ id: "decision-1", symbol: "NVDAUSDT", action: "open_long", outcome: "filled", as_of: position.opened_at, created_at: position.opened_at }],
    quote: { symbol: "NVDAUSDT", lastPrice: 110, markPrice: 150, providerTimestamp: now },
    evaluatedAt: now,
  });
  assert.equal(current.status, "fresh");
  assert.equal(current.amount, 18, "uses lastPrice 110, not markPrice 150");
  assert.equal(current.providerTimestamp, now);
  assert.equal(current.fill?.id, "fill-1");
  assert.equal(current.decision?.id, "decision-1");
  assert.equal(paperLastPriceAttributionCopy(false).title, "LAST TRADED PRICE CHANGE AFTER ENTRY FEE");
  assert.match(paperLastPriceAttributionCopy(false).formula, /last traded price/);
  assert.equal(paperLastPriceAttributionCopy(true).title, "扣除开仓手续费后的最新成交价变动");
  assert.match(paperLastPriceAttributionCopy(true).formula, /最新成交价/);

  const stale = buildPaperPortfolioAttribution({
    position,
    fills: [],
    decisions: [],
    quote: { symbol: "NVDAUSDT", lastPrice: 110, markPrice: 150, providerTimestamp: now - 60_001 },
    evaluatedAt: now,
  });
  assert.equal(stale.status, "stale");
  assert.equal(stale.amount, null);
  const wrongInstrument = buildPaperPortfolioAttribution({
    position,
    fills: [],
    decisions: [],
    quote: { symbol: "AMDUSDT", lastPrice: 110, markPrice: 150, providerTimestamp: now },
    evaluatedAt: now,
  });
  assert.equal(wrongInstrument.status, "unavailable");
  assert.equal(wrongInstrument.amount, null);

  const markPriceOnly = buildPaperPortfolioAttribution({
    position,
    fills: [],
    decisions: [],
    quote: { symbol: "NVDAUSDT", lastPrice: null, markPrice: 150, providerTimestamp: now },
    evaluatedAt: now,
  });
  assert.equal(markPriceOnly.status, "unverified");
  assert.equal(markPriceOnly.amount, null, "does not substitute markPrice when lastPrice is unavailable");
});

test("read-only paper-ledger data populates attribution from its matched records and last price", () => {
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
  const attribution = buildPaperPortfolioAttribution({
    position,
    fills: [fill],
    decisions: [decision],
    quote: { symbol: "NVDAUSDT", lastPrice: 110, markPrice: 150, providerTimestamp: now },
    evaluatedAt: now,
  });

  assert.equal(attribution.fill?.id, fill.id);
  assert.equal(attribution.decision?.id, decision.id);
  assert.equal(attribution.status, "fresh");
  assert.equal(attribution.amount, 18);
  assert.equal(attribution.amount, 18, "paper position 2 × (lastPrice 110 − entry 100) − fee 2");
});

function review(overrides = {}, quote = {}, evaluatedAt = captureTime) {
  return buildPaperPortfolioAttribution({
    position: { ...position, ...overrides },
    fills: [],
    decisions: [],
    quote: {
      symbol: position.symbol,
      lastPrice: 110,
      providerTimestamp: captureTime - 9_501,
      markPrice: 130,
      funding: 99,
      ...quote,
    },
    evaluatedAt,
  });
}

test("the paper change bridge separates signed last-price effect from the one recorded fee", () => {
  const result = review();
  assert.equal(result.entryPrice, 100);
  assert.equal(result.lastPrice, 110);
  assert.equal(result.ageSeconds, 9);
  assert.equal(result.gross, 20);
  assert.equal(result.entryExposure, 200);
  assert.equal(result.latestExposure, 220);
  assert.equal(result.entryFee, 2);
  assert.equal(result.amount, 18);
  assert.equal(result.fill, null);
  assert.equal(result.decision, null);

  const short = review({ direction: "short", quantity: 2, entry_fill: 100, entry_fee: 2 });
  assert.equal(short.gross, -20);
  assert.equal(short.entryExposure, 200);
  assert.equal(short.latestExposure, 220);
  assert.equal(short.amount, -22);
  assert.equal(review({ direction: "short" }, { lastPrice: 90 }).amount, 18);
  assert.equal(review({}, { lastPrice: 100 }).amount, -2);
  assert.equal(review({ entry_fee: 0 }).amount, 20);
  assert.equal(review({ entry_fee: "0.00" }).amount, 20);
});

test("an unknown fee is not silently zero and does not erase a known price effect", () => {
  for (const entry_fee of [null, "", " ", "0xff", undefined, NaN, -1, Infinity]) {
    const result = review({ entry_fee });
    assert.equal(result.status, "missing_fee");
    assert.equal(result.entryFee, null);
    assert.equal(result.gross, 20);
    assert.equal(result.amount, null);
  }
});

test("only a fresh provider trade for this position at or after entry can explain price change", () => {
  const newest = review({}, { providerTimestamp: captureTime - 60_000 });
  assert.equal(newest.status, "fresh");
  assert.equal(newest.ageSeconds, 60);
  const stale = review({}, { providerTimestamp: captureTime - 60_001 });
  assert.equal(stale.status, "stale");
  assert.equal(stale.ageSeconds, 60);
  assert.equal(stale.entryExposure, 200);
  const predatesEntry = review({ opened_at: new Date(captureTime - 1_000).toISOString() });
  assert.equal(predatesEntry.status, "before_entry");
  const mismatch = review({}, { symbol: "AMDUSDT" });
  assert.equal(mismatch.providerTimestamp, null);
  assert.equal(mismatch.ageSeconds, null);
  for (const result of [
    stale, predatesEntry, mismatch,
    review({}, {}, null),
    review({}, { providerTimestamp: null }),
    review({}, { providerTimestamp: captureTime + 5_001 }),
    review({}, { providerTimestamp: Number.MAX_VALUE }, Number.MAX_VALUE),
    review({}, { lastPrice: 0 }),
    review({}, { lastPrice: null }),
    review({}, { lastPrice: Infinity }),
    review({ direction: "other" }),
    review({ opened_at: "not a timestamp" }),
    review({ entry_fill: " " }),
    review({ quantity: 0 }),
    review({ quantity: Number.MAX_VALUE }),
  ]) {
    assert.equal(result.gross, null);
    assert.equal(result.lastPrice, null);
    assert.equal(result.latestExposure, null);
    assert.equal(result.amount, null);
    assert.equal(result.entryFee, 2);
  }
});

test("ambiguous opening fills never pick an AI rationale by array order", () => {
  const a = { id: "open-1", decision_id: "decision-1", symbol: position.symbol, action: "open_long",
    direction: position.direction, quantity: 2, fill_price: 100, created_at: position.opened_at };
  const b = { ...a, id: "open-2", decision_id: "decision-2" };
  const later = { ...b, created_at: new Date(Date.parse(a.created_at) + 1_000).toISOString() };
  assert.equal(findPaperPositionOpeningFill(position, [a, b]), null);
  assert.equal(findPaperPositionOpeningFill(position, [b, a]), null);
  assert.equal(findPaperPositionOpeningFill(position, [a, { ...a }]), a);
  assert.equal(findPaperPositionOpeningFill(position, [later, a]), a);
  assert.equal(findPaperPositionOpeningFill(position, [{ ...a, direction: "invalid" }]), null);
});

test("the review is limited to signed-in paper positions and does not introduce writes or requests", async () => {
  const desk = await readFile(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8");
  const review = desk.slice(desk.indexOf("function PaperPortfolioIntelligence"), desk.indexOf("const LIVE_TERMS"));
  assert.match(desk, /signedIn\s*&&\s*!liveMode\s*&&\s*position\s*\?\s*buildPaperPortfolioAttribution/);
  assert.match(desk, /heldQuote\.market\.providerTimestamp\s*>=\s*Date\.parse\(position\.opened_at\)/);
  assert.match(review, /<details className="station-paper-records">/);
  assert.match(review, /Not modeled/);
  assert.match(review, /marketEvidence\?\.symbol === position\.symbol/);
  assert.match(review, /not realized P&L or a live account return/);
  assert.doesNotMatch(review, /fetch\(|useEffect\(|localStorage|sessionStorage|<form|<button|createClient\(/);
});

const ledgerEntry = {
  id: "entry", decision_id: "entry-decision", symbol: "NVDAUSDT", action: "open_long",
  direction: "long", fee: "0.29", realized_pnl: "-0.29", created_at: "2026-12-10T12:16:00.045+00:00",
};
const ledgerClose = {
  ...ledgerEntry, id: "exit", decision_id: "exit-decision", action: "close",
  fee: 0.31, realized_pnl: 9.69, created_at: "2026-12-11T12:16:00.000Z",
};

test("a paper fill window adds the two recorded results without charging the fees twice", () => {
  const fills = Object.freeze([ledgerEntry, ledgerClose]);
  const result = summarizePaperFillWindow(fills);
  assert.equal(result.status, "ready");
  assert.equal(result.net, 940);
  assert.equal(result.priceEffect, 1000);
  assert.equal(result.entryFees, 29);
  assert.equal(result.exitFees, 31);
  assert.deepEqual(result.contracts, [{ symbol: "NVDAUSDT", count: 2, net: 940, fees: 60 }]);
  assert.equal(result.rows[0].id, "exit");
  assert.deepEqual(result, summarizePaperFillWindow([...fills].reverse()));
  assert.equal(fills[0].id, "entry");
});

test("paper totals stay within loaded records, without guessing pairings or multiplying by direction", () => {
  const other = {
    ...ledgerClose, id: "earlier-exit", decision_id: "earlier-exit-decision", symbol: "AMDUSDT",
    direction: "short", fee: 0.1, realized_pnl: "-13.10", created_at: "2026-12-09T12:00:00Z",
  };
  const result = summarizePaperFillWindow([ledgerEntry, other, ledgerClose]);
  assert.equal(result.net, -370);
  assert.equal(result.entryFees, 29);
  assert.equal(result.exitFees, 41);
  assert.equal(result.priceEffect, -300);
  assert.deepEqual(result.contracts.map(row => row.net), [-1310, 940]);
  assert.equal(result.rows[2].decision, "earlier-exit-decision");
  assert.equal(summarizePaperFillWindow([other]).priceEffect, -1300);
  assert.equal(summarizePaperFillWindow([other]).entryFees, 0);
  const entryOnly = summarizePaperFillWindow([{ ...ledgerEntry, direction: "short", action: "open_short" }]);
  assert.equal(entryOnly.net, -29);
  assert.equal(entryOnly.priceEffect, 0);
  assert.equal(entryOnly.exitFees, 0);
});

test("empty and ambiguous paper windows never acquire a fabricated amount", () => {
  assert.deepEqual(summarizePaperFillWindow([]), { status: "empty" });
  for (const bad of [
    { fee: "" }, { fee: null }, { fee: -1 }, { fee: 0.009 }, { fee: "0x1" }, { fee: 1e17 },
    { realized_pnl: NaN }, { realized_pnl: " " }, { realized_pnl: "1.234" }, { realized_pnl: Infinity },
    { id: "entry" }, { decision_id: "entry-decision" }, { decision_id: "" },
    { created_at: "2026" }, { created_at: "bad" }, { direction: "unknown" }, { action: "hold" },
    { symbol: "NVDAUSD" }, { action: "open_long" }, { action: "open_short", realized_pnl: -0.31 },
  ]) assert.deepEqual(summarizePaperFillWindow([ledgerEntry, { ...ledgerClose, ...bad }]), { status: "invalid" });
  const limit = Array.from({ length: 30 }, (_, i) => ({ ...ledgerClose, id: "f" + i, decision_id: "d" + i }));
  assert.equal(summarizePaperFillWindow(limit).net, 29070);
  assert.deepEqual(summarizePaperFillWindow([...limit, ledgerEntry]), { status: "invalid" });
  assert.deepEqual(summarizePaperFillWindow(limit.map(row => ({ ...row, realized_pnl: 2e12 }))), { status: "invalid" });
});

test("fill attribution only reads the signed-in paper workspace's bounded fill list", async () => {
  const desk = await readFile(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/futures/page.tsx", import.meta.url), "utf8");
  const card = desk.slice(desk.indexOf("function PaperFillReview"), desk.indexOf("function PaperPortfolioIntelligence"));
  assert.match(desk, /signedIn && !liveMode && \(\(accountTab === "positions" && !position\) \|\| \(accountTab === "assets" && position\)\)/);
  assert.match(page, /from\("futures_paper_fills"\)\.select\("[^"]*fee,realized_pnl,created_at"\)\.order\("created_at",\{ ascending: false \}\)\.limit\(30\)/);
  assert.match(card, /summarizePaperFillWindow\(fills\)/);
  assert.match(card, /Fees count once/);
  assert.doesNotMatch(card, /<form|<button|createClient|fetch\(|useEffect\(|localStorage|sessionStorage/);
});

test("source offsets, dates and sub-millisecond order are preserved in paper records", () => {
  const earlier = { ...ledgerEntry, id: "a", created_at: "2026-12-10T12:00:00.123000Z" };
  const later = { ...ledgerClose, id: "z", created_at: "2026-12-10T13:00:00.123999+01:00" };
  const result = summarizePaperFillWindow([earlier, later]);
  assert.deepEqual(result.rows.map(row => row.timestamp), ["2026-12-10T12:00:00.123999Z", "2026-12-10T12:00:00.123000Z"]);
  for (const created_at of ["2026-02-30T12:00:00Z", "2026-01-01T24:00:00Z", "2026-01-01T14:00:00"]) {
    assert.equal(summarizePaperFillWindow([{ ...ledgerEntry, created_at }]).status, "invalid");
  }
});
