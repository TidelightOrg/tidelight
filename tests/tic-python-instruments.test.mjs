import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildMarketInstrumentId, isMarketInstrumentDescriptorV1 } from "../lib/market-instrument-schema.ts";
import { indexMarketInstruments, marketInstrumentId } from "../sdk/typescript/src/instruments.ts";

const fixtures = JSON.parse(readFileSync(new URL("../sdk/python/tests/instrument-cases.json", import.meta.url), "utf8"));
const rows = fixtures.identities.map(identity => ({ ...identity, ...fixtures.common }));

test("Python fixture IDs match both the TypeScript SDK and the canonical registry", () => {
  const index = indexMarketInstruments(rows);
  assert.equal(index.size, rows.length);
  for (const row of rows) {
    assert.ok(isMarketInstrumentDescriptorV1(row));
    assert.equal(buildMarketInstrumentId(row), row.id);
    assert.equal(marketInstrumentId(row), row.id);
    assert.deepEqual(index.get(row).evidence, fixtures.common.evidence);
  }
  assert.deepEqual(index.forUnderlying("example:issuer-42").map(row => row.id), rows.map(row => row.id));
});

test("invalid Python fixture identities and provenance fail closed on both Node paths", () => {
  const invalid = [
    ...fixtures.invalid.map(patch => ({ ...rows[0], ...patch })),
    ...fixtures.invalidEvidence.map(patch => ({ ...rows[0], evidence: [{ ...fixtures.common.evidence[0], ...patch }] })),
  ];
  for (const row of invalid) {
    assert.equal(isMarketInstrumentDescriptorV1(row), false);
    assert.throws(() => indexMarketInstruments([row]), TypeError);
  }
});
