import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const stub = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return stub("export const NextResponse = { json: (body, init) => Response.json(body, init) };");
  if (specifier === "@/lib/supabase/server") return stub("export const createClient = async () => globalThis.tokenPulseRouteTest.db;");
  if (specifier === "@/lib/ai-fallback") return stub(`
    export const configuredAiProviders = () => globalThis.tokenPulseRouteTest.provider ? [{ label: "fixture" }] : [];
    export const aiJsonWithFallback = async (...args) => globalThis.tokenPulseRouteTest.synthesize(...args);
  `);
  if (specifier === "@/lib/token-pulse-bitget-reference") return stub("export const getTokenPulseBitgetReference = async ticker => globalThis.tokenPulseRouteTest.reference(ticker);");
  if (specifier === "@/lib/research-answer-sec") return stub("export const getTokenPulseSecEvidence = async ticker => globalThis.tokenPulseRouteTest.sec(ticker);");
  if (specifier === "@/lib/research-answer" || specifier === "@/lib/token-pulse-primary") {
    return { url: new URL("../lib/" + specifier.split("/").at(-1) + ".ts", import.meta.url).href, shortCircuit: true };
  }
  if (specifier === "@/lib/token-pulse-sources") return {
    url: new URL("../lib/token-pulse-sources.ts", import.meta.url).href, shortCircuit: true,
  };
  return nextResolve(specifier, context);
} });
const { POST } = await import("../app/api/research/token-pulse/route.ts?provider-mode-test");
hooks.deregister();

const fixtureUrl = "https://news.example/nvidia-report";
const runId = "0991ada9-c290-4744-b1eb-91d7c678feee";
const owner = "14b25b11-253b-420f-9f3b-bb47db5bcf6d";

function setup(t, { user = { id: owner }, limit = 0, quotaError = null, source = true, headline = "NVIDIA fixture headline", secondHeadline = false, provider = false, failModel = false, primary = null, malformed = false } = {}) {
  const events = [], saved = [], logs = [];
  const model = { overview: "Fixture synthesis based on the cited headline.", mood: "positive",
    notable_developments: [{ headline: "Fixture synthesis", what_it_means: "Fixture context only.", source_urls: [fixtureUrl, "https://unlisted.example/claim"] }],
    confidence: 0.9 };
  const quota = {
    select: () => quota,
    eq: (field, value) => { assert.deepEqual([field, value], ["user_id", owner]); return quota; },
    gte: async field => { assert.equal(field, "created_at"); events.push("quota"); return { count: limit, error: quotaError }; },
  };
  globalThis.tokenPulseRouteTest = {
    provider,
    reference: async ticker => { events.push("reference"); return primary?.ticker === ticker ? primary.reference : null; },
    sec: async ticker => { events.push("sec"); return primary?.ticker === ticker ? { issuer: primary.issuer, earnings: primary.earnings } : null; },
    synthesize: async () => {
      events.push("model");
      assert.ok(provider);
      if (failModel) throw new Error("fixture-provider-failed");
      return malformed ? { ...model, notable_developments: [{ ...model.notable_developments[0], source_urls: ["https://unlisted.example/claim"] }] } : model;
    },
    db: {
      auth: { getUser: async () => ({ data: { user } }) },
      from(table) {
        if (table === "research_runs") return {
          select: quota.select,
          insert(value) {
            saved.push([table, value]);
            return { select: () => ({ single: async () => ({ data: { id: runId }, error: null }) }) };
          },
        };
        if (table === "research_sources") return {
          upsert: async value => { saved.push([table, value]); return { error: null }; },
        };
        throw new Error("unexpected fixture table");
      },
    },
  };
  t.mock.method(globalThis, "fetch", async url => {
    const host = new URL(url).hostname;
    assert.ok(["news.google.com", "www.bing.com", "www.reddit.com"].includes(host), host);
    events.push("source");
    if (host === "www.reddit.com") return Response.json({ data: { children: [] } });
    const raw = source && host === "news.google.com" ? `<item><title>${headline}</title><description>RANKER_INPUT_MUST_NOT_INCLUDE_SOURCE_EXCERPT</description><link>${fixtureUrl}</link><source>Fixture Publisher</source><pubDate>${new Date().toUTCString()}</pubDate></item>${secondHeadline ? `<item><title>NVIDIA second fixture headline</title><link>https://news.example/second</link><source>Fixture Publisher</source><pubDate>${new Date(Date.now()-3600000).toUTCString()}</pubDate></item>` : ""}` : "";
    return new Response(`<rss><channel>${raw}</channel></rss>`, { headers: { "content-type": "application/rss+xml" } });
  });
  t.mock.method(console, "error", (...args) => logs.push(args));
  return { events, saved, logs };
}

async function request(token = "rNVDA") {
  const response = await POST(new Request("https://tidelight.app/api/research/token-pulse", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }),
  }));
  return { response, data: await response.json() };
}

test("signed-in rNVDA with no model collects and saves evidence in source-only mode", async t => {
  const { events, saved, logs } = setup(t);
  const { response, data } = await request();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(events[0], "quota");
  assert.ok(events.includes("source"));
  assert.ok(!events.includes("model"));
  assert.equal(logs.length, 0);
  assert.equal(data.analysis.sourceOnly, true);
  assert.equal(data.analysis.mood, "unclear");
  assert.equal(data.analysis.confidence, 0);
  assert.equal(data.coverage.news, 1);
  assert.deepEqual(data.analysis.notable_developments[0].source_urls, [fixtureUrl]);
  assert.deepEqual(data.sources.map(item => item.url), [fixtureUrl]);
  assert.equal(data.researchRunId, runId);
  assert.equal(saved[0][1].user_id, owner);
  assert.equal(saved[0][1].summary.assets[0].tradeable, false);
  assert.doesNotMatch(JSON.stringify([data, saved]), /RAW_ISSUER_PASSAGE_MUST_NOT_LEAK/);
  assert.equal(saved[0][1].summary.assets[0].stance, "unclear");
  assert.deepEqual(saved[1][1].map(x => [x.research_run_id, x.url]), [[runId, fixtureUrl]]);
});

test("signed-out and invalid requests do not fetch or synthesize", async t => {
  const { events } = setup(t, { user: null });
  assert.equal((await request()).response.status, 401);
  globalThis.tokenPulseRouteTest.db.auth.getUser = async () => ({ data: { user: { id: owner } } });
  assert.equal((await request("!?")).response.status, 400);
  assert.deepEqual(events, []);
});

test("hourly quota still returns 429 with no source or model egress", async t => {
  const { events } = setup(t, { limit: 10 });
  assert.equal((await request()).response.status, 429);
  assert.deepEqual(events, ["quota"]);
});

for (const [label, quota] of [
  ["database error", { limit: 0, quotaError: { code: "fixture" } }],
  ["missing count", { limit: null }],
  ["fractional count", { limit: 0.5 }],
  ["negative count", { limit: -1 }],
]) {
  test(`unreadable research quota (${label}) fails closed before source or model egress`, async t => {
    const { events } = setup(t, quota);
    const { response, data } = await request();
    assert.equal(response.status, 503);
    assert.match(data.error, /check your research limit/);
    assert.deepEqual(events, ["quota"]);
  });
}

test("equity labels containing punctuation use literal headline matching", async t => {
  const headline = "iShares [ETF fixture headline";
  setup(t, { headline, provider: true, failModel: true });
  const { response, data } = await request("iShares [ETF");
  assert.equal(response.status, 200);
  assert.equal(data.analysis.sourceOnly, true);
  assert.deepEqual(data.sources.map(x => x.title), [headline]);
});

test("regex metacharacters cannot make unrelated headlines match a literal equity label", async t => {
  const { events } = setup(t, { headline: "iShares ETF stock fixture headline", provider: true });
  const { response } = await request("iShares [E]TF stock");
  assert.equal(response.status, 422);
  assert.ok(!events.includes("model"));
});

test("no public evidence still returns 422 without synthesis or a saved run", async t => {
  const { events, saved } = setup(t, { source: false, provider: true });
  const { response, data } = await request();
  assert.equal(response.status, 422);
  assert.match(data.error, /No recent public news/);
  assert.ok(events.includes("source"));
  assert.ok(!events.includes("model"));
  assert.deepEqual(saved, []);
});

test("configured operational model failure returns the same source-only reading list", async t => {
  const { events, logs } = setup(t, { provider: true, failModel: true });
  const { response, data } = await request();
  assert.equal(response.status, 200);
  assert.equal(events.at(-1), "model");
  assert.equal(data.analysis.sourceOnly, true);
  assert.equal(data.analysis.mood, "unclear");
  assert.equal(data.analysis.confidence, 0);
  assert.deepEqual(data.sources.map(item => item.url), [fixtureUrl]);
  assert.equal(logs.length, 1);
});

test("configured model may select an exact attributed headline but cannot return generated text", async t => {
  const { events, saved } = setup(t, {provider:true,secondHeadline:true});
  globalThis.tokenPulseRouteTest.synthesize = async messages => {
    const input = JSON.parse(messages.find(message => message.role === "user").content);
    assert.deepEqual(input.sources.map(item => Object.keys(item)), [["title","url"],["title","url"]]);
    assert.doesNotMatch(JSON.stringify(input), /RANKER_INPUT_MUST_NOT_INCLUDE_SOURCE_EXCERPT/);
    events.push("model");
    return {overview:"MAKE UP HUGE PROFIT",notable_developments:[{headline:"NVIDIA second fixture headline",source_urls:["https://news.example/second"],
      what_it_means:"BUY_TOKEN_SENTINEL"}],risks:["BUY_TOKEN_SENTINEL"],confidence:1};
  };
  const {response,data} = await request();
  assert.equal(response.status,200);
  assert.equal(events.at(-1),"model");
  assert.equal(data.analysis.sourceOnly,true);
  assert.equal(data.analysis.confidence,0);
  assert.equal(data.analysis.notable_developments[0].headline,"NVIDIA second fixture headline");
  assert.equal(data.analysis.notable_developments[1].headline,"NVIDIA fixture headline");
  assert.match(data.analysis.overview, /attributed headlines or community posts, not confirmed events/);
  assert.match(data.analysis.overview, /AI ranked the headlines only; it did not verify them/);
  assert.deepEqual(data.analysis.notable_developments[0].source_urls,["https://news.example/second"]);
  assert.doesNotMatch(JSON.stringify([data,saved]), /BUY_TOKEN_SENTINEL|MAKE UP HUGE PROFIT/);
});

test("an exact route declines invented period, entity, or number even with an allowlisted link", async t => {
  const { saved } = setup(t,{provider:true});
  const payloads = [
    [{headline:"NVIDIA reported $999B revenue in Q4 2044",source_urls:[fixtureUrl]}],
    [{headline:"AMD fixture headline",source_urls:[fixtureUrl]}],
    [{headline:"NVIDIA fixture headline",source_urls:["https://unlisted.example/claim"]}],
    [{headline:"NVIDIA fixture headline",source_urls:[]}],
    [null], [], [{headline:"NVIDIA fixture headline",source_urls:[fixtureUrl,fixtureUrl]}],
  ];
  for (const notable_developments of payloads) {
    globalThis.tokenPulseRouteTest.synthesize=async () => ({overview:"FAKE_FORECAST",notable_developments,risks:["FAKE_FORECAST"],confidence:1});
    const {data} = await request();
    assert.equal(data.analysis.sourceOnly,true);
    assert.equal(data.analysis.confidence,0);
    assert.match(data.analysis.overview, /No AI ranking was used for this result/);
    assert.doesNotMatch(JSON.stringify([data,saved]), /FAKE_FORECAST|999B|2044|AMD fixture headline|unlisted\.example/);
  }
});

test("verified issuer result leads on the real POST without a model and preserves recorded evidence", async t => {
  const pub = new Date(Date.now() - 86_400_000).toISOString(), period = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const primaryUrl = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/fixture.htm";
  const primary = {
    ticker: "NVDA",
    reference: { title: "Exact fixture identity", url: "https://api.bitget.com/api/v3/reality/market/stock-info?symbol=RNVDAUSDT",
      publisher: "Bitget", publishedAt: null, snippet: "Synthetic mapping.", via: "Official source" },
    issuer: { ticker: "NVDA", cik: "0001045810", retrievedAt: new Date().toISOString(), companyName: "NVIDIA fixture",
      issuerRecordMatchCount: 1, issuerIdentityVerified: true },
    earnings: { latestNoticeAt: pub, latestPublishedReportEnd: period,
      release: { periodEnd: period, publishedAt: pub, url: primaryUrl, revenue: { value: 123e9 }, fiscal: null },
      sources: [{ title: "Fixture earnings filing", url: primaryUrl, publisher: "SEC EDGAR", publishedAt: pub,
        snippet: "RAW_ISSUER_PASSAGE_MUST_NOT_LEAK", via: "Official source" }] },
  };
  const { events, saved } = setup(t, { primary, provider: true, source: false });
  const { response, data } = await request();
  assert.equal(response.status, 200);
  assert.ok(events.includes("reference") && events.includes("sec"));
  assert.ok(!events.includes("model"));
  assert.equal(data.analysis.evidenceBasis, "verified-issuer");
  assert.equal(data.analysis.sourceOnly, true);
  assert.equal(data.analysis.confidence, 0);
  assert.equal(data.analysis.mood, "unclear");
  assert.equal(data.analysis.issuerPublishedAt, pub);
  assert.equal(data.analysis.notable_developments[0].headline, "Verified issuer filing");
  const later = { ...primary, earnings: { ...primary.earnings, latestPublishedReportAt: new Date(Date.parse(pub) + 1).toISOString() } };
  setup(t, { primary: later, source: false });
  const { data: laterData } = await request();
  assert.equal(laterData.analysis.notable_developments[0].headline, "Earlier verified issuer release");
  assert.match(data.analysis.overview, /\$123B/);
  assert.deepEqual(data.analysis.primarySourceUrls, [primaryUrl, primary.reference.url]);
  assert.equal(data.sources[0].channel, "Official");
  assert.equal(data.coverage.official, 2);
  assert.equal(saved[0][1].user_id, owner);
  assert.equal(saved[0][1].summary.assets[0].tradeable, false);
  assert.deepEqual(saved[1][1].map(row => row.url), [primaryUrl, primary.reference.url]);
});

test("uncorroborated input never gains issuer claims and malformed citations cannot become synthesis", async t => {
  const { events } = setup(t, { provider: true, malformed: true });
  const { response, data } = await request();
  assert.equal(response.status, 200);
  assert.deepEqual(events.filter(x => ["reference", "sec", "model"].includes(x)), ["reference", "model"]);
  assert.equal(data.analysis.evidenceBasis, undefined);
  assert.equal(data.analysis.sourceOnly, true);
  assert.equal(data.analysis.confidence, 0);
  assert.match(data.analysis.overview, /couldn’t verify/);
  assert.deepEqual(data.sources.map(item => item.url), [fixtureUrl]);
  assert.doesNotMatch(JSON.stringify(data), /unlisted\.example/);
});
