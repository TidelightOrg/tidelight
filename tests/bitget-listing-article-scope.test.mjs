import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildBitgetListingEvidenceReport } from "../lib/bitget-listing-evidence-report.ts";
import { scanBitgetMarketNotices } from "../lib/bitget-market-notices.ts";
import { applyBitgetCatalogObservation } from "../lib/bitget-listing-observations.ts";
import { syntheticInstrument } from "./fixtures/market-instrument-registry.mjs";

const t = Date.parse("2026-12-09T10:00:00Z");
const time = n => new Date(t + n * 60_000).toISOString();
const title = "Bitget Announcement on the Listing of DEMOUSDT and OTHERUSDT Stock Perps";
const proof = overrides => ({
  schema: "tidelight.bitget-listing-article-scope/v1", articleId: "12345", title,
  url: "https://www.bitget.com/support/articles/12345", reviewedAt: time(9), market: "stock_perpetual", settlementAsset: "USDT",
  tableRootSymbols: ["OTHER", "DEMO"], bodyNativeSymbols: ["DEMOUSDT", "OTHERUSDT"], ...overrides,
});
function notices(subtype = "futures", type = "coin_listings", scope = "listing", annTitle = title) {
  return scanBitgetMarketNotices({ scope, startMs: t - 60_000, endMs: t + 300_000, now: () => t + 6 * 60_000,
    fetcher: async () => Response.json({ code: "00000", requestTime: t + 6 * 60_000, data: [{
      annId: "12345", annTitle, language: "en_US", annType: type, annSubType: subtype,
      annUrl: "https://www.bitget.com/en/support/articles/12345", cTime: String(t),
    }] }) });
}
function catalog() {
  const instruments = ["USDT-FUTURES", "SPOT"].map(category => ({ instrument: syntheticInstrument({ providerId: "bitget", venueId: "bitget", venueProductId: category,
    nativeInstrumentId: "DEMOUSDT", instrumentType: category === "SPOT" ? "reality_token" : "us_stock_perpetual", quoteCurrency: "USDT", venueStatus: "online",
    evidence: [{ kind: "catalog", publisher: "Bitget", sourceUrl: `https://api.bitget.com/api/v3/market/instruments?category=${category}&symbol=DEMOUSDT`,
      recordId: `${category}:DEMOUSDT`, observedAt: time(8), providerTimestamp: time(8), effectiveAt: null }],
  }) }));
  return applyBitgetCatalogObservation(null, { instruments, integrity: { SPOT: "clear", "USDT-FUTURES": "clear" },
    sourceStatus: { spot: "available", usdtFutures: "available", reality: "unavailable" } }, Date.parse(time(8))).state;
}
const report = async (proofs, overrides = {}) => buildBitgetListingEvidenceReport({ scans: [await notices()], state: catalog(),
  asOfMs: Date.parse(time(12)), articleScopes: proofs, ...overrides });

test("an explicitly sourced stock-perp USDT settlement table completes only the matching native product scope", async () => {
  const none = await report([]);
  assert.equal(none.records[0].scope, null);
  const result = await report([proof()]);
  const named = result.records.find(x => x.symbol === "DEMOUSDT");
  assert.equal(named.scope, "USDT-FUTURES");
  assert.equal(named.scopeBasis, "supplied_public_article_terms");
  assert.equal(named.scopeEvidence.url, proof().url);
  assert.equal(named.scopeEvidence.reviewedAt, time(9));
  assert.equal(named.scopeEvidence.provenance, "operator_supplied_not_independently_authenticated");
  assert.equal(named.catalog.category, "USDT-FUTURES");
  assert.equal(named.catalog.status, "online");
  assert.equal(named.temporalRelation, "notice_release_clock_unverified");
  assert.equal(named.listingOutcome, "unverified");
  assert.equal(named.executionEligibility, "unverified");
  assert.equal(result.confirmedListings, 0);
  assert.equal(result.records.find(x => x.symbol === "OTHERUSDT").catalog, null);
});

test("unsafe source references, future reviews, settlement or exact series mismatches cannot qualify an article", async () => {
  for (const choices of [
    { url: "https://www.bitget.com.attacker.invalid/support/articles/12345" }, { url: "https://www.bitget.com/support/articles/12345?x=private" },
    { url: "https://www.bitget.com/support/articles/67890" }, { reviewedAt: time(13) }, { settlementAsset: "USDC" },
    { title: title.replace("OTHERUSDT", "WRONGUSDT") }, { tableRootSymbols: ["DEMO", "WRONG"] },
    { tableRootSymbols: ["DEMO", "DEMO"] }, { bodyNativeSymbols: ["DEMOUSDT", "OTHERUSDT", "THIRDUSDT"] },
    { bodyNativeSymbols: ["DEMOUSDT", " OTHERUSDT"] }, { market: "spot" },
  ]) {
    const result = await report([proof(choices)]);
    assert.ok(result.records.every(x => x.scope === null && x.scopeEvidence === null), JSON.stringify(choices));
    assert.equal(result.articleScopeValidation.invalid + result.articleScopeValidation.unmatched, 1, JSON.stringify(choices));
    assert.doesNotMatch(JSON.stringify(result), /private|attacker/);
  }
});

test("contradictory local reviews are quarantined in both orders and cannot override listing metadata", async () => {
  const contradictory = proof({ settlementAsset: "USDC" });
  for (const captures of [[proof(), contradictory], [contradictory, proof()]]) {
    const result = await report(captures);
    assert.equal(result.articleScopeValidation.conflictingArticleIds, 1);
    assert.ok(result.records.every(x => x.scope === null));
  }
  const spot = await report([proof()], { scans: [await notices("spot")] });
  assert.ok(spot.records.every(x => x.scope === null || x.scope === "SPOT"));
  assert.ok(spot.records.every(x => x.scopeBasis !== "supplied_public_article_terms"));
  const update = await report([proof()], { scans: [await notices("stock_futures", "product_updates", "stock_futures_updates")] });
  assert.ok(update.records.every(x => x.scope === null));
});

test("CLI accepts bounded explicit article captures without writing source files or widening timestamps", async () => {
  const dir = await mkdtemp(join(tmpdir(), "bitget-article-scope-"));
  try {
    const state = join(dir, "state.json"), scan = join(dir, "scan.json"), article = join(dir, "article.json");
    await writeFile(state, JSON.stringify(catalog()));
    await writeFile(scan, JSON.stringify(await notices()));
    await writeFile(article, JSON.stringify(proof()));
    const args = ["scripts/report-bitget-listing-evidence.mjs", "--as-of", time(12), "--state", state, scan, "--article-scope", article];
    const watched = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 8_000 });
    assert.equal(watched.status, 0, watched.stderr);
    assert.equal(JSON.parse(watched.stdout).articleScopeValidation.used, 1);
    const bad = spawnSync(process.execPath, args.slice(0, -1), { encoding: "utf8", timeout: 8_000 });
    assert.equal(bad.status, 2);
  } finally { await rm(dir, { force: true, recursive: true }); }
});


test("mixed futures and settlement markers cannot resolve either a native notice or a reviewed article", async () => {
  for (const suffix of [" USDC-M", " Coin-M", " USDC-margined", " settled in USDC", " and THIRDUSDC", " USDT-M and USDC-M",
    " USDT-M with settlement currency: USDC", " settled in USDT or USDC"]) {
    const conflicting = title + suffix;
    const result = await report([proof({ title: conflicting })], { scans: [await notices("futures", "coin_listings", "listing", conflicting)] });
    assert.ok(result.records.length > 0, suffix);
    assert.ok(result.records.every(x => x.scope === null && x.scopeEvidence === null), suffix);
    assert.equal(result.articleScopeValidation.invalid, 1, suffix);
  }
  const clean = title + " USDT-M";
  const exact = await report([], { scans: [await notices("futures", "coin_listings", "listing", clean)] });
  assert.ok(exact.records.every(x => x.scope === "USDT-FUTURES" && x.scopeBasis === "notice_product_scope"));
});
