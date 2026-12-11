import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const fixtureUrl = new URL("./fixtures/bitget-stock-perp-listing-batches-2026-12-11.json", import.meta.url);
const fixture = JSON.parse(await readFile(fileURLToPath(fixtureUrl), "utf8"));

const expectedBatches = [
  {
    announcementUrl: "https://www.bitget.com/support/articles/12560603902622",
    publishedAt: "2026-12-08T14:55:41+08:00",
    launchDate: "2026-12-08",
    symbols: ["SPYMUSDT", "SPMOUSDT", "AVUVUSDT", "VXUSUSDT", "DAMDUSDT", "NVDUSDT", "ANDDUSDT", "ANUUUSDT"],
  },
  {
    announcementUrl: "https://www.bitget.com/support/articles/12560603902789",
    publishedAt: "2026-12-09T15:31:36+08:00",
    launchDate: "2026-12-09",
    symbols: ["HONUSDT", "QTUMETFUSDT", "NTSKUSDT", "CIBRUSDT"],
  },
];

test("dated Bitget stock-perp announcements match their symbol-specific futures response snapshots", () => {
  assert.equal(fixture.snapshotDate, "2026-12-11");
  assert.equal(fixture.discoveryEndpoint, "https://api.bitget.com/api/v3/market/instruments?category=USDT-FUTURES&symbol={symbol}");

  for (const [index, expected] of expectedBatches.entries()) {
    const batch = fixture.batches[index];
    assert.equal(batch.announcement.publisher, "Bitget");
    assert.equal(batch.announcement.url, expected.announcementUrl);
    assert.equal(batch.announcement.publishedAt, expected.publishedAt);
    assert.equal(new Date(batch.announcement.publishedAt).toISOString(), batch.announcement.publishedAtUtc);
    assert.equal(batch.announcement.launchDate, expected.launchDate);
    assert.equal(batch.announcement.timezone, "UTC+8");
    assert.match(batch.announcement.venueSemantics, /stock perpetual/i);
    assert.equal(batch.announcement.settlementAsset, "USDT");
    assert.deepEqual(batch.announcement.symbols, expected.symbols);
    assert.deepEqual(batch.apiResponses.map((row) => row.symbol), expected.symbols);

    for (const row of batch.apiResponses) {
      assert.equal(row.code, "00000");
      assert.equal(row.category, "USDT-FUTURES");
      assert.equal(row.type, "perpetual");
      assert.equal(row.quoteCoin, batch.announcement.settlementAsset);
      assert.equal(row.marketRegion, "US");
      assert.equal(row.isRwa, "YES");
      assert.equal(row.status, "online");
      assert.ok(["stock", "etf"].includes(row.instrumentType));
      assert.equal(new Date(row.requestTime).toISOString(), row.requestTimeUtc);
      assert.equal(
        fixture.discoveryEndpoint.replace("{symbol}", row.symbol),
        `https://api.bitget.com/api/v3/market/instruments?category=USDT-FUTURES&symbol=${row.symbol}`,
      );
    }
  }
});

test("disputed product identities stay unresolved in the dated source record", () => {
  const [dec8] = fixture.batches;
  const rowsBySymbol = new Map(dec8.apiResponses.map((row) => [row.symbol, row]));
  const conflicts = fixture.sourceConflictNotes;

  assert.notEqual(rowsBySymbol.get("SPYMUSDT").fullName, "SPDR Portfolio S&P 1500 Composite Stock Market ETF");
  assert.equal(rowsBySymbol.get("SPYMUSDT").isin, "US78464A8541");
  assert.equal(conflicts.SPYMUSDT.canonicalUnderlyingId, null);

  assert.match(rowsBySymbol.get("NVDUSDT").fullName, /Short NVDA/);
  assert.equal(conflicts.NVDUSDT.canonicalRiskDirection, null);

  for (const symbol of ["ANDDUSDT", "ANUUUSDT"]) {
    assert.equal(rowsBySymbol.get(symbol).isin, null);
    assert.equal(conflicts["ANDDUSDT/ANUUUSDT"].canonicalUnderlyingIds[symbol], null);
  }
});
