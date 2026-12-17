export const after = () => {};
export const NextResponse = class extends Response {
  static json(data, init = {}) { return Response.json(data, init); }
};

export const createClient = async () => globalThis.flowTest;
export const createAdminClient = () => { if (globalThis.flowTest.adminUnavailable) throw new Error('missing server configuration'); return globalThis.flowTest.admin; };
export const getServerAuthState = async () => ({ user: globalThis.flowTest.user, errorCode: null });
export const reserveOAuthRateLimit = async (...args) => { globalThis.flowTest.rateLimitCalls?.push(args); if (globalThis.flowTest.rateLimitError) throw new Error("rate-limit-unavailable"); return globalThis.flowTest.rateLimitAllowed !== false; };
export const requiresMfa = async () => false;
export const logSecurityEvent = async () => {};

export const configuredAiProviders = () => globalThis.flowTest.modelOff ? [] : ["fixture"];
export const aiJsonWithFallback = async (messages, valid, options) => {
  globalThis.flowTest.aiCalls++;
  if (globalThis.flowTest.aiUnavailable) throw new Error("fixture-provider-outage");
  const text = messages.map((message) => message.content).join(" ");
  globalThis.flowTest.lastPrompt = text;
  globalThis.flowTest.lastUserPrompt = messages.at(-1)?.content;
  const payload = JSON.parse(globalThis.flowTest.lastUserPrompt);
  const sources = payload.assets?.[0]?.sources ?? [];
  const sourceIds = sources.map(source => source.id);
  const deliver = value => {
    if (!valid(value)) throw new Error("fixture-provider-output-invalid");
    options?.onSuccess?.({ label: "qwen", model: "fixture" });
    return value;
  };
  if (payload.macroTopic) return deliver({ assets: [{
    ticker: "MACRO",
    answerStatus: "answered",
    summary: "The Federal Reserve maintained the target range in its September 2026 decision. The supplied official source states the decision; Reuters reports economist expectations as context. The sources do not establish the next policy move.",
    stance: "unclear",
    confidence: 0.3,
    sourceIds,
    supportingEvidence: [{ text: "The Committee maintained the target range.", sourceIds: [sourceIds[0]] }],
    counterEvidence: [{ text: "Economists had expected the same decision.", sourceIds: [sourceIds[1]] }],
    risks: ["This is not a forecast of the next policy move."],
    nextCheck: "Read the next official statement and minutes.",
  }] });
  if (globalThis.flowTest.emptyIssuerNews) return deliver({ assets: [{
    ticker: "NVDA",
    answerStatus: "partial",
    summary: "SEC-only fixture: reported revenue and net income are available with filing dates; this does not establish future performance.",
    stance: "unclear",
    confidence: 0.3,
    sourceIds: [sourceIds[0]],
    supportingEvidence: [{ text: "SEC company facts include filed revenue and net income.", sourceIds: [sourceIds[0]] }],
    risks: ["Reported financial facts do not forecast future performance."],
    nextCheck: "Review the complete 10-Q.",
  }] });
  return deliver({ assets: [{
    ticker: "NVDA",
    answerStatus: "answered",
    summary: "Synthetic fixture: two current independent publishers agree on a directional scenario for test coverage only.",
    stance: "bullish",
    confidence: 0.9,
    sourceIds: sources.filter(source => source.publisher.startsWith("Fixture Journal")).map(source => source.id),
    risks: ["Synthetic fixture only"],
    nextCheck: "Remove the fixture after the isolated test.",
  }] });
};

export const STOCK_PERP_UNIVERSE = ["NVDAUSDT"];
export const getIssuerName = () => "Synthetic NVIDIA";
export const getBitgetAsset = async (...args) => {
  const asset = await globalThis.flowTest.asset(...args);
  return asset ? { baseCoin: "RNVDA", quoteCoin: "USDT", marketSessionStatus: "unavailable", tradingSessions: [], marketSession: null, weekendTradable: false, instrumentStatus: "online", receivedAt: Date.now(), ...asset } : null;
};
export const getBitgetRealityTradeQuote = (...args) => globalThis.flowTest.tradeQuote(...args);
export const getBitgetStockPerp = async (...args) => {
  const asset = await globalThis.flowTest.perp(...args);
  return asset ? { baseCoin: "NVDA", quoteCoin: "USDT", underlyingTicker: "NVDA", kind: "rtoken", isReality: false, isRwa: false, weekendTradable: false, tradingSessions: ["US stock session"], marketSession: null, marketSessionStatus: "unavailable", instrumentStatus: "online", receivedAt: Date.now(), ...asset } : null;
};
export const getBitgetCandles = (...args) => globalThis.flowTest.candles(...args);
export const buildSignals = () => Array.from({ length: 80 }, (_, index) => index === 79);
export const prepareBacktestCandles = () => Array.from({ length: 80 }, (_, index) => ({ timestamp: Date.now() - (80 - index) * 14_400_000 - 60_000, close: 100 }));
export const ALPHA_STRATEGIES = { sma_trend_v1: { label: "Synthetic SMA fixture" }, semi_breakout_v1: { label: "Synthetic semi-breakout fixture" } };

export const buildIssuerNewsQueries = () => Array(5).fill("question-focused fixture query");
export const gatherIssuerEvidence = async () => globalThis.flowTest.emptyIssuerNews ? [] : globalThis.flowTest.sourceRows;
export const issuerEvidenceLookbackDays = () => 30;
export const classifyMacroQuestion = (question) => /FOMC/i.test(question) ? "monetary_policy" : null;
export const buildMacroNewsQueries = () => ["site:federalreserve.gov FOMC", "FOMC Reuters"];
export const macroResearchLookbackDays = () => 365;
export const gatherMacroEvidence = async () => { globalThis.flowTest.macroCalls++; return globalThis.flowTest.macroRows; };
export const agentKeyIssuerResearch = async () => globalThis.flowTest.agentKeyFixture ?? ({ state: "unsupported", sources: [], context: "", tools: [] });
export const getSecCompanyResearch = async (ticker) => ({
  ticker,
  cik: globalThis.flowTest.fixtureCik ?? "0000000001",
  sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=1",
  financials: { quarterly: [{
    period: "Q3 2026",
    periodEnd: "2026-09-30",
    filed: "2026-10-25",
    form: "10-Q",
    revenue: 100,
    netIncome: 10,
    totalAssets: 500,
    totalLiabilities: 100,
    operatingCashFlow: 20,
    capitalExpenditure: 5,
    filedByMetric: { revenue: "2026-10-25", netIncome: "2026-10-26", totalAssets: "2026-10-25", totalLiabilities: "2026-10-25", operatingCashFlow: "2026-10-26", capitalExpenditure: "2026-10-26" },
  }, ...(globalThis.flowTest.manySecPeriods ? [
    ...["2026-06-30", "2026-03-31", "2025-12-31", "2025-09-30", "2025-06-30"].map(periodEnd => ({ period: periodEnd, periodEnd, filed: "2026-10-25", form: "10-Q", revenue: 123, netIncome: 12, totalAssets: 345, totalLiabilities: 67, operatingCashFlow: 89, capitalExpenditure: 10, filedByMetric: {} })),
    { period: "Q1 FY2025", periodEnd: "2024-12-31", filed: "2025-02-20", form: "10-Q", revenue: 2025, netIncome: 202.5, totalAssets: 4050, totalLiabilities: 2025, operatingCashFlow: 1012.5, capitalExpenditure: 506.25, filedByMetric: {} },
  ] : [])], annual: globalThis.flowTest.manySecPeriods ? Array.from({ length: 11 }, (_, index) => 2025 - index).map(year => ({ period: `FY ${year}`, periodEnd: `${year}-12-31`, filed: `${year + 1}-02-20`, form: "10-K", revenue: year, netIncome: year / 10, totalAssets: year * 2, totalLiabilities: year, operatingCashFlow: year / 2, capitalExpenditure: year / 4, filedByMetric: {} })) : [] },
  dividends: [],
  analystTargets: { status: "not_configured" },
});
export const recordProviderHealth = async () => {};
export const decideFuturesPaper = async (input) => {
  globalThis.flowTest.strategyResearch = input.research;
  return { action: "hold", confidence: 0.8, rationale: "Synthetic Strategy fixture hold; no paper fill.", evidence: ["Synthetic completed candle"], risks: [], invalidation: "Fixture ends" };
};
export const evaluateSmaCrossover = () => ({ fastSma: 101, slowSma: 100, previousFastSma: 99, previousSlowSma: 100 });
export const decideNightwatch = async (input) => {
  globalThis.flowTest.nightwatch = input;
  return { action: "hold", signal: "hold", confidence: 0.9, rationale: "Synthetic Nightwatch fixture held; no order.", evidence: ["Synthetic linked research fixture"], risks: [], invalidation: "Fixture ends", horizon: "test only", analysisProvider: { name: "gemini", model: "gemini-test" } };
};
export const normalizeNightwatchPreferences = (value) => ({ playbook_key: value.playbook_key ?? "sma_trend_v1" });
export const isNightwatchPlaybookKey = (value) => ["sma_trend_v1", "rsi_reversion_v1", "channel_breakout_v1", "weekend_drift_v1", "trend_pullback_v1", "semi_breakout_v1"].includes(value);
export const enqueueNightwatchEmail = async () => {};
export const drainEmailQueue = async () => {};
export const normalizeFuturesProposal = () => null;

export const getIssuerEarningsEvidence = async (...args) => {
  globalThis.flowTest.earningsEvidenceCalls ??= [];
  globalThis.flowTest.earningsEvidenceCalls.push(args);
  return globalThis.flowTest.earningsEvidence ?? { sources: globalThis.flowTest.officialFiling ? [globalThis.flowTest.officialFiling] : [], release: null, latestNoticeAt: null };
};
export const getSecCompanyIdentity = async () => null;

export const getBitgetCatalogObservation = async () => {
  globalThis.flowTest.catalogReads = (globalThis.flowTest.catalogReads ?? 0) + 1;
  return globalThis.flowTest.fixtureCatalog ?? null;
};
