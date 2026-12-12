import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  describeMarketQuoteFreshness,
  FUTURES_LIVE_QUOTE_MAX_AGE_MS,
  FUTURES_PAPER_QUOTE_MAX_AGE_MS,
  ORDER_QUOTE_FUTURE_SKEW_MS,
} from "../lib/market-quote-freshness.ts";

test("futures quote display shares live and paper freshness boundaries", () => {
  const now = Date.parse("2026-12-03T10:00:00.000Z");

  assert.equal(describeMarketQuoteFreshness(now - FUTURES_LIVE_QUOTE_MAX_AGE_MS, now, FUTURES_LIVE_QUOTE_MAX_AGE_MS).status, "fresh");
  assert.equal(describeMarketQuoteFreshness(now - FUTURES_LIVE_QUOTE_MAX_AGE_MS - 1, now, FUTURES_LIVE_QUOTE_MAX_AGE_MS).status, "stale");
  assert.equal(describeMarketQuoteFreshness(now - FUTURES_PAPER_QUOTE_MAX_AGE_MS, now, FUTURES_PAPER_QUOTE_MAX_AGE_MS).status, "fresh");
  assert.equal(describeMarketQuoteFreshness(now - FUTURES_PAPER_QUOTE_MAX_AGE_MS - 1, now, FUTURES_PAPER_QUOTE_MAX_AGE_MS).status, "stale");
  assert.equal(describeMarketQuoteFreshness(now + ORDER_QUOTE_FUTURE_SKEW_MS, now, FUTURES_LIVE_QUOTE_MAX_AGE_MS).status, "fresh");
  assert.equal(describeMarketQuoteFreshness(now + ORDER_QUOTE_FUTURE_SKEW_MS + 1, now, FUTURES_LIVE_QUOTE_MAX_AGE_MS).status, "unverified");
  assert.equal(describeMarketQuoteFreshness(null, now, FUTURES_LIVE_QUOTE_MAX_AGE_MS).status, "unverified");
});

test("futures station labels unverified and stale quotes in both panels", async () => {
  const [station, tools, styles] = await Promise.all([
    readFile(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/futures-workshop-panels.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/futures/paper.css", import.meta.url), "utf8"),
  ]);

  assert.ok(station.includes("describeMarketQuoteFreshness(quoteTimestamp,quoteEvaluatedAt,liveMode?FUTURES_LIVE_QUOTE_MAX_AGE_MS:FUTURES_PAPER_QUOTE_MAX_AGE_MS)"));
  assert.ok(station.includes('"Quote timestamp unverified"'));
  assert.ok(station.includes('"报价时间戳未验证"'));
  assert.ok(station.includes('data-state={freshnessStatus??"waiting"}'));
  assert.ok(station.includes("freshnessStatus={freshnessStatus}"));
  assert.ok(tools.includes('"Timestamp unverified"'));
  assert.ok(tools.includes('freshnessStatus === "stale" ? " · stale" : ""'));
  assert.ok(styles.includes('.station-feed[data-state="stale"] i'));
  assert.ok(styles.includes('.station-feed[data-state="unverified"] i'));
});

test("switching contracts scopes the full quote strip to the selected symbol", async () => {
  const station = await readFile(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8");
  const strip = station.split('className="station-market-strip"')[1].split("</section>")[0];
  assert.match(station, /currentPayload=payload\?\.market.symbol===symbol\?payload:null/);
  assert.match(strip, /currentPayload\?\.market.high24h/);
  assert.match(strip, /currentPayload\?\.funding/);
  assert.doesNotMatch(strip, /\bpayload\??\./);
});
