import test from "node:test";
import assert from "node:assert/strict";
import { scanBitgetMarketNotices } from "../lib/bitget-market-notices.ts";

const startMs = Date.parse("2026-12-08T00:00:00Z");
const endMs = Date.parse("2026-12-17T00:00:00Z");
const scanAt = Date.parse("2026-12-17T00:41:00Z");
const issuedAt = Date.parse("2026-12-09T07:31:36Z");

function row(overrides = {}) {
  return {
    annId: "12560603902789", annType: "coin_listings", annSubType: "futures", language: "en_US",
    annTitle: "Bitget announces stock perps HONUSDT and CIBRUSDT",
    annUrl: "https://www.bitget.com/en/support/articles/12560603902789",
    cTime: String(issuedAt), annDesc: "<b>Not part of the normalized evidence contract</b>",
    ...overrides,
  };
}

const resultAt = (data, clock = scanAt - 2_000) => Response.json({ code: "00000", requestTime: clock, data });

function mock(fetcher, scope = "listing") {
  return scanBitgetMarketNotices({ scope, startMs, endMs, now: () => scanAt, fetcher });
}

test("Bitget's documented route normalizes the observed cTime and does not assert a current listing", async () => {
  let requested;
  const result = await mock(async (url, init) => { requested = { url: new URL(url), init }; return resultAt([row()]); });
  assert.equal(requested.url.href, "https://api.bitget.com/api/v3/public/annoucements?language=en_US&annType=coin_listings&startTime=" + startMs + "&endTime=" + endMs + "&limit=10");
  assert.equal(requested.init.redirect, "error");
  assert.equal(requested.init.method, "GET");
  assert.equal(result.status, "available");
  assert.equal(result.notices.length, 1);
  assert.equal(result.notices[0].noticeId, "12560603902789");
  assert.equal(result.notices[0].publishedAt, null);
  assert.equal(result.notices[0].reportedTimeMs, issuedAt);
  assert.equal(result.notices[0].timeBasis, "unverified_display_clock");
  assert.equal(result.notices[0].state, "announcement_only");
  assert.equal(result.notices[0].effectiveAt, null);
  assert.equal(result.notices[0].currentListingStatus, "unverified");
  assert.deepEqual(result.notices[0].mentionedContracts, ["HONUSDT", "CIBRUSDT"]);
  assert(!("annDesc" in result.notices[0]));
  assert.match(result.notices[0].source.bodySha256, /^[a-f0-9]{64}$/);
});

test("a provider that ignores subtype cannot create a stock signal for unrelated rows", async () => {
  const r = await mock(async () => resultAt([
    row({ annType: "product_updates", annSubType: "futures", annTitle: "Crypto perpetual update ABCUSDT" }),
    row({ annType: "product_updates", annSubType: "uta", annTitle: "Stock perpetual policy ABXUSDT" }),
    row({
      annId: "12560603903150", annType: "product_updates", annSubType: "stock_futures", annTitle: "EWYUSDT temporary reduce-only mode", annUrl: "https://www.bitget.com/en/support/articles/12560603903150",
      createdTime: String(issuedAt), cTime: undefined,
    }),
  ]), "stock_futures_updates");
  assert.equal(r.status, "available");
  assert.equal(r.omitted.outOfScope, 2);
  assert.equal(r.notices.length, 1);
  assert.equal(r.notices[0].kind, "stock_futures_update_announcement");
  assert.equal(r.notices[0].publishedAt, new Date(issuedAt).toISOString());
  assert.equal(r.notices[0].timeBasis, "provider_reported_release");
  assert.deepEqual(r.notices[0].mentionedContracts, ["EWYUSDT"]);
  assert.equal(r.notices[0].effectiveAt, null);
});

test("null clocks, contradictory aliases, mismatched article IDs, external URLs and future records fail closed", async () => {
  const r = await mock(async () => resultAt([
    row({ cTime: null }),
    row({ createdTime: String(issuedAt + 1) }),
    row({ annUrl: "https://www.bitget.com/support/articles/12560603902622" }),
    row({ annUrl: "https://www.bitget.com.untrusted.example/support/articles/12560603902789" }),
    row({ cTime: String(endMs + 1) }),
  ]));
  assert.equal(r.status, "partial");
  assert.equal(r.notices.length, 0);
  assert.equal(r.omitted.invalid, 5);
});

test("bounded pages use the provider's last cursor and conflicting duplicates do not escape", async () => {
  let calls = 0;
  let nextCursor;
  const r = await mock(async url => {
    const query = new URL(url).searchParams;
    calls += 1;
    if (calls === 1) return resultAt([
      row(), ...Array.from({ length: 9 }, (_, i) => {
        const id = String(12560603902780 - i);
        return row({ annId: id, annTitle: "Ordinary crypto derivatives pair", annUrl: "https://www.bitget.com/en/support/articles/" + id });
      }),
    ]);
    nextCursor = query.get("cursor");
    return resultAt([row({ annTitle: "Stock perps changed to formerly unrelated CCIUSDT" })], scanAt - 1_000);
  });
  assert.equal(calls, 2);
  assert.equal(nextCursor, "12560603902772");
  assert.equal(r.status, "partial");
  assert.equal(r.omitted.conflicting, 1);
  assert.deepEqual(r.notices, []);
});

test("empty results and a 429 stay different from an observed listing state", async () => {
  const empty = await mock(async () => resultAt([
    row({ annType: "symbol_delisting", annSubType: "trading_pair_delisting", annTitle: "Bitget to delist the ABC exchange token" }),
  ]), "delisting");
  assert.equal(empty.status, "no_matching_notices");
  assert.equal(empty.coverage, "bounded_query_only");
  assert.equal(empty.notices.length, 0);
  let calls = 0;
  const denied = await mock(async () => { calls += 1; return new Response("", { status: 429, headers: { "Retry-After": "3" } }); });
  assert.equal(denied.status, "unavailable");
  assert.equal(denied.reason, "rate_limited");
  assert.equal(calls, 1);
});

test("capped pagination labels partial coverage and never loops on a repeated cursor", async () => {
  let pages = 0;
  const thisScope = "listing";
  const filled = batch => Array.from({ length: 10 }, (_, i) => {
    const id = String(12560603900000 + batch * 10 + i);
    return row({ annId: id, annUrl: "https://www.bitget.com/en/support/articles/" + id });
  });
  const capped = await mock(async () => resultAt(filled(++pages)), thisScope);
  assert.equal(pages, 4);
  assert.equal(capped.status, "partial");
  assert.equal(capped.reason, "page_limit_reached");
  assert.equal(capped.notices.length, 40);
  assert(capped.notices.every(notice => notice.currentListingStatus === "unverified"));
  let repeated = 0;
  const loop = await mock(async () => { repeated += 1; return resultAt(filled(0)); }, thisScope);
  assert.equal(repeated, 2);
  assert.equal(loop.reason, "cursor_loop_or_missing");
  assert.equal(loop.notices.length, 10);
});

test("no network is attempted for invalid or overly broad windows", async () => {
  let attempted = false;
  const fetcher = async () => { attempted = true; return resultAt([]); };
  const tooBroad = await scanBitgetMarketNotices({ scope: "listing", startMs: startMs - 30 * 86_400_000, endMs, now: () => scanAt, fetcher });
  assert.equal(tooBroad.reason, "invalid_window");
  assert.equal(attempted, false);
});

test("an HTTP 206 does not prove a complete page and decreasing provider clocks halt the scan", async () => {
  const pageOne = Array.from({ length: 10 }, (_, i) => {
    const id = String(12560603900000 + i);
    return row({ annId: id, annUrl: "https://www.bitget.com/en/support/articles/" + id });
  });
  for (const second of [
    () => Response.json({ code: "00000", requestTime: scanAt - 2_000, data: [row()] }, { status: 206 }),
    () => resultAt([row()], scanAt - 3_000),
  ]) {
    let page = 0;
    const state = await mock(async () => ++page === 1 ? resultAt(pageOne) : second());
    assert.equal(state.status, "partial");
    assert.equal(state.reason, "invalid_response");
    assert.equal(state.notices.length, 10);
  }
});

test("an authoritative in-scope ID whose records contradict provenance is withheld either row order", async () => {
  for (const bad of [row({ cTime: String(issuedAt + 1), createdTime: String(issuedAt) }), row({ annUrl: "https://www.bitget.com/support/articles/12560603902622" })]) {
    for (const rows of [[row(), bad], [bad, row()]]) {
      const rejected = await mock(async () => resultAt(rows));
      assert.equal(rejected.status, "partial");
      assert.deepEqual(rejected.notices, []);
      assert.equal(rejected.omitted.conflicting, 1);
    }
  }
});
