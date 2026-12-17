import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { applyBitgetCatalogObservation } from "../lib/bitget-listing-observations.ts";
import { scanBitgetMarketNotices } from "../lib/bitget-market-notices.ts";
import { buildBitgetListingEvidenceReport } from "../lib/bitget-listing-evidence-report.ts";
import { syntheticInstrument } from "./fixtures/market-instrument-registry.mjs";

const base = Date.parse("2026-12-09T10:00:00Z");
const at = offset => base + offset * 60_000;
const iso = offset => new Date(at(offset)).toISOString();
const native = "CIBRUSDT";
const sourceUrl = (category, symbol = native) => `https://api.bitget.com/api/v3/market/instruments?category=${category}&symbol=${symbol}`;
const article = "12560603902789";
const providerNotice = (extra = {}) => ({
  annId: article, annType: "coin_listings", annSubType: "futures", language: "en_US",
  annTitle: "Bitget announces USDT-M stock perps CIBRUSDT listing",
  annUrl: `https://www.bitget.com/support/articles/${article}`, createdTime: String(at(0)), ...extra,
});
const catalogRow = (category, status, clock, other = {}) => ({ instrument: syntheticInstrument({
  providerId: "bitget", venueId: "bitget", venueProductId: category, nativeInstrumentId: native,
  instrumentType: category === "SPOT" ? "reality_token" : "us_etf_perpetual", venueStatus: status, quoteCurrency: "USDT",
  evidence: [{ kind: "catalog", publisher: "Bitget", sourceUrl: sourceUrl(category), recordId: `${category}:${native}`,
    observedAt: iso(clock), providerTimestamp: iso(clock), effectiveAt: iso(45) }], ...other,
}) });
function observe(prior, rows, clock) {
  return applyBitgetCatalogObservation(prior, { sourceStatus: { spot: "available", usdtFutures: "available", reality: "stale" },
    instruments: rows, integrity: { SPOT: "clear", "USDT-FUTURES": "clear" } }, at(clock)).state;
}
async function scan(rows, scope = "listing", status = 200) {
  return scanBitgetMarketNotices({ scope, startMs: at(-300), endMs: at(10), now: () => at(11),
    fetcher: async () => Response.json({ code: "00000", requestTime: at(11), data: rows }, { status }) });
}

test("joins captured official listing-category notices to only the exact named product and keeps separate clocks", async () => {
  const scans = [await scan([providerNotice()])];
  const state = observe(null, [catalogRow("SPOT", "offline", 12), catalogRow("USDT-FUTURES", "online", 13)], 13);
  const result = buildBitgetListingEvidenceReport({ scans, state, asOfMs: at(14) });
  assert.equal(result.records.length, 1);
  assert.deepEqual(result.coverage[0].window, { from: iso(-300), through: iso(10) });
  const row = result.records[0];
  assert.equal(row.scope, "USDT-FUTURES");
  assert.equal(row.notice.publishedAt, iso(0));
  assert.equal(row.notice.effectiveAt, null);
  assert.equal(row.catalog.status, "online");
  assert.equal(row.catalog.sourceUrl, sourceUrl("USDT-FUTURES"));
  assert.equal(row.catalog.observedAt, iso(13));
  assert.equal(row.catalog.reportedLaunchAt, iso(45));
  assert.equal(row.catalog.recency, "current_captured_scope");
  assert.equal(row.temporalRelation, "catalog_observation_on_or_after_release");
  assert.equal(row.listingOutcome, "unverified");
  assert.equal(row.delistingOutcome, "unverified");
  assert.equal(row.executionEligibility, "unverified");
});

test("legacy display time has no release ordering; stock update is never treated as listing or delisting", async () => {
  const listing = await scan([providerNotice({ createdTime: undefined, cTime: String(at(0)) })]);
  const update = await scan([providerNotice({ annId: "20", annType: "product_updates", annSubType: "stock_futures",
    annTitle: "Limits changed for CIBRUSDT", annUrl: "https://www.bitget.com/support/articles/20" })], "stock_futures_updates");
  const state = observe(null, [catalogRow("USDT-FUTURES", "listed", 12)], 12);
  const result = buildBitgetListingEvidenceReport({ scans: [listing, update], state, asOfMs: at(14) });
  const notice = result.records.find(x => x.notice.kind === "listing_announcement");
  assert.equal(notice.temporalRelation, "notice_release_clock_unverified");
  assert.equal(notice.notice.publishedAt, null);
  assert.equal(notice.catalog.status, "listed_not_open");
  assert.equal(result.records.find(x => x.notice.id === "20").notice.kind, "stock_futures_update_announcement");
  assert.ok(result.records.every(x => x.listingOutcome === "unverified" && x.delistingOutcome === "unverified"));
});

test("expired last-good and absence do not become current; no delisting is inferred for offline", async () => {
  const titled = providerNotice({ annType: "symbol_delisting", annSubType: "trading_pair_delisting",
    annTitle: "Bitget to delist USDT-M stock futures CIBRUSDT" });
  const scans = [await scan([titled], "delisting")];
  const previous = observe(null, [catalogRow("USDT-FUTURES", "offline", 12)], 12);
  const hadOffline = buildBitgetListingEvidenceReport({ scans, state: previous, asOfMs: at(13) }).records[0];
  assert.equal(hadOffline.catalog.status, "offline_or_maintenance");
  assert.equal(hadOffline.delistingOutcome, "unverified");
  const newer = catalogRow("USDT-FUTURES", "online", 14);
  newer.instrument = syntheticInstrument({ ...newer.instrument, nativeInstrumentId: "OTHERUSDT", id: "bitget:bitget:USDT-FUTURES:OTHERUSDT",
    evidence: [{ ...newer.instrument.evidence[0], sourceUrl: sourceUrl("USDT-FUTURES", "OTHERUSDT"), recordId: "USDT-FUTURES:OTHERUSDT" }] });
  const state = observe(previous, [newer], 14);
  const old = buildBitgetListingEvidenceReport({ scans, state, asOfMs: at(15) }).records[0];
  assert.equal(old.catalog.recency, "last_known_only");
  assert.equal(old.catalog.observedAt, iso(12));
  assert.equal(old.delistingOutcome, "unverified");
  assert.equal(buildBitgetListingEvidenceReport({ scans, state: previous, asOfMs: at(43) }).records[0].catalog.recency, "last_known_only");
  assert.equal(buildBitgetListingEvidenceReport({ scans, state: null, asOfMs: at(15) }).records[0].catalog, null);
});

test("unclear delisting scope, incompatible instrument types, forged references and one-sided clocks cannot establish catalog evidence", async () => {
  const notSpecific = providerNotice({ annType: "symbol_delisting", annSubType: "trading_pair_delisting",
    annTitle: "Bitget will remove the stock tokens and futures CIBRUSDT" });
  const scans = [await scan([notSpecific], "delisting")];
  const state = observe(null, [catalogRow("SPOT", "online", 12), catalogRow("USDT-FUTURES", "offline", 13)], 13);
  const unclear = buildBitgetListingEvidenceReport({ scans, state, asOfMs: at(14) }).records[0];
  assert.equal(unclear.scope, null);
  assert.equal(unclear.catalog, null);
  assert.equal(unclear.match, "notice_scope_unresolved");
  const listing = [await scan([providerNotice()])];
  const futureUnavailable = buildBitgetListingEvidenceReport({ scans: listing, state, asOfMs: at(12) }).records[0];
  assert.equal(futureUnavailable.catalog, null);
  const exactId = Object.keys(state.lastGoodEntries).find(x => x.includes("USDT-FUTURES"));
  for (const invalidate of [
    entry => { entry.instrument.instrumentType = "crypto_perpetual"; },
    entry => { entry.instrument.evidence[0].sourceUrl += "&x=1"; },
    entry => { entry.instrument.evidence[0].providerTimestamp = iso(11); },
  ]) {
    const changed = structuredClone(state);
    invalidate(changed.lastGoodEntries[exactId]);
    const result = buildBitgetListingEvidenceReport({ scans: listing, state: changed, asOfMs: at(14) });
    assert.equal(result.records[0].catalog, null);
    assert.equal(result.records[0].match, "catalog_entry_rejected");
  }
});

test("conflicting same-ID material from local files is quarantined; failed coverage is explicit", async () => {
  const first = await scan([providerNotice()]);
  const conflicting = structuredClone(first);
  conflicting.notices[0].title = "Bitget announces stock futures CIBRUSDT and SPYMUSDT";
  conflicting.notices[0].mentionedContracts.push("SPYMUSDT");
  const bad = structuredClone(first);
  bad.notices[0].source.url += "?key=hidden";
  const result = buildBitgetListingEvidenceReport({ scans: [first, conflicting, await scan([], "delisting", 429), bad], state: null, asOfMs: at(14) });
  assert.equal(result.records.length, 0);
  assert.equal(result.omitted.conflictingNoticeIds, 1);
  assert.equal(result.omitted.invalidNotices, 1);
  assert.equal(result.coverage[2].status, "unavailable");
  assert.equal(result.confirmedListings, 0);
  assert.equal(result.confirmedDelistings, 0);
});


test("a malformed official record ID is withheld in both orders, and a capture cannot move the query window", async () => {
  const first = await scan([providerNotice()]);
  const broken = structuredClone(first);
  broken.notices[0].source.url += "?key=must-not-leak";
  for (const scans of [[first, broken], [broken, first]]) {
    const report = buildBitgetListingEvidenceReport({ scans, state: null, asOfMs: at(14) });
    assert.equal(report.records.length, 0);
    assert.deepEqual(report.omitted, { invalidNotices: 1, conflictingNoticeIds: 1 });
    assert.doesNotMatch(JSON.stringify(report), /must-not-leak/);
  }
  first.window = { from: iso(-300), through: iso(20) };
  assert.throws(() => buildBitgetListingEvidenceReport({ scans: [first], state: null, asOfMs: at(14) }), /window/);
});

test("CLI reads local files only, preserves state and distinguishes complete from partial coverage", async () => {
  const dir = await mkdtemp(join(tmpdir(), "bitget-evidence-report-test-"));
  try {
    const stateFile = join(dir, "state.json"), noticesFile = join(dir, "notices.json"), badFile = join(dir, "link.json");
    const state = JSON.stringify(observe(null, [catalogRow("USDT-FUTURES", "online", 13)], 13));
    await writeFile(stateFile, state);
    await writeFile(noticesFile, JSON.stringify(await scan([providerNotice()])));
    const command = (path, time = iso(14)) => spawnSync(process.execPath,
      ["scripts/report-bitget-listing-evidence.mjs", "--as-of", time, "--state", stateFile, path], { encoding: "utf8", timeout: 8_000 });
    const complete = command(noticesFile);
    assert.equal(complete.status, 0, complete.stderr);
    assert.equal(JSON.parse(complete.stdout).records[0].match, "exact_catalog_identity");
    await writeFile(noticesFile, JSON.stringify(await scan([], "delisting", 429)));
    const partial = command(noticesFile);
    assert.equal(partial.status, 1);
    assert.equal(JSON.parse(partial.stdout).coverage[0].status, "unavailable");
    await symlink(noticesFile, badFile);
    assert.equal(command(badFile).status, 1);
    assert.equal(command(noticesFile, "2026-02-30T00:00:00.000Z").status, 2);
    assert.equal(await readFile(stateFile, "utf8"), state);
  } finally { await rm(dir, { recursive: true, force: true }); }
});


test("a skew-tolerant provider receipt cannot enter a report before its own UTC clock", async () => {
  const advanced = await scanBitgetMarketNotices({ scope: "listing", startMs: at(-300), endMs: at(10), now: () => at(11),
    fetcher: async () => Response.json({ code: "00000", requestTime: at(13), data: [providerNotice()] }) });
  const early = buildBitgetListingEvidenceReport({ scans: [advanced], state: null, asOfMs: at(12) });
  assert.equal(early.records.length, 0);
  assert.equal(early.omitted.invalidNotices, 1);
  const exact = buildBitgetListingEvidenceReport({ scans: [advanced], state: null, asOfMs: at(13) });
  assert.equal(exact.records[0].notice.providerResponseAt, iso(13));
});
