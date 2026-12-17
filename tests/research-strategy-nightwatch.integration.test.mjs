import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { researchAnswerParity, researchOutlookParity, tokenGuidanceParity } from "./fixtures/research-answer-parity.mjs";
import { verifyFuturesPaperMarketEvidence } from "../lib/futures-paper-market-evidence.ts";

const researchId = "d475bd46-5035-4ae5-9f19-e2959a4f0734";
const user = { id: "synthetic-test-user" };
const sourceRows = [
  { title: "Synthetic issuer update one", url: "https://fixture.example/source-a", publisher: "Fixture Journal A", publishedAt: new Date().toISOString(), snippet: "Synthetic test fixture only." },
  { title: "Synthetic issuer update two", url: "https://fixture.example/source-b", publisher: "Fixture Journal B", publishedAt: new Date().toISOString(), snippet: "Synthetic test fixture only." },
];
const macroRows = [
  { title: "Federal Reserve issues September 2026 FOMC statement", url: "https://news.google.com/rss/articles/fomc", publisher: "Federal Reserve", publishedAt: new Date().toISOString(), snippet: "The Committee decided to maintain the target range.", sourceKind: "official" },
  { title: "Fed holds rates in September, Reuters reports", url: "https://news.google.com/rss/articles/reuters", publisher: "Reuters", publishedAt: new Date().toISOString(), snippet: "Economists expected a decision to maintain rates.", sourceKind: "independent_reporting" },
];
const captures = { rpc: [], research: [], nightwatch: null, orders: [], marketCalls: 0, macroCalls: 0, aiCalls: 0 };
const candle = (index) => ({ timestamp: Date.now() - (100 - index) * 4 * 60 * 60 * 1000, close: 100 + index / 100, open: 100, high: 101, low: 99, volume: 1000 });
const candles = Array.from({ length: 100 }, (_, index) => candle(index));

function queryFor(table) {
  const query = {
    columns: "",
    select(columns) { this.columns = columns ?? ""; return this; },
    insert(rows) { captures.research.push({ table, operation: "insert", rows }); return this; },
    upsert(rows) { captures.research.push({ table, operation: "upsert", rows }); return this; },
    update(values) { captures.research.push({ table, operation: "update", values }); return this; },
    eq() { return this; }, gte() { return this; }, limit() { return this; },
    single() { return Promise.resolve({ data: { id: researchId }, error: null }); },
    maybeSingle() { return Promise.resolve({ data: table === "research_runs" ? { id: researchId, question: globalThis.flowTest.fixtureQuestion ?? "Synthetic NVDA evidence fixture", summary: globalThis.flowTest.savedResearchSummary ?? { assets: [{ ticker: "NVDA", summary: "Synthetic fixture assessment." }] }, status: "complete" } : table === "nightwatch_preferences" ? { playbook_key: "sma_trend_v1", alert_on_signal: false, alert_on_fill: false } : null, error: null }); },
    then(resolve, reject) {
      const result = table === "research_runs" && this.columns === "id" ? { count: 0, error: null } : { data: [], error: null };
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return query;
}

globalThis.flowTest = {
  macroCalls: 0,
  aiCalls: 0,
  emptyIssuerNews: false,
  sourceRows,
  macroRows,
  user,
  auth: { getUser: async () => ({ data: { user }, error: null }) },
  from: queryFor,
  rpc: async (...args) => globalThis.flowTest.admin.rpc(...args),
  asset: async (symbol) => { captures.marketCalls++; return ({ symbol, isReality: true, underlyingTicker: "NVDA", name: "Synthetic NVIDIA fixture", lastPrice: 100, providerTimestamp: Date.now() }); },
  tradeQuote: async () => ({ price: 101, providerTimestamp: Date.now() }),
  perp: async (symbol) => { captures.marketCalls++; return ({ symbol, name: "Synthetic NVDA perpetual fixture", lastPrice: 100, providerTimestamp: Date.now() }); },
  candles: async () => { captures.marketCalls++; return candles; },
  admin: {
    from: queryFor,
    rpc: async (name, args) => {
      captures.rpc.push({ name, args });
      if (name === "reserve_guest_research") return { data: globalThis.flowTest.guestAllowed !== false, error: null };
      if (name === "futures_paper_apply") {
        captures.orders.push(args.p_action);
        return { data: { id: "synthetic-paper-decision", action: args.p_action, outcome: "no_action" }, error: null };
      }
      return { data: { run_id: "synthetic-nightwatch-run", outcome: "no_action", reason: "Hold fixture" }, error: null };
    },
  },
};

const mockSpecifiers = new Set([
  "next/server",
  "@/lib/supabase/server",
  "@/lib/supabase/admin",
  "@/lib/supabase/aal",
  "@/lib/supabase/security-events",
  "@/lib/supabase/auth-user",
  "@/lib/ai-fallback",
  "@/lib/provider-health",
  "@/lib/bitget-market",
  "@/lib/backtest",
  "@/lib/agent-flow-sources",
  "@/lib/macro-research-sources",
  "@/lib/agentkey-flow-sources",
  "@/lib/sec-fundamentals",
  "@/lib/research-answer-sec",
  "@/lib/bitget-instrument-catalog",
  "@/lib/futures-paper-agent",
  "@/lib/nightwatch-signal",
  "@/lib/nightwatch-agent",
  "@/lib/nightwatch-preferences",
  "@/lib/email/nightwatch",
  "@/lib/email/delivery",
]);

const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "server-only" || mockSpecifiers.has(specifier)) return { url: new URL("./fixtures/research-flow-integration-mocks.mjs", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/research-source-limits") return { url: new URL("../lib/research-source-limits.js", import.meta.url).href, shortCircuit: true };
  if (["@/lib/research-answer", "@/lib/research-answer-server", "@/lib/research-answer-filing", "@/lib/research-market-scope", "@/lib/guest-research-scope"].includes(specifier)) return { url: new URL(`../lib/${specifier.split("/").at(-1)}.ts`, import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/agent-flow-policy") return { url: new URL("../lib/agent-flow-policy.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/request-correlation") return { url: new URL("../lib/request-correlation.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/evidence-graph") return { url: new URL("../lib/evidence-graph.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/backtest-manifest") return { url: new URL("../lib/backtest-manifest.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/futures-paper-market-evidence") return { url: new URL("../lib/futures-paper-market-evidence.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/market-quote-freshness") return { url: new URL("../lib/market-quote-freshness.ts", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/nightwatch-exit-quote") return { url: new URL("../lib/nightwatch-exit-quote.ts", import.meta.url).href, shortCircuit: true };
  return nextResolve(specifier, context);
} });
const researchRoute = await import("../app/api/research/agent-flow/route.ts");
const strategyRoute = await import("../app/api/futures/paper/route.ts");
const nightwatchRoute = await import("../app/api/nightwatch/tick/route.ts");
const closeRoute = await import("../app/api/nightwatch/close/route.ts");
hooks.deregister();

test("oversized issuer and macro source URLs are excluded before persistence", async t => {
  const longIssuer = { ...sourceRows[0], url: `https://fixture.example/${"i".repeat(5_000)}` };
  const longMacro = { ...macroRows[0], url: `https://fixture.example/${"m".repeat(5_000)}` };
  sourceRows.push(longIssuer);
  sourceRows.push(...Array.from({ length: 45 }, (_, index) => ({ ...sourceRows[0], title: `Additional fixture ${index}`, url: `https://fixture.example/extra-${index}`, publisher: `Additional Fixture ${index}` })));
  macroRows.push(longMacro);
  t.after(() => { sourceRows.length = 2; macroRows.length = 2; captures.research.length = 0; });

  captures.research.length = 0;
  const issuerResponse = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA using synthetic test fixture sources" }),
  }));
  assert.equal(issuerResponse.status, 200);
  const issuerEvents = (await issuerResponse.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const issuerResult = issuerEvents.findLast(frame => frame.researchRunId);
  assert.ok(issuerEvents.some(frame => frame.agent === "Evidence search" && frame.detail.includes("Omitted 1 source link")), "the storage limitation count excludes valid items outside the normal forty-source research cap");
  assert.ok(issuerResult.researchCoverage.limitations.some(limit => limit.includes("2,000 UTF-8 bytes") && limit.includes("4,096 characters")));
  assert.ok(issuerResult.assets.flatMap(asset => asset.sources).every(source => source.url.length <= 4_096));
  const issuerPersistedSources = captures.research.filter(row => row.table === "research_sources").flatMap(row => row.rows);
  assert.ok(issuerPersistedSources.some(source => source.url === sourceRows[0].url));
  assert.ok(issuerPersistedSources.every(source => source.url.length <= 4_096 && new TextEncoder().encode(source.url).byteLength <= 2_000));

  captures.research.length = 0;
  const macroResponse = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Explain the September 16, 2026 FOMC decision and the evidence relevant to its stated rationale." }),
  }));
  assert.equal(macroResponse.status, 200);
  const macroEvents = (await macroResponse.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const macroResult = macroEvents.findLast(frame => frame.researchRunId);
  assert.ok(macroResult.researchCoverage.limitations.some(limit => limit.includes("2,000 UTF-8 bytes") && limit.includes("4,096 characters")));
  assert.ok(macroResult.assets.flatMap(asset => asset.sources).every(source => source.url.length <= 4_096));
  const macroPersistedSources = captures.research.filter(row => row.table === "research_sources").flatMap(row => row.rows);
  assert.ok(macroPersistedSources.some(source => source.url === macroRows[0].url));
  assert.ok(macroPersistedSources.every(source => source.url.length <= 4_096 && new TextEncoder().encode(source.url).byteLength <= 2_000));
});

test("research keeps AgentKey links in the stream, model input and saved record when fresher public feeds fill the source cap", async t => {
  sourceRows.push(...Array.from({ length: 45 }, (_, index) => ({
    ...sourceRows[0], url: `https://fixture.example/news/${index}`, via: "Public feeds",
  })));
  const dated = new Date(Date.now() - 86_400_000).toISOString();
  globalThis.flowTest.agentKeyFixture = {
    state: "used", context: "",
    tools: [{ name: "Serper/searchNews", provider: "Serper", costCredits: 1 }, { name: "yfinance/getChart", provider: "yfinance", costCredits: 1 }],
    sources: Array.from({ length: 6 }, (_, index) => ({
      ...sourceRows[0], url: `https://agentkey-fixture.example/news/${index}`, via: "AgentKey", publishedAt: dated,
    })),
  };
  const collision = globalThis.flowTest.agentKeyFixture.sources[0];
  const publicTitle = "Yahoo Finance and Google News independently retrieved";
  sourceRows.push({ ...collision, url: collision.url.replace("agentkey-fixture.example", "AGENTKEY-FIXTURE.EXAMPLE:443"), title: publicTitle, via: "Public feeds" });
  t.after(() => { sourceRows.length = 2; delete globalThis.flowTest.agentKeyFixture; captures.research.length = 0; });

  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "Review NVDA using Yahoo Finance and Google News" }),
  }));
  const events = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const result = events.findLast(frame => frame.researchRunId);
  const displayed = result.assets[0].sources;
  const agentKey = displayed.filter(source => source.via === "AgentKey");
  assert.equal(displayed.length, 30);
  assert.equal(displayed[0].via, "Official source");
  assert.equal(agentKey.length, 5);
  const promptSources = JSON.parse(globalThis.flowTest.lastUserPrompt).assets[0].sources;
  assert.ok(promptSources.length <= 10 && promptSources.every(source => /^S\d+$/.test(source.id) && !Object.hasOwn(source, "url")));
  assert.equal(promptSources.filter(source => source.kind === "AgentKey").length, 2, "bounded answer shares a representative selection instead of flooding the provider");
  assert.ok(agentKey.some(source => source.url === collision.url), "displayed provenance and citation URL are unchanged");
  assert.ok(promptSources.some(source => source.title === publicTitle && source.kind === "Public feeds"), "independently retrieved copy remains usable in synthesis");
  const trace = events.find(frame => frame.agent === "Evidence search");
  assert.match(trace.title, /AgentKey added 5 linked headlines/);
  assert.match(trace.detail, /Serper\/searchNews, yfinance\/getChart/);
  const persisted = captures.research.filter(row => row.table === "research_sources").flatMap(row => row.rows);
  assert.ok(agentKey.every(source => persisted.some(row => row.url === source.url)));
});

test("provider outage produces a source-only research result and blocks trade handoff", async t => {
  globalThis.flowTest.aiUnavailable = true;
  t.after(() => { globalThis.flowTest.aiUnavailable = false; });
  t.after(() => { captures.research.length = 0; });
  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA using synthetic test fixture sources" }),
  }));
  assert.equal(response.status, 200);
  const events = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const result = events.findLast(frame => frame.researchRunId);
  assert.ok(result, "the route emits a persisted result even when synthesis fails");
  assert.equal(result.synthesis.mode, "source_only");
  assert.equal(result.answer.status, "unavailable");
  assert.deepEqual(result.answer.sections, []);
  assert.equal(result.tradeable, false);
  assert.equal(result.assets[0].stance, "unclear");
  assert.equal(result.assets[0].confidence, 0);
  assert.match(result.assets[0].summary, /AI synthesis is unavailable/i);
});

test("synthetic positive handoff preserves lineage through Research → paper Strategy → Nightwatch without live execution", async () => {
  captures.research.length = 0;
  const researchResponse = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Review a trade setup for NVDA using synthetic test fixture sources" }),
  }));
  assert.equal(researchResponse.status, 200);
  const researchEvents = (await researchResponse.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const research = researchEvents.findLast(frame => frame.researchRunId);
  assert.ok(research, "research route emitted a saved result");
  assert.equal(research.researchRunId, researchId);
  assert.equal(research.tradeable, true);
  assert.ok(research.evidenceGraph.nodes.some(node => node.type === "subject" && node.ticker === "NVDA"));
  assert.ok(research.evidenceGraph.nodes.some(node => node.type === "source" && node.url === sourceRows[0].url));
  const secRevenue = research.evidenceGraph.nodes.find(node => node.type === "financial_fact" && node.label.includes("Revenue"));
  const secIncome = research.evidenceGraph.nodes.find(node => node.type === "financial_fact" && node.label.includes("Net income"));
  assert.equal(secRevenue.filedAt, "2026-10-25");
  assert.equal(secIncome.filedAt, "2026-10-26", "each metric keeps its own SEC filing date");
  assert.ok(research.assets[0].sources.some(source => source.publisher === "SEC EDGAR"), "SEC citations are included in displayed asset sources");
  assert.equal(research.assets[0].sources[0].publisher, "SEC EDGAR", "primary SEC evidence remains available within downstream source caps");
  assert.ok(captures.research.find(row => row.table === "research_sources")?.rows.some(source => source.publisher === "SEC EDGAR"), "SEC citations are persisted alongside the run");
  assert.equal(research.assets[0].handoff.destinations[0].mode, "paper_futures");
  assert.equal(research.assets[0].marketObservation.interval, "4H");
  assert.equal(research.assets[0].marketObservation.candleFinality, "closed_by_interval_at_capture");
  assert.match(research.assets[0].marketObservationDigest, /^[a-f0-9]{64}$/);
  assert.ok(research.assets[0].handoff.destinations[0].href.includes("researchRunId=d475bd46-5035-4ae5-9f19-e2959a4f0734"));

  globalThis.flowTest.savedResearchSummary = { assets: [{ ...research.assets[0] }] };
  const reopenedResponse = await researchRoute.GET(new Request(`https://tidelight.app/api/research/agent-flow?id=${researchId}`));
  assert.equal(reopenedResponse.status, 200);
  const reopened = await reopenedResponse.json();
  assert.equal(reopened.summary.assets[0].marketObservationStatus, "verified");
  assert.equal(reopened.summary.assets[0].marketObservationDigest, research.assets[0].marketObservationDigest);
  globalThis.flowTest.savedResearchSummary.assets[0].marketObservationDigest = "0".repeat(64);
  const tamperedResponse = await researchRoute.GET(new Request(`https://tidelight.app/api/research/agent-flow?id=${researchId}`));
  const tampered = await tamperedResponse.json();
  assert.equal(tampered.summary.assets[0].marketObservationStatus, "unverified");
  assert.equal("marketObservation" in tampered.summary.assets[0], false, "tampered saved snapshots are withheld on reopen");
  globalThis.flowTest.savedResearchSummary = null;

  const strategyResponse = await strategyRoute.POST(new Request("https://tidelight.app/api/futures/paper", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "NVDAUSDT", researchRunId: research.researchRunId, mode: "check" }),
  }));
  assert.equal(strategyResponse.status, 200);
  assert.deepEqual(globalThis.flowTest.strategyResearch, { question: globalThis.flowTest.fixtureQuestion ?? "Synthetic NVDA evidence fixture", summary: { assets: [{ ticker: "NVDA", summary: "Synthetic fixture assessment." }] } });
  const strategyCommit = captures.rpc.find(call => call.name === "futures_paper_apply");
  assert.equal(strategyCommit.args.p_snapshot.researchRunId, researchId);
  assert.equal(strategyCommit.args.p_snapshot.paperOnly, true);
  assert.equal(strategyCommit.args.p_snapshot.marketCategory, "USDT-FUTURES");
  assert.equal(strategyCommit.args.p_snapshot.marketObservation.interval, "4H");
  assert.equal(strategyCommit.args.p_snapshot.marketObservation.candleFinality, "closed_by_interval_at_capture");
  assert.match(strategyCommit.args.p_snapshot.marketObservationDigest, /^[a-f0-9]{64}$/);
  assert.equal(strategyCommit.args.p_snapshot.marketEvidence.provider, "Bitget");
  assert.equal(strategyCommit.args.p_snapshot.marketEvidence.marketCategory, "USDT-FUTURES");
  assert.equal(strategyCommit.args.p_snapshot.marketEvidence.interval, "4H");
  assert.equal(strategyCommit.args.p_snapshot.marketEvidence.candles.length, 90);
  assert.equal(verifyFuturesPaperMarketEvidence(strategyCommit.args.p_snapshot.marketEvidence, strategyCommit.args.p_snapshot.marketEvidenceDigest), true);
  assert.deepEqual(captures.orders, ["hold"]);

  const nightwatchResponse = await nightwatchRoute.POST(new Request("https://tidelight.app/api/nightwatch/tick", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "RNVDAUSDT", researchRunId: researchId, playbookKey: "semi_breakout_v1" }),
  }));
  assert.equal(nightwatchResponse.status, 200);
  assert.equal(globalThis.flowTest.nightwatch.research.question, "Synthetic NVDA evidence fixture");
  assert.equal(globalThis.flowTest.nightwatch.playbookKey, "semi_breakout_v1", "manual checks use the playbook shown for the current handoff");
  const nightwatchCommit = captures.rpc.find(call => call.name === "nightwatch_tick_from_server");
  assert.deepEqual(nightwatchCommit.args.p_snapshot.agent.analysisProvider, { name: "gemini", model: "gemini-test" }, "manual decision snapshots retain the actual analysis provider and model");
  assert.equal(nightwatchCommit.args.p_snapshot.researchRunId, researchId);
  assert.equal(nightwatchCommit.args.p_snapshot.playbook.key, "semi_breakout_v1", "the decision snapshot records the local handoff playbook");
  assert.equal(nightwatchCommit.args.p_snapshot.marketObservation.interval, "4H");
  assert.equal(nightwatchCommit.args.p_snapshot.marketObservation.candleFinality, "closed_by_interval_at_capture");
  assert.match(nightwatchCommit.args.p_snapshot.marketObservationDigest, /^[a-f0-9]{64}$/);
  assert.equal(nightwatchCommit.args.p_user_id, user.id);
  assert.equal(nightwatchCommit.args.p_signal, "hold");
  assert.deepEqual(captures.orders, ["hold"], "the fixture did not create a paper fill or any live order");
});

test("Nightwatch rejects an unimplemented local playbook before market or AI work", async () => {
  const marketCalls = captures.marketCalls;
  const aiCalls = globalThis.flowTest.aiCalls;
  const response = await nightwatchRoute.POST(new Request("https://tidelight.app/api/nightwatch/tick", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "RNVDAUSDT", playbookKey: "live_trading" }),
  }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /available Nightwatch playbook/i);
  assert.equal(captures.marketCalls, marketCalls);
  assert.equal(globalThis.flowTest.aiCalls, aiCalls);
});

test("manual paper exit uses the verified user and rejects stale quotes", async () => {
  const originalAsset = globalThis.flowTest.asset;
  const originalTradeQuote = globalThis.flowTest.tradeQuote;
  try {
    globalThis.flowTest.asset = async symbol => ({ symbol, isReality: true, lastPrice: 100, providerTimestamp: Date.now() - 120_001 });
    const request = () => new Request("https://tidelight.app/api/nightwatch/close", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "RNVDAUSDT", userId: "attacker-controlled" }) });
    const count = captures.rpc.length;
    globalThis.flowTest.tradeQuote = async () => ({ price: 101, providerTimestamp: Date.now() - 120_001 });
    assert.equal((await closeRoute.POST(request())).status, 422, "stale actual fills veto exits even when ticker data is otherwise present");
    assert.equal(captures.rpc.length, count);
    const freshQuoteTimestamp = Date.now();
    globalThis.flowTest.tradeQuote = async () => ({ price: 101, providerTimestamp: freshQuoteTimestamp });
    const response = await closeRoute.POST(request());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).price, 101, "exit result reports the actual fill price, not the ticker last price");
    const call = captures.rpc.at(-1);
    assert.equal(call.name, "nightwatch_close_from_server");
    assert.equal(call.args.p_user_id, user.id);
    assert.equal(call.args.p_reference_price, 101);
    assert.equal(Date.parse(call.args.p_quote_timestamp), freshQuoteTimestamp, "the server passes the provider fill timestamp into the ledger check");
    const ticker = await globalThis.flowTest.asset("RNVDAUSDT");
    assert.notEqual(call.args.p_reference_price, ticker.lastPrice);
  } finally {
    globalThis.flowTest.asset = originalAsset;
    globalThis.flowTest.tradeQuote = originalTradeQuote;
  }
});

test("manual paper exit reports missing server configuration before market lookups", async () => {
  const originalAsset = globalThis.flowTest.asset;
  const originalTradeQuote = globalThis.flowTest.tradeQuote;
  const marketCalls = captures.marketCalls;
  const rpcCalls = captures.rpc.length;
  let fillCalls = 0;
  globalThis.flowTest.asset = async () => { captures.marketCalls++; return null; };
  globalThis.flowTest.tradeQuote = async () => { fillCalls++; return null; };
  globalThis.flowTest.adminUnavailable = true;
  try {
    const response = await closeRoute.POST(new Request("https://tidelight.app/api/nightwatch/close", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "RNVDAUSDT" }),
    }));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /temporarily unavailable/);
    assert.equal(captures.marketCalls, marketCalls);
    assert.equal(fillCalls, 0);
    assert.equal(captures.rpc.length, rpcCalls);
  } finally {
    globalThis.flowTest.adminUnavailable = false;
    globalThis.flowTest.asset = originalAsset;
    globalThis.flowTest.tradeQuote = originalTradeQuote;
  }
});

test("Nightwatch reports missing server execution configuration before market or AI work", async () => {
  const marketCalls = captures.marketCalls;
  const priorDecision = globalThis.flowTest.nightwatch;
  globalThis.flowTest.adminUnavailable = true;
  try {
    const response = await nightwatchRoute.POST(new Request("https://tidelight.app/api/nightwatch/tick", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: "RNVDAUSDT" }),
    }));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /temporarily unavailable/);
    assert.equal(captures.marketCalls, marketCalls);
    assert.equal(globalThis.flowTest.nightwatch, priorDecision);
  } finally { globalThis.flowTest.adminUnavailable = false; }
});

test("successful candle retrieval does not establish stock perpetual identity", async () => {
  const originalPerp = globalThis.flowTest.perp;
  globalThis.flowTest.perp = async () => null;
  try {
    const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA using synthetic test fixture sources" }),
    }));
    assert.equal(response.status, 200);
    const events = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
    const asset = events.findLast(frame => frame.researchRunId).assets[0];
    assert.equal(asset.market.perpSymbol, null);
    assert.equal(asset.market.interval, null);
    assert.deepEqual(asset.market.candles, []);
    assert.equal(asset.handoff, null);
    assert.equal(asset.marketObservation, undefined);
  } finally { globalThis.flowTest.perp = originalPerp; }
});

test("macro-only research saves a source-bound brief and bypasses stock providers and trade handoff", async () => {
  captures.marketCalls = 0;
  captures.macroCalls = 0;
  globalThis.flowTest.macroCalls = 0;
  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Explain the September 16, 2026 FOMC decision and the evidence relevant to its stated rationale." }),
  }));
  assert.equal(response.status, 200);
  const events = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const result = events.findLast(frame => frame.researchRunId);
  assert.ok(result, "macro route emitted a saved result");
  assert.equal(result.researchType, "macro");
  assert.equal(result.macroTopic, "monetary_policy");
  assert.equal(result.assets.length, 1);
  assert.equal(result.assets[0].ticker, "MACRO");
  assert.equal(result.tradeable, false);
  assert.equal(result.assets[0].tradeable, false);
  assert.equal(result.assets[0].handoff, null);
  assert.equal(result.assets[0].market.perpSymbol, null);
  assert.equal(result.assets[0].market.lastPrice, null);
  assert.ok(result.evidenceGraph.nodes.some(node => node.type === "subject" && node.subjectType === "macro_topic"));
  assert.ok(result.evidenceGraph.nodes.some(node => node.type === "passage" && node.exactQuoteVerified === false));
  assert.deepEqual(result.assets[0].sources.map(source => source.via), ["Official source", "Independent reporting"]);
  assert.ok(result.assets[0].gateReasons.some(reason => reason.includes("information-only")));
  assert.equal(globalThis.flowTest.macroCalls, 1);
  assert.equal(captures.marketCalls, 0, "macro-only run never called Bitget or candle providers");
  assert.ok(!result.trace.some(stage => stage.agent === "Alpha Factory" || stage.agent === "Trading agent"));
  assert.ok(captures.research.some(call => call.table === "research_sources" && call.operation === "upsert"));
  assert.ok(captures.research.some(call => call.table === "research_runs" && call.operation === "update" && call.values?.status === "complete" && call.values?.summary?.researchType === "macro"));
});

test("anonymous judge research is same-origin, session-only, and cannot hand off to trading", async () => {
  process.env.CRON_SECRET = "synthetic-test-only-rate-limit-key";
  const previousUser = globalThis.flowTest.user;
  globalThis.flowTest.user = null;
  globalThis.flowTest.guestAllowed = true;
  captures.research.length = 0;
  const rpcCallsBeforeInvalidQuestion = captures.rpc.length;
  const nonJudgeGuest = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://tidelight.app", "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA with current public evidence" }),
  }));
  assert.equal(nonJudgeGuest.status, 401);
  assert.match((await nonJudgeGuest.json()).error, /sign in/i);
  assert.equal(captures.rpc.length, rpcCallsBeforeInvalidQuestion, "ordinary guest requests do not consume Judge Mode capacity");
  let streamingChunksRead = 0;
  let oversizedStreamCancelled = false;
  const streamingRequest = new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://tidelight.app", "content-type": "application/json" }, duplex: "half",
    body: new ReadableStream({
      pull(controller) { streamingChunksRead++; controller.enqueue(new Uint8Array(1_024)); },
      cancel() { oversizedStreamCancelled = true; },
    }),
  });
  assert.equal(streamingRequest.headers.has("content-length"), false, "streamed request has no declared length");
  const oversizedStreamResponse = await researchRoute.POST(streamingRequest);
  assert.equal(oversizedStreamResponse.status, 413);
  assert.ok(oversizedStreamCancelled, "oversized streamed bodies are cancelled as soon as the byte cap is crossed");
  assert.ok(streamingChunksRead <= 7, "the route does not drain an unbounded chunked body");
  assert.equal(captures.rpc.length, rpcCallsBeforeInvalidQuestion, "oversized streamed requests do not consume anonymous capacity");
  const oversizedUtf8Body = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://tidelight.app", "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA with current public evidence", judgeMode: true, extra: "€".repeat(2_100) }),
  }));
  assert.equal(oversizedUtf8Body.status, 413, "UTF-8 request bytes are bounded even when decoded character count is below the limit");
  assert.equal(captures.rpc.length, rpcCallsBeforeInvalidQuestion, "oversized requests do not consume anonymous capacity");
  const invalidScope = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://tidelight.app", "content-type": "application/json" }, body: JSON.stringify({ question: "What could happen to an affected rToken?", judgeMode: true }),
  }));
  assert.equal(invalidScope.status, 422);
  assert.equal(captures.rpc.length, rpcCallsBeforeInvalidQuestion, "unsupported guest questions do not consume rate-limit capacity");
  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://tidelight.app", "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA with current public evidence", judgeMode: true }),
  }));
  assert.equal(response.status, 200);
  const events = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const result = events.findLast(frame => frame.guestSessionResult === true);
  assert.ok(result, `guest research emits an in-session result without an account record identifier; events=${JSON.stringify(events.slice(-3))}`);
  assert.equal("researchRunId" in result, false);
  assert.equal(result.tradeable, false);
  assert.equal(result.assets[0].tradeable, false);
  assert.equal(result.assets[0].handoff, null);
  assert.equal(captures.research.length, 0, "guest prompts and research sources are not written to private account tables");
  assert.ok(captures.rpc.some(call => call.name === "reserve_guest_research"));

  const blockedOrigin = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://attacker.example", "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA with current public evidence", judgeMode: true }),
  }));
  assert.equal(blockedOrigin.status, 403);

  const blockedLimit = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://tidelight.app", "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA with current public evidence", judgeMode: true, contextRunId: researchId }),
  }));
  assert.equal(blockedLimit.status, 403, "guest calls cannot read saved account research context");
  globalThis.flowTest.guestAllowed = false;
  const rateLimited = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://tidelight.app", "content-type": "application/json" }, body: JSON.stringify({ question: "Review NVDA with current public evidence", judgeMode: true }),
  }));
  assert.equal(rateLimited.status, 429, "database rate-limit denial prevents provider work");
  globalThis.flowTest.user = previousUser;
  globalThis.flowTest.guestAllowed = true;
});

test("SEC-only evidence is eligible for grounded synthesis when issuer news retrieval is empty", async () => {
  globalThis.flowTest.emptyIssuerNews = true;
  globalThis.flowTest.manySecPeriods = true;
  globalThis.flowTest.aiCalls = 0;
  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Summarize NVDA's reported revenue and net income using its filed financials" }),
  }));
  assert.equal(response.status, 200);
  const events = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const result = events.findLast(frame => frame.researchRunId);
  assert.ok(result, "research route emitted a saved result");
  assert.equal(globalThis.flowTest.aiCalls, 1, "the configured analyst received SEC facts despite empty news coverage");
  assert.match(result.assets[0].summary, /SEC-only fixture/);
  assert.ok(result.assets[0].sources.some(source => source.publisher === "SEC EDGAR"));
  assert.ok(result.evidenceGraph.nodes.some(node => node.type === "source" && node.publisher === "SEC EDGAR"));
  assert.ok(result.evidenceGraph.nodes.some(node => node.type === "claim" && node.citationStatus === "source_linked"));
  assert.match(globalThis.flowTest.lastPrompt, /Capital expenditure: 5 USD/);
  assert.ok(result.evidenceGraph.nodes.some(node => node.type === "financial_fact" && /Period ended 2026-09-30 Capital expenditure/.test(node.label) && node.sourceUrl === "https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json"));
  const prompt = JSON.parse(globalThis.flowTest.lastPrompt.slice(globalThis.flowTest.lastPrompt.indexOf('{"question"')));
  const facts = result.evidenceGraph.nodes.filter(node => node.type === "financial_fact");
  const secSource = prompt.assets[0].sources.find(source => source.publisher === "SEC EDGAR");
  const passage = result.evidenceGraph.nodes.find(node => node.type === "passage" && node.text.includes("Period ended 2026-09-30 Revenue"));
  assert.ok(facts.length < 36 && facts.length <= 12, "the synthesis input is bounded to the captured evidence");
  for (const fact of facts) {
    assert.ok(secSource.excerpt.includes(`${fact.label}: ${fact.value} ${fact.unit}`));
    assert.ok(passage.text.includes(`${fact.label}: ${fact.value} ${fact.unit}`));
    assert.ok(result.evidenceGraph.nodes.some(node => node.type === "financial_fact" && node.label === fact.label && node.value === fact.value));
  }
  assert.ok(result.researchCoverage.limitations.some(limit => limit.includes("filed on the research date")));
  assert.equal(result.assets[0].tradeable, false, "SEC fundamentals alone do not unlock a trading handoff");
  globalThis.flowTest.emptyIssuerNews = false;
  globalThis.flowTest.manySecPeriods = false;
});

test("SEC facts prioritize a requested fiscal year outside the default period window", async () => {
  globalThis.flowTest.emptyIssuerNews = true;
  globalThis.flowTest.manySecPeriods = true;
  globalThis.flowTest.aiCalls = 0;
  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Compare NVDA FY2019 and FY2018 reported revenue and net income from SEC filings" }),
  }));
  assert.equal(response.status, 200);
  const events = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const result = events.findLast(frame => frame.researchRunId);
  assert.ok(result);
  const prompt = JSON.parse(globalThis.flowTest.lastPrompt.slice(globalThis.flowTest.lastPrompt.indexOf('{"question"')));
  const facts = prompt.assets[0].sources.find(source => source.publisher === "SEC EDGAR").excerpt;
  assert.ok(facts.includes("Period ended 2019-12-31 Revenue"), "the requested FY2019 appears within the bounded synthesis facts although it is older than six annual periods");
  assert.ok(facts.includes("Period ended 2018-12-31 Revenue"), "all requested comparison years are retained before default comparisons");
  assert.match(facts, /^Period ended 2019-12-31 Revenue:[^;]+;[^.]+\. Period ended 2018-12-31 Revenue:/);
  assert.ok(result.evidenceGraph.nodes.some(node => node.type === "financial_fact" && node.label.includes("Period ended 2019-12-31 Revenue")));
  globalThis.flowTest.emptyIssuerNews = false;
  globalThis.flowTest.manySecPeriods = false;
});

test("SEC facts match a fiscal quarter by SEC fiscal metadata instead of calendar quarter", async () => {
  globalThis.flowTest.emptyIssuerNews = true;
  globalThis.flowTest.manySecPeriods = true;
  globalThis.flowTest.aiCalls = 0;
  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Summarize NVDA Q1 FY2025 reported revenue from SEC filings" }),
  }));
  assert.equal(response.status, 200);
  const events = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1]));
  const result = events.findLast(frame => frame.researchRunId);
  assert.ok(result);
  const prompt = JSON.parse(globalThis.flowTest.lastPrompt.slice(globalThis.flowTest.lastPrompt.indexOf('{"question"')));
  const facts = prompt.assets[0].sources.find(source => source.publisher === "SEC EDGAR").excerpt;
  assert.match(facts, /^Period ended 2024-12-31 Revenue:/);
  assert.ok(result.evidenceGraph.nodes.some(node => node.type === "financial_fact" && node.label.includes("Period ended 2024-12-31 Revenue")));
  globalThis.flowTest.emptyIssuerNews = false;
  globalThis.flowTest.manySecPeriods = false;
});

test("issuer answers separate checked source links and never show a trade on an ordinary question", async () => {
  const request = question => new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(question),
  });
  const extract = async response => {
    assert.equal(response.status, 200);
    return (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1])).findLast(frame => frame.researchRunId);
  };
  const issuer = await extract(await researchRoute.POST(request({ question: "What changed for NVDA after its latest earnings?" })));
  assert.equal(issuer.answer.status, "answered");
  assert.deepEqual(new Set(issuer.answer.sections[0].sourceUrls), new Set(sourceRows.map(row => row.url)));
  assert.equal(issuer.tradeable, false);
  assert.ok(!issuer.trace.some(stage => stage.agent === "Trading agent"));
  const followUp = await extract(await researchRoute.POST(request({ question: "Does it name those customers?", contextRunId: researchId })));
  assert.equal(followUp.answer.sections[0].ticker, "NVDA");
  assert.match(JSON.parse(globalThis.flowTest.lastUserPrompt).priorContext.question, /NVDA/);
  const macro = await extract(await researchRoute.POST(request({ question: "Explain the latest FOMC decision", contextRunId: researchId })));
  assert.equal(macro.answer.sections[0].ticker, "MACRO");
  assert.equal(JSON.parse(globalThis.flowTest.lastUserPrompt).priorContext, null);
});

test("the model-off Research Room carries the earnings-day cutoff and published SEC answer into its stream", async t => {
  const asOf = "2026-11-17T21:25:00.000Z";
  const publishedAt = "2026-11-17T21:20:51.000Z";
  const url = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/exhibit.htm";
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  globalThis.flowTest.modelOff = true;
  globalThis.flowTest.earningsEvidence = {
    latestNoticeAt: publishedAt,
    sources: [{ title: "Synthetic earnings release for cutoff test", publisher: "SEC EDGAR", url, publishedAt, snippet: "Synthetic earnings-day source.", via: "Official source" }],
    release: { periodEnd: "2026-10-25", fiscal: null, publishedAt, url, revenue: { value: 11e9, qoq: { direction: "up", value: 12 }, yoy: { direction: "up", value: 20 } } },
  };
  t.after(() => { globalThis.flowTest.modelOff = false; delete globalThis.flowTest.earningsEvidence; });
  const previous = globalThis.flowTest.aiCalls;
  const question = "What changed for NVDA after its latest earnings, and which risks could alter the view?";
  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }),
  }));
  const result = (await response.text()).split("\n\n").filter(Boolean).map(frame => JSON.parse(frame.split("\ndata: ")[1])).findLast(frame => frame.researchRunId);
  assert.equal(result.answer.status, "partial");
  assert.match(result.answer.sections[0].text, /\$11B.*12%.*previous quarter.*20%.*year earlier/);
  assert.deepEqual(result.answer.sections[0].sourceUrls, [url]);
  assert.equal(result.assets[0].sources.find(source => source.url === url).publishedAt, publishedAt);
  assert.equal(globalThis.flowTest.earningsEvidenceCalls.at(-1)[1], asOf);
  assert.equal(globalThis.flowTest.aiCalls, previous);
  assert.equal(result.tradeable, false);
});

test("a malformed headline reference cannot hide verified SEC research from the Research Room", async t => {
  const fixture = globalThis.flowTest;
  const prior = { modelOff: fixture.modelOff, sourceRows: fixture.sourceRows, earningsEvidence: fixture.earningsEvidence };
  t.after(() => Object.assign(fixture, prior));
  const publishedAt = "2026-11-17T21:20:51.000Z";
  const url = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/exhibit.htm";
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-17T21:25:00Z") });
  fixture.modelOff = true;
  const source = { title: "Official earnings exhibit", publisher: "SEC EDGAR", url, publishedAt, snippet: "Quarterly earnings source.", via: "Official source" };
  fixture.earningsEvidence = { latestNoticeAt: publishedAt, sources: [source],
    release: { periodEnd: "2026-10-25", fiscal: null, publishedAt, url, revenue: { value: 11e9 } } };
  fixture.sourceRows = [
    { ...source, url: url.replace("www.sec.gov", "WWW.SEC.GOV:443"), title: "Discovery mirror", publishedAt: "2026-11-17T21:24:00Z", via: "Public feeds" },
    { ...source, url: "https://", title: "Broken source", via: "Public feeds" },
  ];
  const previous = fixture.aiCalls;
  const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "What changed for NVDA after its latest earnings?" }),
  }));
  assert.equal(response.status, 200);
  const text = await response.text();
  const result = text.split("\n\n").filter(Boolean).filter(frame => frame.startsWith("event: result")).map(frame => JSON.parse(frame.split("\ndata: ")[1])).at(-1);
  assert.ok(result, text);
  assert.match(result.answer.sections[0].text, /\$11B/);
  assert.deepEqual(result.answer.sections[0].sourceUrls, [url]);
  const sourceRows = result.assets[0].sources.filter(item => new URL(item.url).href === url);
  assert.equal(sourceRows.length, 1);
  assert.deepEqual({ title: sourceRows[0].title, publisher: sourceRows[0].publisher, publishedAt: sourceRows[0].publishedAt }, { title: source.title, publisher: source.publisher, publishedAt });
  assert.equal(result.researchCoverage.collectedItems, 1);
  assert.equal(result.researchCoverage.sourceDomains, 1);
  assert.ok(!result.assets[0].sources.some(item => item.url === "https://"));
  assert.equal(result.tradeable, false);
  assert.equal(fixture.aiCalls, previous);
});

test("the model-off Research Room keeps its answer and unsupported-question limit through an optional market outage", async t => {
  const fixture = globalThis.flowTest;
  const prior = { modelOff: fixture.modelOff, perp: fixture.perp, candles: fixture.candles, earningsEvidence: fixture.earningsEvidence };
  t.after(() => Object.assign(fixture, prior));
  const { asOf, publishedAt, url, questions, expected } = researchAnswerParity;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  fixture.modelOff = true;
  fixture.earningsEvidence = {
    latestNoticeAt: publishedAt,
    sources: [{ title: "SEC earnings exhibit", url, publisher: "SEC EDGAR", via: "Official source", publishedAt, snippet: "Synthetic earnings example." }],
    release: { periodEnd: "2026-10-25", fiscal: null, publishedAt, url, revenue: { value: 11e9 } },
  };
  const callsBefore = fixture.aiCalls;
  async function run(question) {
    const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }),
    }));
    assert.equal(response.status, 200);
    const payload = (await response.text()).split("\n\n").filter(frame => frame.startsWith("event: result")).map(frame => JSON.parse(frame.split("\ndata: ")[1])).at(-1);
    assert.ok(payload);
    return payload;
  }
  const clean = [];
  for (const question of questions) clean.push(await run(question));
  fixture.perp = async () => { throw new Error("synthetic perpetual transport outage"); };
  fixture.candles = async () => { throw new Error("synthetic chart transport outage"); };
  for (const [index, question] of questions.entries()) {
    const reply = await run(question);
    assert.deepEqual(reply.answer, clean[index].answer);
    assert.equal(reply.assets[0].market.perpLastPrice, null);
    assert.equal(reply.tradeable, false);
  }
  assert.deepEqual(clean.map(reply => reply.answer), expected);
  assert.equal(fixture.aiCalls, callsBefore);
});

test("model-off Research Room answers a same-company guidance follow-up directly and admits when guidance is unavailable", async t => {
  const fixture = globalThis.flowTest;
  const prior = { modelOff: fixture.modelOff, earningsEvidence: fixture.earningsEvidence, fixtureCik: fixture.fixtureCik };
  t.after(() => Object.assign(fixture, prior));
  const { asOf, publishedAt, url, followUp, evidence, expected, unavailable } = researchOutlookParity;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  fixture.modelOff = true;
  fixture.fixtureCik = "0001045810";
  fixture.earningsEvidence = evidence;
  const before = fixture.aiCalls;
  const run = async (question = followUp) => {
    const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, contextRunId: researchId }),
    }));
    assert.equal(response.status, 200);
    return (await response.text()).split("\n\n").filter(frame => frame.startsWith("event: result")).map(frame => JSON.parse(frame.split("\ndata: ")[1])).at(-1);
  };
  const reply = await run();
  assert.deepEqual(reply.answer, expected);
  assert.equal(reply.contextRunId, researchId);
  assert.equal(reply.tradeable, false);
  assert.ok(reply.assets[0].sources.some(source => source.url === url && source.publishedAt === publishedAt));
  for (const question of researchOutlookParity.revenueFollowUps) {
    assert.deepEqual((await run(question)).answer, expected, question);
  }
  for (const unsupported of ["What about next quarter?", "What about EPS guidance for next quarter?", "What is next quarter’s EPS guidance?",
    "What about AMD’s revenue guidance for next quarter?", "What about revenue guidance for next quarter as of November 10?"]) {
    assert.equal((await run(unsupported)).answer.status, "unavailable", unsupported);
  }
  fixture.fixtureCik = "0000002488";
  assert.deepEqual((await run()).answer, unavailable);
  fixture.fixtureCik = "0001045810";
  fixture.earningsEvidence = { ...evidence, release: { ...evidence.release, outlook: undefined } };
  assert.deepEqual((await run()).answer, unavailable);
  assert.equal(fixture.aiCalls, before);
});


test("token-context guidance uses one verified company link and refuses ambiguous venue questions and missing mappings", async t => {
  const fixture = globalThis.flowTest;
  const prior = { modelOff: fixture.modelOff, earningsEvidence: fixture.earningsEvidence, fixtureCik: fixture.fixtureCik,
    fixtureQuestion: fixture.fixtureQuestion, fixtureCatalog: fixture.fixtureCatalog, catalogReads: fixture.catalogReads };
  t.after(() => { Object.assign(fixture, prior); captures.research.length = 0; });
  const { asOf, followUp, evidence, publishedAt, url } = researchOutlookParity;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  Object.assign(fixture, { modelOff: true, fixtureCik: "0001045810", fixtureQuestion: tokenGuidanceParity.priorQuestion, earningsEvidence: evidence, fixtureCatalog: null, catalogReads: 0 });
  const read = async (question = followUp) => {
    const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, contextRunId: researchId }),
    }));
    assert.equal(response.status, 200);
    const reply = (await response.text()).split("\n\n").filter(frame => frame.startsWith("event: result")).map(frame => JSON.parse(frame.split("\ndata: ")[1])).at(-1);
    assert.ok(reply);
    assert.equal(reply.tradeable, false);
    return reply;
  };
  const aiBefore = fixture.aiCalls;
  const missing = await read();
  assert.equal(missing.answer.status, "unavailable");
  assert.equal(missing.answer.limitation, tokenGuidanceParity.limitation);
  assert.equal(fixture.catalogReads, 1);
  fixture.fixtureCatalog = tokenGuidanceParity.catalog;
  const match = await read();
  assert.deepEqual(match.answer, tokenGuidanceParity.answer);
  assert.equal(match.assets[0].sources.find(source => source.url === url).publishedAt, publishedAt);
  assert.equal(match.assets[0].sources.find(source => source.url === tokenGuidanceParity.tokenSource).publishedAt, null);
  assert.match(captures.research.filter(row => row.table === "research_sources").flatMap(item => item.rows).findLast(row => row.url === tokenGuidanceParity.tokenSource).excerpt, /21:24:58.000Z/);
  assert.equal(Object.hasOwn(match.assets[0].market, "spotSymbol"), false);
  assert.equal(fixture.catalogReads, 2);
  assert.equal((await read("How did it trade after its latest earnings?")).answer.status, "unavailable");
  assert.equal(fixture.catalogReads, 2);
  for (const prior of ["What is the outlook for rAMD on Bitget?", "What is the outlook for rNVDA and rAMD on Bitget?", "What is the outlook for rUNKNOWN on Bitget?", "What is the outlook for rNVDA on OKX?"]) {
    fixture.fixtureQuestion = prior;
    assert.equal((await read()).answer.limitation, tokenGuidanceParity.limitation, prior);
  }
  assert.equal(fixture.catalogReads, 2);
  assert.deepEqual((await read("What was NVDA’s outlook for next quarter?")).answer, researchOutlookParity.expected);
  assert.equal(fixture.catalogReads, 2);
  assert.equal(fixture.aiCalls, aiBefore);
});


test("stored Room continuations preserve the verified subject through successive follow-ups and reset only on a fresh issuer", async t => {
  const fixture = globalThis.flowTest;
  const prior = { modelOff: fixture.modelOff, earningsEvidence: fixture.earningsEvidence, fixtureCik: fixture.fixtureCik,
    fixtureQuestion: fixture.fixtureQuestion, fixtureCatalog: fixture.fixtureCatalog, savedResearchSummary: fixture.savedResearchSummary };
  t.after(() => { Object.assign(fixture, prior); captures.research.length = 0; });
  const { asOf, followUp, evidence, url, publishedAt, expected } = researchOutlookParity;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  Object.assign(fixture, { modelOff: true, fixtureCik: "0001045810", earningsEvidence: evidence });
  const continuation = async (question, guess) => {
    const response = await researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, contextRunId: researchId }),
    }));
    assert.equal(response.status, 200);
    const reply = (await response.text()).split("\n\n").filter(frame => frame.startsWith("event: result")).map(frame => JSON.parse(frame.split("\ndata: ")[1])).at(-1);
    assert.equal(Object.hasOwn(reply, "researchThreadScope"), false);
    assert.equal(reply.tradeable, false);
    fixture.savedResearchSummary = captures.research.findLast(row => row.table === "research_runs" && row.values?.status === "complete").values.summary;
    fixture.fixtureQuestion = reply.question;
    assert.equal(fixture.savedResearchSummary.researchThreadScope.version, 1);
    assert.deepEqual(fixture.savedResearchSummary.researchThreadScope.tickers, ["NVDA"]);
    if (guess) fixture.savedResearchSummary.assets[0].summary = guess;
    return reply;
  };
  for (const scenario of [
    { text: "What is the outlook for rNVDA on OKX?", failure: tokenGuidanceParity.limitation },
    { text: tokenGuidanceParity.priorQuestion, failure: tokenGuidanceParity.limitation, firstMissing: true },
    { text: "What is the outlook for rNVDA on OKX?", failure: tokenGuidanceParity.limitation,
      stored: { version: 1, kind: "token", tickers: ["NVDA"], tokenTicker: "NVDA", dated: false } },
    { text: tokenGuidanceParity.priorQuestion, answer: tokenGuidanceParity.answer },
    { text: "What happened to NVDA?", answer: expected },
    { text: followUp, failure: "I couldn’t verify the subject of that follow-up. Name the company or token directly to start fresh." },
    { text: "What was the outlook from NVDA in November 2024?", dated: true, failure: researchOutlookParity.unavailable.limitation },
  ]) {
    fixture.savedResearchSummary = { assets: [{ ticker: "NVDA", summary: "Bitget verified rNVDA and its market performance. This sentence is not evidence." }], ...(scenario.stored ? { researchThreadScope: scenario.stored } : {}) };
    fixture.fixtureQuestion = scenario.text;
    fixture.fixtureCatalog = scenario.firstMissing ? null : tokenGuidanceParity.catalog;
    for (const [n, question] of [followUp, "What was management’s revenue guidance for next quarter?", ...researchOutlookParity.revenueFollowUps].entries()) {
      const reply = await continuation(question, "The previous prose alleges rNVDA, OKX and a paid quote.");
      const resolved = scenario.answer ?? (scenario.firstMissing && n > 0 ? tokenGuidanceParity.answer : null);
      if (resolved) {
        assert.deepEqual(reply.answer, resolved, scenario.text);
        assert.equal(reply.assets[0].sources.find(source => source.url === url).publishedAt, publishedAt);
      } else assert.deepEqual(reply.answer, { status: "unavailable", sections: [], limitation: scenario.failure }, scenario.text);
      fixture.fixtureCatalog = tokenGuidanceParity.catalog;
    }
    assert.deepEqual((await continuation("What was NVDA’s outlook for next quarter?")).answer, expected);
    assert.equal(fixture.savedResearchSummary.researchThreadScope.kind, "issuer");
    assert.deepEqual((await continuation(followUp)).answer, expected);
  }
});

test("guest follows a signed context across turns; older clients can relay it without reconstructing it from prose", async t => {
  const fixture = globalThis.flowTest;
  const originals = { modelOff: fixture.modelOff, user: fixture.user, earningsEvidence: fixture.earningsEvidence, fixtureCik: fixture.fixtureCik, fixtureCatalog: fixture.fixtureCatalog };
  const secret = process.env.CRON_SECRET;
  t.after(() => {
    Object.assign(fixture, originals);
    if (secret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = secret;
  });
  const { asOf, followUp, evidence, expected, url, publishedAt } = researchOutlookParity;
  t.mock.timers.enable({ apis: ["Date"], now: new Date(asOf) });
  process.env.CRON_SECRET = "guest-training-fixture-only";
  Object.assign(fixture, { modelOff: true, user: null, fixtureCik: "0001045810", earningsEvidence: evidence, fixtureCatalog: tokenGuidanceParity.catalog });
  const savedBefore = captures.research.length;
  const ask = body => researchRoute.POST(new Request("https://tidelight.app/api/research/agent-flow", {
    method: "POST", headers: { origin: "https://tidelight.app", "content-type": "application/json" },
    body: JSON.stringify({ judgeMode: true, ...body }),
  }));
  const parse = async response => {
    assert.equal(response.status, 200);
    const result = (await response.text()).split("\n\n").filter(frame => frame.startsWith("event: result")).map(frame => JSON.parse(frame.split("\ndata: ")[1])).at(-1);
    assert.equal(result.tradeable, false);
    assert.equal(result.researchRunId, undefined);
    assert.equal(result.researchThreadScope, undefined);
    assert.match(result.guestThreadScope, /^tlr1\./);
    assert.equal(result.guestThreadQuestion, result.guestThreadScope);
    return result;
  };
  for (const scenario of [
    { text: "What is the outlook for rNVDA on OKX?", failure: tokenGuidanceParity.limitation },
    { text: tokenGuidanceParity.priorQuestion, failure: tokenGuidanceParity.limitation, firstMissing: true },
    { text: tokenGuidanceParity.priorQuestion, answer: tokenGuidanceParity.answer },
  ]) {
    let reply = await parse(await ask({ question: scenario.text }));
    fixture.fixtureCatalog = scenario.firstMissing ? null : tokenGuidanceParity.catalog;
    for (const [n, question] of [followUp, "What was management’s revenue guidance for next quarter?", ...researchOutlookParity.revenueFollowUps].entries()) {
      reply = await parse(await ask({ question, ...(n === 1 ? { followUpQuestion: reply.guestThreadQuestion } : { followUpScope: reply.guestThreadScope }) }));
      const resolved = scenario.answer ?? (scenario.firstMissing && n > 0 ? tokenGuidanceParity.answer : null);
      if (resolved) {
        assert.deepEqual(reply.answer, resolved);
        assert.equal(reply.assets[0].sources.find(source => source.url === url).publishedAt, publishedAt);
      } else assert.deepEqual(reply.answer, { status: "unavailable", sections: [], limitation: scenario.failure });
      fixture.fixtureCatalog = tokenGuidanceParity.catalog;
    }
    const tampered = reply.guestThreadScope.replace(/\.[A-Za-z0-9_-]{43}$/, `.${"0".repeat(43)}`);
    assert.equal((await ask({ question: followUp, followUpScope: tampered })).status, 400);
    reply = await parse(await ask({ question: "What was NVDA’s outlook for next quarter?", followUpScope: reply.guestThreadScope }));
    assert.deepEqual(reply.answer, expected);
    reply = await parse(await ask({ question: followUp, followUpScope: reply.guestThreadScope }));
    assert.deepEqual(reply.answer, expected);
  }
  assert.equal(captures.research.length, savedBefore, "guest scope remains non-persistent and cannot reach private research");
});
