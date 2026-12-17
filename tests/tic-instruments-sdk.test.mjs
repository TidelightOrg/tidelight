import assert from "node:assert/strict";
import test from "node:test";
import { getHip3InstrumentSnapshot } from "../lib/hip3-instrument-catalog.ts";
import { parseOkxInstrumentPayload } from "../lib/okx-instrument-catalog.ts";
import { parseKrakenAssetPairsPayload } from "../lib/kraken-instrument-catalog.ts";
import { buildMarketInstrumentId, isMarketInstrumentDescriptorV1 } from "../lib/market-instrument-schema.ts";
import { indexMarketInstruments, marketInstrumentId } from "../sdk/typescript/src/instruments.ts";
import { syntheticKrakenAssetPairsEnvelope, syntheticKrakenOnlinePair } from "./fixtures/kraken-instruments.mjs";
import { syntheticOkxEnvelope, syntheticOkxSpotRow, syntheticOkxSwapRow } from "./fixtures/okx-instruments.mjs";

test("SDK identities agree with the registry, including null segments, separators and exact Unicode", () => {
  for (const identity of [
    { providerId: " Venue ", venueId: null, venueProductId: null, nativeInstrumentId: "é:📊 " },
    { providerId: "A:B", venueId: "North", venueProductId: " Spot ", nativeInstrumentId: "a:%20/b" },
    { providerId: "North", venueId: "ΧΩRA", venueProductId: "hip3:x", nativeInstrumentId: "x:Zn" },
  ]) assert.equal(marketInstrumentId(identity), buildMarketInstrumentId(identity));
});

test("SDK retains independent venue descriptors from the synthetic OKX, Kraken and HIP-3 adapters", async () => {
  const observedAtMs = Date.parse("2026-12-17T00:00:00Z");
  const okx = [syntheticOkxSpotRow, syntheticOkxSwapRow].map(row => parseOkxInstrumentPayload({
    productType: row.instType, observedAtMs, payload: syntheticOkxEnvelope([row]),
  }));
  const kraken = parseKrakenAssetPairsPayload({
    observedAtMs, payload: syntheticKrakenAssetPairsEnvelope({ [syntheticOkxSpotRow.instId]: syntheticKrakenOnlinePair }),
  });
  const responses = [
    [null, { name: "sim", deployer: "0x" + "ab".repeat(20), oracleUpdater: null }],
    { collateralToken: 0, universe: [{ name: "sim:ABC", szDecimals: 3, maxLeverage: 12, marginTableId: 12, onlyIsolated: true, marginMode: "noCross" }] },
  ];
  const hip3 = await getHip3InstrumentSnapshot({
    dex: "sim", now: () => observedAtMs, fetcher: async () => Response.json(responses.shift()),
  });
  const descriptors = [...okx, kraken, hip3].map(snapshot => snapshot.instruments[0].instrument);
  const index = indexMarketInstruments(descriptors);
  assert.equal(index.size, 4);
  for (const row of descriptors) {
    assert.ok(isMarketInstrumentDescriptorV1(row));
    const ref = index.get(row);
    assert.equal(ref.id, row.id);
    assert.equal(ref.underlying, null);
    assert.equal(ref.venueStatus, row.venueStatus);
    assert.deepEqual(ref.riskFlags, row.riskFlags);
    assert.deepEqual(ref.evidence, row.evidence);
  }
  assert.notEqual(index.get(descriptors[0]).id, index.get(descriptors[2]).id);
});
