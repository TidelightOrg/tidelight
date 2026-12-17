import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bitgetFundFocus } from "../lib/bitget-fund-focus.ts";
import { searchBitgetCatalog } from "../lib/bitget-catalog-search.ts";
import { getBitgetInstrumentCatalog, resetBitgetInstrumentCatalogCache } from "../lib/bitget-instrument-catalog.ts";

const snapshots = JSON.parse(readFileSync(new URL("./fixtures/bitget-stock-perp-listing-batches-2026-12-11.json", import.meta.url), "utf8"));
const contracts = snapshots.batches.flatMap(batch => batch.apiResponses);
const observedAt = Date.parse("2026-12-11T16:10:00Z");
resetBitgetInstrumentCatalogCache();
const { instruments } = await getBitgetInstrumentCatalog({
  forceRefresh: true,
  now: () => observedAt,
  fetcher: async url => Response.json({
    code: "00000", requestTime: observedAt,
    data: new URL(url).searchParams.get("category") === "USDT-FUTURES" ? contracts : [],
  }),
});
const bySymbol = symbol => instruments.find(row => row.instrument.nativeInstrumentId === symbol);
const symbols = rows => rows.map(row => row.instrument.nativeInstrumentId);

test("issuer fund focus is distinct from Bitget sector, eligibility, risk and source metadata", () => {
  const before = structuredClone(instruments);
  const expected = [
    ["AVUVUSDT", "US small-cap value", "www.avantisinvestors.com"],
    ["CIBRUSDT", "Cybersecurity", "www.ftportfolios.com", "symbolType"],
    ["QTUMETFUSDT", "Quantum computing and machine learning", "www.defianceetfs.com", "symbolType"],
    ["SPMOUSDT", "US equity momentum", "www.invesco.com", "issuer"],
    ["SPYMUSDT", "US large-cap equities", "www.ssga.com", "index"],
    ["VXUSUSDT", "International equities (ex-US)", "institutional.vanguard.com"],
  ];
  assert.equal(instruments.length, 12);
  assert.deepEqual(symbols(instruments.filter(bitgetFundFocus)), expected.map(row => row[0]));
  for (const [symbol, label, domain, conflict] of expected) {
    const row = bySymbol(symbol);
    const fund = bitgetFundFocus(row);
    assert.equal(fund.label, label);
    assert.equal(new URL(fund.issuerUrl).hostname, domain);
    assert.equal(new URL(fund.issuerUrl).protocol, "https:");
    assert.equal(fund.conflict, conflict);
    const notice = snapshots.batches.find(batch => batch.announcement.symbols.includes(symbol)).announcement;
    assert.equal(new URL(fund.listingUrl).pathname.split("/").pop(), new URL(notice.url).pathname.split("/").pop());
    assert.equal(row.instrument.sector, null);
    assert.ok(row.instrument.riskFlags.includes("eligibility_unverified"));
  }
  assert.equal(bitgetFundFocus(bySymbol("QTUMETFUSDT")).ticker, "QTUM");
  assert.deepEqual(instruments, before);
});

test("fund matches require the exact record, raw identity, descriptor and verified ETF ISIN together", () => {
  const invalid = [
    ["instrument", { id: "bitget:bitget:USDT-FUTURES:QTUMUSDT", providerId: "other", venueId: "other", venueProductId: "SPOT",
      nativeInstrumentId: "QTUMUSDT", instrumentType: "crypto_perpetual", underlying: null, baseUnit: "QTUM",
      quoteCurrency: "USD", priceUnit: "USD", settlementCurrency: "USD" }],
    ["instrument.underlying", { assetClass: "equity", assetId: "isin:US33734X8469", symbol: "QTUM" }],
    ...["sourceRecord", "sourceRecord.rawProviderRecord"].map(path => [path, {
      category: "SPOT", symbol: "QTUMUSDT", baseCoin: "QTUM", quoteCoin: "USD", type: "delivery",
      isin: null, instrumentType: "stock", symbolType: "metal", marketRegion: "HK", isRwa: "NO",
    }]),
    ["sourceRecord", { rawProviderRecord: null }],
    ["sourceRecord.rawProviderRecord", { duplicateProviderRecords: [{ isin: "US33734X8469" }] }],
  ];
  for (const [path, fields] of invalid) {
    for (const [key, value] of Object.entries(fields)) {
      const row = structuredClone(bySymbol("QTUMETFUSDT"));
      path.split(".").reduce((obj, field) => obj[field], row)[key] = value;
      assert.equal(bitgetFundFocus(row), null, path + "." + key);
      assert.deepEqual(searchBitgetCatalog([row], "machine learning"), []);
    }
  }
});

test("only known conflicts are described and legacy flags are not assumed to last", () => {
  const row = structuredClone(bySymbol("CIBRUSDT"));
  row.sourceRecord.symbolType = row.sourceRecord.rawProviderRecord.symbolType = "stock";
  assert.equal(bitgetFundFocus(row).conflict, undefined);
  const unexpected = structuredClone(bySymbol("VXUSUSDT"));
  unexpected.sourceRecord.symbolType = unexpected.sourceRecord.rawProviderRecord.symbolType = "crypto";
  assert.equal(bitgetFundFocus(unexpected), null);
});

test("fund terms and bilingual labels are searchable after exact native and issuer matches", () => {
  for (const [query, id] of [
    ["  machine Learning ", "QTUMETFUSDT"], ["网络安全", "CIBRUSDT"], ["International equities", "VXUSUSDT"],
    ["small-cap value", "AVUVUSDT"], ["Invesco", "SPMOUSDT"], ["State Street", "SPYMUSDT"],
    ["美股动量", "SPMOUSDT"], ["large cap", "SPYMUSDT"],
  ]) assert.deepEqual(symbols(searchBitgetCatalog(instruments, query)), [id], query);
  const direct = structuredClone(bySymbol("HONUSDT"));
  direct.sourceRecord.fullName = "Machine Learning";
  assert.deepEqual(symbols(searchBitgetCatalog([bySymbol("QTUMETFUSDT"), direct], "machine learning")), ["HONUSDT", "QTUMETFUSDT"]);
  assert.deepEqual(symbols(searchBitgetCatalog([bySymbol("QTUMETFUSDT"), direct], "machine learning", "descending")), ["QTUMETFUSDT", "HONUSDT"]);
});
