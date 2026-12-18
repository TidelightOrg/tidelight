import assert from "node:assert/strict";
import test from "node:test";
import { loadTokenPulsePrimaryEvidence, tokenPulsePrimaryEvidence, tokenPulseRealityTicker } from "../lib/token-pulse-primary.ts";

const filing = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/filing.htm";
const asOf = Date.parse("2026-11-19T00:00:00Z");
const publishedAt = "2026-11-17T21:20:51Z";
const reference = {
  title: "Bitget reference: RNVDAUSDT tracks NVDA", url: "https://api.bitget.com/api/v3/reality/market/stock-info?symbol=RNVDAUSDT",
  publisher: "Bitget", publishedAt: null, snippet: "Synthetic exact product mapping.", via: "Official source",
};
const issuer = {
  ticker: "NVDA", cik: "0001045810", companyName: "NVIDIA fixture", issuerRecordMatchCount: 1, issuerIdentityVerified: true,
  retrievedAt: "2026-11-19T00:00:00Z",
};
const initial = {
  token: "rNVDA", reference, issuer, asOf, checkedAt: asOf,
  earnings: {
    latestNoticeAt: publishedAt, latestPublishedReportEnd: "2026-10-25",
    release: { publishedAt, url: filing, periodEnd: "2026-10-25", fiscal: null,
      revenue: { value: 123e9, qoq: { value: 4, direction: "up" } } },
    sources: [{ title: "Latest fixture filing", url: filing, publisher: "SEC EDGAR", publishedAt,
      snippet: "Synthetic reported value and growth for tests only.", via: "Official source" }],
  },
};

test("typed rNVDA issuer evidence leads with exact dated reported change and separates token market facts", () => {
  const model = tokenPulsePrimaryEvidence(initial);
  assert.ok(model);
  assert.equal(model.publishedAt, publishedAt);
  assert.equal(model.symbol, "RNVDAUSDT");
  assert.equal(model.historical, false);
  assert.match(model.overview, /Nov 17, 2026/);
  assert.match(model.overview, /\$123B/);
  assert.match(model.overview, /4%/);
  assert.match(model.significance, /not how rNVDA moved/);
  assert.match(model.significance, /price, liquidity, availability, or reaction/);
  assert.deepEqual(model.filingUrls, [filing]);
  assert.deepEqual(model.sources.map(x => x.url), [filing, reference.url]);
});

test("date handling distinguishes historical issuer context and an unproven prior-period comparison", () => {
  const checkedAt = Date.parse("2026-12-18T00:00:00Z");
  const data = { ...initial, asOf: checkedAt, checkedAt, issuer: { ...issuer, retrievedAt: new Date(checkedAt).toISOString() },
    earnings: { ...initial.earnings, release: { ...initial.earnings.release, revenue: { value: 123e9 } } } };
  const model = tokenPulsePrimaryEvidence(data);
  assert.ok(model);
  assert.equal(model.historical, true);
  assert.match(model.overview, /earnings release cited here is more than 14 days old/);
  assert.match(model.overview, /Nov 17, 2026/);
  assert.match(model.overview, /did not establish a comparable prior-period revenue change/);
});

test("historical earnings wording does not deny a recent periodic filing", () => {
  const checkedAt = Date.parse("2026-12-18T00:00:00Z");
  const model = tokenPulsePrimaryEvidence({
    ...initial, asOf: checkedAt, checkedAt, issuer: { ...issuer, retrievedAt: new Date(checkedAt).toISOString() },
    earnings: { ...initial.earnings, latestPublishedReportAt: "2026-12-09T21:41:29Z" },
  });
  assert.ok(model);
  assert.equal(model.historical, true);
  assert.doesNotMatch(model.overview, /no verified new issuer filing/i);
  assert.match(model.overview, /earnings release cited here is more than 14 days old/);
  assert.match(model.overview, /later periodic filing.*Dec 9, 2026/);
  assert.deepEqual(model.filingUrls, [filing]);
});

test("exact r-token and issuer identity are required before asserting an equity connection", () => {
  for (const token of ["NVDAUSDT", "NVDA", "RDDT", "rNVDA competitor", "crypto NVIDIA"]) {
    assert.equal(tokenPulseRealityTicker(token), null);
    assert.equal(tokenPulsePrimaryEvidence({ ...initial, token }), null);
  }
  assert.equal(tokenPulseRealityTicker("RNVDAUSDT"), "NVDA");
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, reference: null }), null);
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, issuer: { ...issuer, ticker: "AMD" } }), null);
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, reference: { ...reference, url: reference.url.replace("RNVDAUSDT", "NVDAUSDT") } }), null);
});

test("future, conflicting, retracted, or mismatched authority cannot become a current fact", () => {
  const base = initial.earnings;
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, asOf: Date.parse("2026-11-17T21:20:50Z") }), null);
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, earnings: { ...base, latestNoticeAt: "2026-11-18T12:00:00Z" } }), null);
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, earnings: { ...base, latestPublishedReportEnd: "2026-10-30" } }), null);
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, earnings: { ...base, sources: [{ ...base.sources[0], publisher: "Publisher syndicate" }] } }), null);
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, earnings: { ...base, sources: [{ ...base.sources[0], publishedAt: null }] } }), null);
  const foreign = filing.replace("/1045810/", "/9999999/");
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, earnings: { ...base, release: { ...base.release, url: foreign },
    sources: [{ ...base.sources[0], url: foreign }] } }), null);
});

test("duplicate sources are not independent evidence and conflicting copies fail closed", () => {
  const base = initial.earnings, original = base.sources[0];
  const deduped = tokenPulsePrimaryEvidence({ ...initial, earnings: { ...base, sources: [original, { ...original }] } });
  assert.deepEqual(deduped.sources.map(x => x.url), [filing, reference.url]);
  assert.equal(tokenPulsePrimaryEvidence({ ...initial, earnings: { ...base, sources: [original, { ...original, snippet: "Contradicting fixture copy" }] } }), null);
});

test("the primary loader rejects unverified and expired links before SEC or earnings fetch", async () => {
  let reads = 0;
  const lookups = { reference: async () => null, sec: async () => { reads++; return { issuer, earnings: initial.earnings }; } };
  assert.equal(await loadTokenPulsePrimaryEvidence("rNVDA", asOf, lookups), null);
  assert.equal(await loadTokenPulsePrimaryEvidence("NVDAUSDT", asOf, lookups), null);
  assert.equal(await loadTokenPulsePrimaryEvidence("rNVDA", asOf, { ...lookups, reference: () => new Promise(() => {}) }, 1), null);
  assert.equal(await loadTokenPulsePrimaryEvidence("rNVDA", asOf, { ...lookups, reference: async () => ({ ...reference, publisher: "unverified" }) }), null);
  assert.equal(reads, 0);
});
