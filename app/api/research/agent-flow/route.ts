import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerAuthState } from "@/lib/supabase/auth-user";
import { configuredAiProviders, type ProviderAttempt } from "@/lib/ai-fallback";
import { explicitTradeResearch, makeResearchAnswer, restorePublicSynthesisEvidence, takeResearchEvidence } from "@/lib/research-answer";
import { synthesizeResearch } from "@/lib/research-answer-server";
import { filingAnswer, filingAnswerLimitation, isContextualManagementOutlook, type FilingIssuer } from "@/lib/research-answer-filing";
import { getIssuerEarningsEvidence, type IssuerEarningsEvidence } from "@/lib/research-answer-sec";
import type { ProviderRoutingDecision } from "@/lib/provider-health";
import { getBitgetCatalogObservation } from "@/lib/bitget-instrument-catalog";
import { bitgetTokenIssuerEvidence, explainLinkedIssuerOutlook, resolveResearchThread, restoreResearchThreadScope, UNKNOWN_TOKEN_ISSUER, UNRESOLVED_RESEARCH_CONTEXT } from "@/lib/research-market-scope";
import { GUEST_RESEARCH_SCOPE_PREFIX, openGuestResearchScope, sealGuestResearchScope } from "@/lib/guest-research-scope";
import { buildEvidenceGraph } from "@/lib/evidence-graph";
import { getBitgetAsset, getBitgetCandles, getBitgetStockPerp, getIssuerName, STOCK_PERP_UNIVERSE } from "@/lib/bitget-market";
import { buildSignals, prepareBacktestCandles } from "@/lib/backtest";
import { buildFlowInstrumentDefinitions, extractResearchTickers, gateFlowTrade, limitFlowSources, sourceOnlyAssessment, tokenizedMarketReview, type FlowAssessment, type FlowSource } from "@/lib/agent-flow-policy";
import { buildIssuerNewsQueries, gatherIssuerEvidence, issuerEvidenceLookbackDays, type FlowEvidence } from "@/lib/agent-flow-sources";
import { agentKeyIssuerResearch } from "@/lib/agentkey-flow-sources";
import { buildMacroNewsQueries, classifyMacroQuestion, gatherMacroEvidence, macroResearchLookbackDays, type MacroEvidence, type MacroTopic } from "@/lib/macro-research-sources";
import { filterPersistableResearchSources } from "@/lib/research-source-limits";
import { recordProviderHealth } from "@/lib/provider-health";
import { getSecCompanyIdentity, getSecCompanyResearch } from "@/lib/sec-fundamentals";
import { createBacktestMarketObservation, verifyBacktestMarketObservation } from "@/lib/backtest-manifest";
import { readRequestCorrelationId } from "@/lib/request-correlation";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Stage = { id: string; agent: string; status: "running" | "complete" | "blocked"; title: string; detail: string; at: string; asset?: string };
type ResearchFact = { id: string; label: string; value: number; unit: string; periodEnd: string; fiscalPeriod?: string; filedAt: string; form: string; sourceUrl: string };
type MarketSnapshot = { ticker: string; issuer: string; sources: FlowEvidence[]; visibleSources: FlowEvidence[]; synthesisSources: FlowEvidence[]; agentKeyContext: string; agentKeyTools: Array<{ name: string; provider: string; costCredits: number }>; secStatus: "available" | "unavailable"; financialFacts: ResearchFact[]; filingIssuer: FilingIssuer | null; tokenIssuer: FlowEvidence | null; earningsEvidence: IssuerEarningsEvidence | null; perp: Awaited<ReturnType<typeof getBitgetStockPerp>>; spot: Awaited<ReturnType<typeof getBitgetAsset>>; candles: Awaited<ReturnType<typeof getBitgetCandles>> };
function secFactExcerpt(fact: ResearchFact) {
  return `${fact.label}: ${fact.value} ${fact.unit}; period ended ${fact.periodEnd}; filed ${fact.filedAt} (${fact.form}).`;
}
function boundedSecFacts(facts: ResearchFact[]): ResearchFact[] {
  const selected: ResearchFact[] = [];
  let length = 0;
  for (const fact of facts) {
    const nextLength = secFactExcerpt(fact).length + (selected.length ? 1 : 0);
    if (selected.length === 12 || length + nextLength > 1_200) break;
    selected.push(fact);
    length += nextLength;
  }
  return selected;
}
function researchSourcesFor(snapshot: Pick<MarketSnapshot, "financialFacts" | "sources">): FlowEvidence[] {
  if (!snapshot.financialFacts.length) return snapshot.sources;
  const filedAt = [...snapshot.financialFacts].map(fact => fact.filedAt).sort().at(-1) ?? null;
  const excerpt = snapshot.financialFacts.map(secFactExcerpt).join(" ");
  return takeResearchEvidence<FlowEvidence>([{ title: "SEC EDGAR company facts", url: snapshot.financialFacts[0].sourceUrl, publisher: "SEC EDGAR", publishedAt: filedAt, via: "Official source", snippet: excerpt }, ...snapshot.sources]);
}
async function settleWithin<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error("provider-timeout")), timeoutMs); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function readBoundedBody(request: Request, limitBytes: number): Promise<Uint8Array | null> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > limitBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
function sourceOnlyRead(snap: MarketSnapshot, tokenizedMarketQuestion: boolean): FlowAssessment {
  const publishers = new Set(snap.sources.map(source => source.publisher.trim().toLowerCase()).filter(Boolean));
  const latest = snap.sources[0];
  const date = latest?.publishedAt ? new Date(latest.publishedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null;
  return sourceOnlyAssessment({ ticker: snap.ticker, headlineCount: snap.sources.length, publishers: publishers.size, latestTitle: latest?.title, latestPublisher: latest?.publisher, latestDate: date, tokenizedMarketQuestion, spotSymbol: snap.spot?.symbol, spotPrice: snap.spot?.lastPrice, spotTimestamp: snap.spot?.providerTimestamp, perpSymbol: snap.perp?.symbol });
}

function event(type: "stage" | "result" | "error", payload: unknown) {
  return `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export async function GET(request: Request) {
  const auth = await getServerAuthState();
  const { user } = auth;
  if (auth.errorCode) return NextResponse.json({ error: "Tidelight could not verify your sign-in just now. Please retry shortly." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!user) return NextResponse.json({ error: "Sign in to reopen saved research." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const supabase = createAdminClient();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "A valid research record is required." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const { data, error } = await supabase.from("research_runs").select("summary").eq("id", id).eq("user_id", user.id).eq("event_type", "agent_flow").eq("status", "complete").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "That saved research record is unavailable." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const summary = data.summary && typeof data.summary === "object" && !Array.isArray(data.summary) ? { ...data.summary } as Record<string, unknown> : null;
  if (summary && Array.isArray(summary.assets)) {
    summary.assets = summary.assets.map((raw) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
      const asset = { ...raw } as Record<string, unknown>;
      if (!("marketObservation" in asset) && !("marketObservationDigest" in asset)) return asset;
      asset.marketObservationStatus = verifyBacktestMarketObservation(asset.marketObservation, asset.marketObservationDigest) ? "verified" : "unverified";
      if (asset.marketObservationStatus === "unverified") {
        delete asset.marketObservation;
        delete asset.marketObservationDigest;
      }
      return asset;
    });
  }
  return NextResponse.json({ summary }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const requestId = readRequestCorrelationId(request);
  const researchAsOf = new Date().toISOString();
  const analysisDeadline = Date.now() + 108_000;
  const auth = await getServerAuthState();
  const { user } = auth;
  if (auth.errorCode) return NextResponse.json({ error: "Tidelight could not verify your sign-in just now. Please retry shortly." }, { status: 503 });
  const guest = !user;
  if (guest) {
    try {
      const origin = request.headers.get("origin");
      if (!origin || new URL(origin).origin !== new URL(request.url).origin) return NextResponse.json({ error: "Open public research from Tidelight." }, { status: 403 });
    } catch { return NextResponse.json({ error: "Open public research from Tidelight." }, { status: 403 }); }
  }
  const supabase = createAdminClient();
  let body: { question?: unknown; judgeMode?: unknown; contextRunId?: unknown; followUpQuestion?: unknown; followUpScope?: unknown; workspaceContext?: unknown; researchMonitorId?: unknown; researchMonitorRevision?: unknown };
  if (Number(request.headers.get("content-length") ?? 0) > 6_000) return NextResponse.json({ error: "Keep the research request under 6 KB." }, { status: 413 });
  try {
    const bytes = await readBoundedBody(request, 6_000);
    if (!bytes) return NextResponse.json({ error: "Keep the research request under 6 KB." }, { status: 413 });
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return NextResponse.json({ error: "Send a valid question." }, { status: 400 });
    body = parsed as typeof body;
  } catch { return NextResponse.json({ error: "Send a valid question." }, { status: 400 }); }
  const question = typeof body.question === "string" ? body.question.trim().replace(/\s+/g, " ") : "";
  if (question.length < 5 || question.length > 500) return NextResponse.json({ error: "Ask a market question in 5 to 500 characters." }, { status: 400 });
  if (guest && body.judgeMode !== true) return NextResponse.json({ error: "Sign in to run research, or use the public Judge Mode research desk to start guest research." }, { status: 401 });
  if (guest && (body.contextRunId !== undefined || body.researchMonitorId !== undefined || body.researchMonitorRevision !== undefined || body.workspaceContext !== undefined)) return NextResponse.json({ error: "Guest research cannot access saved account context." }, { status: 403 });
  const legacyGuestToken = typeof body.followUpQuestion === "string" && body.followUpQuestion.startsWith(GUEST_RESEARCH_SCOPE_PREFIX);
  const guestFollowUp = guest && typeof body.followUpQuestion === "string" && !legacyGuestToken ? body.followUpQuestion.trim().replace(/\s+/g, " ") : "";
  if (body.followUpQuestion !== undefined && !legacyGuestToken && (!guest || guestFollowUp.length < 5 || guestFollowUp.length > 500)) return NextResponse.json({ error: "Follow-up context must be a previous public question." }, { status: 400 });
  const guestSecret = guest ? process.env.CRON_SECRET : undefined;
  const suppliedGuestScope = body.followUpScope ?? (legacyGuestToken ? body.followUpQuestion : undefined);
  const guestThread = guestSecret && suppliedGuestScope !== undefined
    ? openGuestResearchScope(suppliedGuestScope, guestSecret, Date.now(), STOCK_PERP_UNIVERSE) : null;
  if ((legacyGuestToken || body.followUpScope !== undefined) && (!guestThread || body.followUpScope !== undefined && body.followUpQuestion !== undefined)) {
    return NextResponse.json({ error: "That guest research context expired or is invalid. Start with a fresh question." }, { status: 400 });
  }
  const workspaceContext = typeof body.workspaceContext === "string" && body.workspaceContext.length <= 240 && /^\/(?!\/)[a-zA-Z0-9/_?=&.%+-]*$/.test(body.workspaceContext) ? body.workspaceContext : null;
  const contextRunId = typeof body.contextRunId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.contextRunId) ? body.contextRunId : null;
  let priorContext: { question: string; assets: Array<{ ticker: string; summary: string; stance: string; confidence: number; risks: string[] }> } | null = null;
  let storedPriorSummary: unknown = null;
  if (contextRunId && user) {
    const { data: priorRun } = await supabase.from("research_runs").select("question, summary, status").eq("id", contextRunId).eq("user_id", user.id).eq("status", "complete").maybeSingle();
    if (!priorRun) return NextResponse.json({ error: "That saved research context is unavailable." }, { status: 404 });
    const summary = priorRun.summary && typeof priorRun.summary === "object" ? priorRun.summary as Record<string, unknown> : {};
    storedPriorSummary = summary;
    const priorAssets = Array.isArray(summary.assets) ? summary.assets : [];
    priorContext = { question: priorRun.question, assets: priorAssets.flatMap((asset) => {
      if (!asset || typeof asset !== "object" || Array.isArray(asset)) return [];
      const row = asset as Record<string, unknown>;
      if (typeof row.ticker !== "string" || typeof row.summary !== "string") return [];
      return [{ ticker: row.ticker.slice(0, 16), summary: row.summary.slice(0, 700), stance: typeof row.stance === "string" ? row.stance.slice(0, 16) : "unclear", confidence: typeof row.confidence === "number" && Number.isFinite(row.confidence) ? Math.max(0, Math.min(1, row.confidence)) : 0, risks: Array.isArray(row.risks) ? row.risks.filter((risk): risk is string => typeof risk === "string").slice(0, 5).map((risk) => risk.slice(0, 180)) : [] }];
    }).slice(0, 3) };
  }
  const monitorId = typeof body.researchMonitorId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.researchMonitorId) ? body.researchMonitorId : null;
  let monitor: { id: string; ticker: string; thesis_revision: number } | null = null;
  if (body.researchMonitorId !== undefined && !monitorId) return NextResponse.json({ error: "That Research Monitor link is invalid." }, { status: 400 });
  if (monitorId && user) {
    if (!Number.isSafeInteger(body.researchMonitorRevision) || Number(body.researchMonitorRevision) < 1) return NextResponse.json({ error: "A valid thesis revision is required for this monitor review." }, { status: 400 });
    const { data: owned } = await supabase.from("research_monitors").select("id,ticker").eq("id", monitorId).eq("user_id", user.id).eq("status", "active").maybeSingle();
    if (!owned) return NextResponse.json({ error: "That active Research Monitor is unavailable." }, { status: 404 });
    const { data: revision } = await supabase.from("research_monitor_thesis_revisions").select("revision,thesis").eq("monitor_id", owned.id).eq("user_id", user.id).eq("revision", Number(body.researchMonitorRevision)).maybeSingle();
    if (!revision) return NextResponse.json({ error: "That saved thesis revision is unavailable." }, { status: 404 });
    const expectedQuestion = `For ${owned.ticker}, evaluate this thesis: ${revision.thesis}`.trim().replace(/\s+/g, " ");
    if (question !== expectedQuestion) return NextResponse.json({ error: "The saved thesis question changed. Reopen the monitor review to use the selected revision." }, { status: 409 });
    monitor = { id: owned.id, ticker: owned.ticker, thesis_revision: revision.revision };
  }
  const currentTickers = extractResearchTickers(`${question} ${workspaceContext ?? ""}`, STOCK_PERP_UNIVERSE);
  const currentMacroTopic = currentTickers.length ? null : classifyMacroQuestion(question);
  const previousQuestion = priorContext?.question ?? guestFollowUp;
  const previousTickers = extractResearchTickers(previousQuestion, STOCK_PERP_UNIVERSE);
  const scopedPriorTickers = priorContext?.assets.map(asset => asset.ticker).filter(ticker => STOCK_PERP_UNIVERSE.some(symbol => symbol === `${ticker}USDT`)) ?? guestThread?.tickers ?? previousTickers;
  const tickers = currentTickers.length || currentMacroTopic ? currentTickers : scopedPriorTickers;
  const macroTopic: MacroTopic | null = tickers.length ? null : currentMacroTopic ?? classifyMacroQuestion(previousQuestion);
  const previousMacro = scopedPriorTickers.length ? null : classifyMacroQuestion(previousQuestion);
  const continuing = Boolean((previousQuestion || guestThread) && (currentMacroTopic
    ? currentMacroTopic === previousMacro
    : currentTickers.length ? currentTickers.some(ticker => scopedPriorTickers.includes(ticker)) : true));
  const priorThread = continuing ? guestThread ?? restoreResearchThreadScope(storedPriorSummary, previousQuestion, scopedPriorTickers, STOCK_PERP_UNIVERSE) : null;
  const threadDecision = tickers.length ? resolveResearchThread({ question, tickers, contracts: STOCK_PERP_UNIVERSE,
    prior: priorThread, issuerOutlook: isContextualManagementOutlook(question) }) : null;
  const researchContext = continuing && !threadDecision?.fresh && threadDecision?.market.kind !== "unresolved_context"
    ? priorContext ?? (guestFollowUp ? { question: guestFollowUp } : null) : null;
  const sourceQuestion = researchContext && previousQuestion && !currentMacroTopic && !/\b(?:Q[1-4]|FY\s*\d+|20\d{2})\b/i.test(question) ? `${question} (following: ${previousQuestion.slice(0, 500)})` : question;
  const tradeRequested = explicitTradeResearch(question);
  if (monitor && (!tickers.includes(monitor.ticker) || macroTopic)) return NextResponse.json({ error: `Name ${monitor.ticker} in the company research question for this monitor.` }, { status: 422 });
  if (!tickers.length && !macroTopic) return NextResponse.json({ error: "Name a supported US stock, or ask about a dated FOMC, CPI, or employment release." }, { status: 422 });
  if (guest) {
    if (!guestSecret) return NextResponse.json({ error: "Public research is temporarily unavailable." }, { status: 503 });
    const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const fingerprint = createHmac("sha256", guestSecret).update(`guest-research:${ip}`).digest("hex");
    const { data: allowed, error } = await supabase.rpc("reserve_guest_research", { p_fingerprint: fingerprint });
    if (error) return NextResponse.json({ error: "Public research capacity could not be checked. Retry shortly." }, { status: 503 });
    if (allowed !== true) return NextResponse.json({ error: "Public research has reached its hourly or daily limit for this connection. Sign in for your private research workspace." }, { status: 429 });
  }
  let runId = crypto.randomUUID();
  if (user) {
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const { count, error: limitError } = await supabase.from("research_runs").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", hourAgo);
    if (limitError) return NextResponse.json({ error: "Research capacity could not be checked. Retry shortly." }, { status: 503 });
    if ((count ?? 0) >= 10) return NextResponse.json({ error: "You’ve reached the hourly research limit. Try again later." }, { status: 429 });
    const { data: run, error: runError } = await supabase.from("research_runs").insert({ user_id: user.id, question, status: "collecting", event_type: "agent_flow" }).select("id").single();
    if (runError || !run) return NextResponse.json({ error: "Could not start a private research record." }, { status: 503 });
    runId = run.id;
  }

  const encoder = new TextEncoder();
  const trace: Stage[] = [];
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const push = (type: "stage" | "result" | "error", payload: unknown) => {
        if (request.signal.aborted) return;
        try { controller.enqueue(encoder.encode(event(type, payload))); } catch { }
      };
      const stage = (agent: string, status: Stage["status"], title: string, detail: string, asset?: string) => {
        const activeIndex = trace.findIndex(item => item.agent === agent && (item.asset ?? "") === (asset ?? "") && item.status === "running");
        const item = { id: activeIndex >= 0 ? trace[activeIndex].id : crypto.randomUUID(), agent, status, title, detail, at: new Date().toISOString(), ...(asset ? { asset } : {}) };
        if (activeIndex >= 0) trace[activeIndex] = item;
        else trace.push(item);
        push("stage", item);
      };
      try {
        const providerAttempts: ProviderAttempt[] = [];
        let providerRouting: ProviderRoutingDecision | null = null;
        if (macroTopic) {
          const topicLabel = macroTopic === "monetary_policy" ? "Federal Reserve policy" : macroTopic === "inflation" ? "U.S. inflation" : "U.S. labor market";
          stage("Coordinator", "complete", "Macro research question framed", `Researching ${topicLabel} as an information-only macro brief. No stock quote, derivative, candle, or trading provider is used.`);
          stage("Macro evidence", "running", "Finding official and independent sources", "Checking Federal Reserve or BLS coverage alongside bounded independent reporting for the requested period.");
          let omittedDuringMacroGather = 0;
          const macroCandidates: MacroEvidence[] = await settleWithin(gatherMacroEvidence(sourceQuestion, () => omittedDuringMacroGather++), 18_000);
          const { items: boundedMacroSources, omittedOversizedLinks: omittedAfterMacroGather } = filterPersistableResearchSources(macroCandidates.filter(source => typeof source?.url === "string"));
          const macroSources = takeResearchEvidence([...boundedMacroSources.filter(source => source.sourceKind === "official"), ...boundedMacroSources]);
          const omittedMacroSources = omittedDuringMacroGather + omittedAfterMacroGather;
          const sourcesForMacro: FlowEvidence[] = macroSources.map(source => ({ ...source, via: source.sourceKind === "official" ? "Official source" : "Independent reporting" }));
          const officialCount = macroSources.filter(source => source.sourceKind === "official").length;
          const independentCount = macroSources.filter(source => source.sourceKind === "independent_reporting").length;
          stage("Macro evidence", macroSources.length ? "complete" : "blocked", `${macroSources.length} macro sources collected`, `${macroSources.length ? `${officialCount} official Fed/BLS source${officialCount === 1 ? "" : "s"} and ${independentCount} independent report${independentCount === 1 ? "" : "s"} matched the request. Each source remains linked below.` : "No attributable Federal Reserve/BLS or allowlisted independent coverage matched this dated question."}${omittedMacroSources ? ` Omitted ${omittedMacroSources} source link${omittedMacroSources === 1 ? "" : "s"} outside the database-safe 2,000-byte / 4,096-character URL limit.` : ""}`);
          const allSources = user ? macroSources.map(source => ({ research_run_id: runId, url: source.url, title: source.title.slice(0, 300), publisher: source.publisher.slice(0, 120), published_at: source.publishedAt, source_type: "web", excerpt: source.snippet.slice(0, 3_500) })) : [];
          if (allSources.length) {
            const { error } = await supabase.from("research_sources").upsert(allSources, { onConflict: "research_run_id,url", ignoreDuplicates: true });
            if (error) throw new Error(`source-record-failed:${error.code}`);
          }
          if (user) { const { error: analyzingError } = await supabase.from("research_runs").update({ status: "analyzing" }).eq("id", runId).eq("user_id", user.id); if (analyzingError) throw new Error(`research-status-failed:${analyzingError.code}`); }
          stage("Research analyst", "running", "Separating data from interpretation", "Summarizing official measurements and policy decisions separately from independent reporting and market expectations.");
          let model: Awaited<ReturnType<typeof synthesizeResearch>> | null = null;
          let synthesisProvider: string | null = null;
          if (configuredAiProviders().length && macroSources.length) {
            try {
              model = await synthesizeResearch({ question, priorContext: researchContext, marketScope: "macro", macroTopic, assets: [{ ticker: "MACRO", issuer: topicLabel, sources: sourcesForMacro }] }, {
                budgetMs: 45_000, deadlineAt: analysisDeadline, healthAware: true,
                onProviderRouting: decision => { providerRouting = decision; },
                onAttempt: attempt => { if (providerAttempts.length < 6) providerAttempts.push(attempt); },
                onSuccess: provider => { synthesisProvider = `${provider.label === "qwen" ? "Qwen" : "Gemini"} · ${provider.model}`; },
              });
              stage("Research analyst", "complete", "Macro answer ready", "The answer is linked to the available dated sources.");
            } catch (cause) {
              console.error("agent-flow-macro-ai-unavailable", cause instanceof Error ? cause.message : "unknown");
              stage("Research analyst", "blocked", "Could not verify a macro answer", "Official and independent source links remain available.");
            }
          } else stage("Research analyst", "blocked", "Could not verify a macro answer", macroSources.length ? "No AI provider is configured. Source links remain available." : "No qualifying macro sources were returned.");
          const fallback: FlowAssessment = {
            summary: macroSources.length ? `Collected ${macroSources.length} dated ${topicLabel.toLowerCase()} source${macroSources.length === 1 ? "" : "s"}. Open the cited sources to review official measurements and independent context; no unsourced macro conclusion is established.` : `No attributable sources matched this ${topicLabel.toLowerCase()} question, so the event's data and interpretation are not established.`,
            stance: "unclear", confidence: 0, confidenceCapped: true, citedUrls: [], supportingEvidence: [], counterEvidence: [],
            risks: ["This is macro research only; no stock or trading conclusion is provided."], nextCheck: "Review the linked Federal Reserve or BLS release and compare it with independent reporting.",
          };
          const assessment = model?.assessments.MACRO ?? fallback;
          const answer = makeResearchAnswer(model?.rows ?? [], 1);
          const gateReasons = ["Macro research is information-only; no instrument, market signal, or trading handoff is available.", ...(macroSources.length ? [] : ["No matching official or allowlisted independent sources were retrieved."]), ...(!model?.assessments.MACRO ? ["No verified AI assessment was returned; only source links are shown."] : [])];
          const asset = {
            ticker: "MACRO", issuer: topicLabel, summary: assessment.summary, stance: assessment.stance,
            confidence: assessment.confidence, confidenceCapped: Boolean(assessment.confidenceCapped), tradeable: false,
            gateReasons, sources: sourcesForMacro.map(({ title, url, publisher, publishedAt, via }) => ({ title, url, publisher, publishedAt, via })),
            market: { perpSymbol: null, perpLastPrice: null, perpProviderTimestamp: null, spotSymbol: null, spotLastPrice: null, spotProviderTimestamp: null, lastPrice: null, providerTimestamp: null, interval: null, candles: [] },
            handoff: null, evidenceBalance: { supporting: assessment.supportingEvidence, counter: assessment.counterEvidence }, risks: assessment.risks, nextCheck: assessment.nextCheck,
          };

          const evidenceGraph = buildEvidenceGraph({ question, asOf: new Date().toISOString(), synthesisMode: synthesisProvider ? "model" : "source_only", assets: [{ ...asset, sources: macroSources.map(source => ({ title: source.title, url: source.url, publisher: source.publisher, publishedAt: source.publishedAt, via: source.sourceKind === "official" ? "Official source" as const : "Independent reporting" as const, snippet: source.snippet })) }] });
          stage("Coordinator", answer.status === "unavailable" ? "blocked" : "complete", answer.status === "answered" ? "Answer ready" : answer.status === "partial" ? "Partial answer ready" : "No answer verified", "Supporting sources remain available with the response.");
          const result = { ...(user ? { researchRunId: runId } : { guestSessionResult: true, guestThreadQuestion: continuing ? guestFollowUp : question }), question, answer, researchType: "macro" as const, macroTopic, synthesis: synthesisProvider ? { mode: "model" as const, provider: synthesisProvider } : { mode: "source_only" as const, provider: null }, evidenceGraph, ...(providerAttempts.length || providerRouting ? { operationalDiagnostics: { providerAttempts, ...(providerRouting ? { providerRouting } : {}) } } : {}), researchCoverage: { mode: "macro", lookbackDays: macroResearchLookbackDays(question), queriesPerTicker: buildMacroNewsQueries(question).length * 2, collectedItems: macroSources.length, publishers: new Set(macroSources.map(source => source.publisher)).size, sourceDomains: new Set(macroSources.map(source => source.publisherDomain)).size, collectedAt: new Date().toISOString(), limitations: ["Macro coverage is bounded to Federal Reserve/BLS sources and an allowlist of independent publishers.", "Market expectations are reporting context, not a policy outcome or forecast.", "Source links exceeding 2,000 UTF-8 bytes or 4,096 characters are omitted from saved research."] }, assets: [asset], tradeable: false, trace, ...(user && contextRunId ? { contextRunId } : {}) };
          await recordProviderHealth(providerAttempts, requestId);
          if (user) { const { error: saveError } = await supabase.from("research_runs").update({ status: "complete", completed_at: new Date().toISOString(), summary: result }).eq("id", runId).eq("user_id", user.id); if (saveError) { stage("Coordinator", "blocked", "Private trace could not be saved", "No trading handoff was offered because the macro research record was not committed."); throw new Error(`research-save-failed:${saveError.code}`); } }
          push("result", result);
          return;
        }
        if (!threadDecision) throw new Error("missing-research-thread");
        const marketScope = threadDecision.market;
        const unsafeContext = marketScope.kind === "unresolved_context";
        const allowAnalysis = !unsafeContext && !threadDecision.datedOutlook;
        const tokenizedMarketQuestion = marketScope.kind === "tokenized";
        const linkedOutlook = marketScope.kind === "token_issuer_outlook" ? marketScope : null;
        const tokenEvidence = linkedOutlook?.ticker ? settleWithin(getBitgetCatalogObservation(), 6_000)
          .then(catalog => bitgetTokenIssuerEvidence(catalog, linkedOutlook.ticker, Date.now())).catch(() => null) : Promise.resolve(null);
        stage("Coordinator", "complete", "Question framed", `${tokenizedMarketQuestion ? "Researching issuer evidence and the explicitly requested tokenized market." : "Researching issuer and stock-perpetual context only."} A question-focused discovery pass and complementary bounded news searches per issuer, followed by corroboration and risk gates.${workspaceContext ? ` Opened from ${workspaceContext}.` : ""}`);
        stage("Market scout", "running", "Mapping current market and coverage", tokenizedMarketQuestion ? "Checking issuer evidence, the requested tokenized instrument, and market context. Headlines remain discovery references until reviewed." : "Checking issuer coverage and relevant stock-perpetual context. Headlines remain discovery references until reviewed.");
        const oversizedIssuerLinks = new Map<string, number>();
        const snapshots: MarketSnapshot[] = await Promise.all(tickers.map(async ticker => {
          const symbol = `${ticker}USDT`;
          const [perp, spot, candles, sources, agentKeyResearch, sec] = await Promise.allSettled([
            settleWithin(getBitgetStockPerp(symbol), 18_000),
            tokenizedMarketQuestion ? settleWithin(getBitgetAsset(`R${ticker}USDT`), 18_000) : Promise.resolve(null),
            settleWithin(getBitgetCandles(symbol, "4H", 100, "USDT-FUTURES"), 18_000),
            settleWithin(gatherIssuerEvidence(ticker, getIssuerName(ticker), sourceQuestion, () => oversizedIssuerLinks.set(ticker, (oversizedIssuerLinks.get(ticker) ?? 0) + 1)), 18_000),
            linkedOutlook || !allowAnalysis ? Promise.resolve({ state: "unavailable" as const, reason: null, sources: [], context: "", tools: [] })
              : settleWithin(agentKeyIssuerResearch(ticker, getIssuerName(ticker), undefined, sourceQuestion), 12_000),
            settleWithin(getSecCompanyResearch(ticker, null, { asOf: researchAsOf, includeAnalystTargets: false }), 18_000),
          ]);
          const market = perp.status === "fulfilled" ? perp.value : null;
          const spotAsset = spot.status === "fulfilled" && spot.value?.isReality && spot.value.underlyingTicker === ticker ? spot.value : null;
          const feedEvidence = sources.status === "fulfilled" ? sources.value : [];
          const liveAgentKey = agentKeyResearch.status === "fulfilled" ? agentKeyResearch.value : { state: "unavailable" as const, reason: null, sources: [], context: "", tools: [] };
          const liveEvidence = liveAgentKey.sources;
          const secResearch = sec.status === "fulfilled" ? sec.value : null;
          const financialFacts: ResearchFact[] = [];
          const quarterly = secResearch?.financials.quarterly ?? [];
          const annual = secResearch?.financials.annual ?? [];
          const annualFocus = /\b(?:annual|fiscal year|year ended|FY\s?20\d{2}|10-K)\b/i.test(question);
          const defaultPeriods = annualFocus ? [...annual.slice(0, 6), ...quarterly.slice(0, 2)] : [...quarterly.slice(0, 6), ...annual.slice(0, 2)];
          const quarterMatches = [...question.matchAll(/\bQ([1-4])\s*(?:FY\s*)?(20\d{2})\b/gi)];
          const quarterStrippedQuestion = question.replace(/\bQ[1-4]\s*(?:FY\s*)?20\d{2}\b/gi, " ");
          const yearMatches = [...quarterStrippedQuestion.matchAll(/\b(?:FY\s*|fiscal year\s+|year ended\s+)(20\d{2})\b/gi)];
          const requestedLabels = [...quarterMatches.map(match => `Q${match[1]} FY${match[2]}`), ...yearMatches.map(match => `FY ${match[1]}`)];
          const allPeriods = [...annual, ...quarterly];
          const requestedPeriods = requestedLabels.map(label => allPeriods.find(candidate => candidate.period === label)).filter((period): period is NonNullable<typeof period> => Boolean(period)).filter((period, index, periods) => periods.indexOf(period) === index);
          const requestedPeriodsSeen = new Set(requestedPeriods);
          const selectedPeriods = [...requestedPeriods, ...defaultPeriods.filter(period => !requestedPeriodsSeen.has(period)).slice(0, Math.max(0, 8 - requestedPeriods.length))];
          const metricLabels = [["revenue", "Revenue"], ["netIncome", "Net income"], ["operatingCashFlow", "Operating cash flow"], ["capitalExpenditure", "Capital expenditure"], ["totalAssets", "Total assets"], ["totalLiabilities", "Total liabilities"]] as const;
          const factOrder = requestedPeriods.length > 1
            ? metricLabels.flatMap(([key]) => requestedPeriods.map(period => ({ period, key }))).concat(metricLabels.flatMap(([key]) => selectedPeriods.filter(period => !requestedPeriodsSeen.has(period)).map(period => ({ period, key }))))
            : selectedPeriods.flatMap(period => metricLabels.map(([key]) => ({ period, key })));
          for (const { period, key } of factOrder) {
            const label = metricLabels.find(([metric]) => metric === key)?.[1];
            const value = period[key];
            if (label && typeof value === "number" && Number.isFinite(value)) financialFacts.push({ id: `${period.form}:${period.periodEnd}:${key}`, label: `Period ended ${period.periodEnd} ${label}`, value, unit: "USD", periodEnd: period.periodEnd, fiscalPeriod: period.period, filedAt: period.filedByMetric[key] ?? period.filed, form: period.form, sourceUrl: `https://data.sec.gov/api/xbrl/companyfacts/CIK${secResearch!.cik}.json` });
          }
          const capturedFacts = boundedSecFacts(financialFacts);
          stage("SEC filings", sec.status === "fulfilled" && capturedFacts.length ? "complete" : "blocked", sec.status === "fulfilled" ? `${ticker}: ${capturedFacts.length} filed facts` : `${ticker}: SEC facts unavailable`, capturedFacts.length ? `${capturedFacts.length} dated reported values from SEC company facts are available.` : "No eligible SEC facts were retrieved; missing financials are not inferred.", ticker);
          const secIdentity = secResearch ?? await settleWithin(getSecCompanyIdentity(ticker), 2_500).catch(() => null);
          const allowGuidance = allowAnalysis && !tokenizedMarketQuestion && !tradeRequested
            ? linkedOutlook ? linkedOutlook.ticker === ticker && tokenEvidence.then(Boolean) : true : false;
          const earningsEvidence = secIdentity ? await getIssuerEarningsEvidence(secIdentity.cik, researchAsOf, sourceQuestion,
            { question, issuer: { cik: secIdentity.cik, ticker, companyName: secIdentity.companyName }, facts: capturedFacts, allowGuidance }) : null;
          const tokenIssuer = linkedOutlook?.ticker === ticker ? await tokenEvidence : null;
          const officialSources = [...(earningsEvidence?.sources ?? []), ...(tokenIssuer ? [tokenIssuer] : [])];
          const official = new Set(officialSources.map(source => source.url));
          const evidenceCandidates = [...officialSources, ...feedEvidence.filter(source => source?.via === "Issuer primary source"), ...liveEvidence, ...feedEvidence];
          const distinctCandidates = new Map<string, FlowEvidence>();
          for (const source of evidenceCandidates) {
            if (typeof source?.url === "string" && !distinctCandidates.has(source.url)) distinctCandidates.set(source.url, source);
          }
          const { items: boundedEvidence, omittedOversizedLinks: postEnrichmentOmissions } = filterPersistableResearchSources([...distinctCandidates.values()]);
          const persistableEvidence = takeResearchEvidence(boundedEvidence);
          const omittedLongUrls = postEnrichmentOmissions + (oversizedIssuerLinks.get(ticker) ?? 0);
          const ranked = persistableEvidence.sort((a, b) => Date.parse(b.publishedAt ?? "") - Date.parse(a.publishedAt ?? ""));
          const evidence = limitFlowSources([...ranked.filter(source => official.has(source.url)), ...ranked.filter(source => !official.has(source.url))], 40);
          const isPrimary = (item: FlowEvidence) => item.via === "Issuer primary source" || item.via === "Official source";
          const visibleSources = limitFlowSources(researchSourcesFor({ financialFacts: capturedFacts, sources: [...evidence.filter(isPrimary), ...evidence.filter(item => !isPrimary(item))] }), 30);
          const linkedAgentKeySources = visibleSources.filter(source => source.via === "AgentKey").length;
          const hasPublicEvidence = evidence.some(source => source.via !== "AgentKey");
          const agentKeyTools = liveAgentKey.tools.map(tool => ({ name: tool.name, provider: tool.provider, costCredits: tool.costCredits }));
          const toolNames = agentKeyTools.map(tool => tool.name).join(", ");
          stage(
            "Evidence search",
            evidence.length ? "complete" : "blocked",
            linkedAgentKeySources
              ? `${ticker}: AgentKey added ${linkedAgentKeySources} linked headlines`
              : hasPublicEvidence
                ? `${ticker}: public sources used`
                : `${ticker}: no attributable coverage`,
            `${linkedAgentKeySources
              ? `AgentKey tools: ${toolNames}. Dated links appear in the source list alongside available public references.`
              : liveAgentKey.state === "used"
                ? `AgentKey completed ${liveAgentKey.tools.length} read-only tool${agentKeyTools.length === 1 ? "" : "s"}${toolNames ? ` (${toolNames})` : ""} but returned no eligible article links. ${hasPublicEvidence ? "Public-feed results are shown below." : "Public feeds also returned no recent, attributable links."}`
                : `AgentKey research was ${liveAgentKey.state}${liveAgentKey.reason ? ` (${liveAgentKey.reason})` : ""}; ${hasPublicEvidence ? "public-feed results are shown below." : "public feeds returned no recent, attributable links."}`}${omittedLongUrls ? ` Omitted ${omittedLongUrls} source link${omittedLongUrls === 1 ? "" : "s"} outside the database-safe 2,000-byte / 4,096-character URL limit.` : ""}`,
            ticker,
          );
          return { ticker, issuer: market?.name ?? spotAsset?.name ?? getIssuerName(ticker), secStatus: sec.status === "fulfilled" ? "available" as const : "unavailable" as const, financialFacts: capturedFacts, filingIssuer: secIdentity ? { cik: secIdentity.cik, ticker, companyName: secIdentity.companyName } : null, tokenIssuer, earningsEvidence, agentKeyContext: liveAgentKey.context, agentKeyTools, perp: market, spot: spotAsset,
            candles: market && candles.status === "fulfilled" ? candles.value : [], sources: evidence, visibleSources,
            synthesisSources: restorePublicSynthesisEvidence(visibleSources, feedEvidence) };
        }));
        const lookbackDays = issuerEvidenceLookbackDays(sourceQuestion);
        for (const snap of snapshots) stage("Evidence scout", snap.sources.length ? "complete" : "blocked", `${snap.ticker}: ${snap.sources.length} source headlines`, snap.sources.length ? `Collected dated headlines from the last ${lookbackDays} days across ${new Set(snap.sources.map(source => source.publisher)).size} publishers; ${new Set(snap.sources.map(source => new URL(source.url).hostname)).size} source domains, original links attached below.` : `No attributable public coverage was reached within the ${lookbackDays}-day search window.`, snap.ticker);
        stage("Market scout", "complete", "Market and coverage map complete", `Checked ${snapshots.reduce((n, snap) => n + snap.sources.length, 0)} dated source items across ${snapshots.reduce((n, snap) => n + new Set(snap.sources.map(source => source.publisher)).size, 0)} ticker-publisher pairs. Verified ${snapshots.filter(snap => snap.perp).length} of ${snapshots.length} stock perpetual references${tokenizedMarketQuestion ? ` and ${snapshots.filter(snap => snap.spot).length} requested tokenized spot markets` : ""}.`);
        const allSources = user ? snapshots.flatMap(snap => researchSourcesFor(snap).map(source => ({ research_run_id: runId, url: source.url, title: source.title.slice(0, 300), publisher: source.publisher.slice(0, 120), published_at: source.publishedAt, source_type: "web", excerpt: source.snippet.slice(0, 3_500) }))) : [];
        if (allSources.length) {
          const { error } = await supabase.from("research_sources").upsert(allSources, { onConflict: "research_run_id,url", ignoreDuplicates: true });
          if (error) throw new Error(`source-record-failed:${error.code}`);
        }
        if (user) { const { error: analyzingError } = await supabase.from("research_runs").update({ status: "analyzing" }).eq("id", runId).eq("user_id", user.id); if (analyzingError) throw new Error(`research-status-failed:${analyzingError.code}`); }

        stage("Research analyst", "running", "Cross-checking the evidence", "Reviewing primary issuer excerpts alongside headline coverage for corroboration, disagreement, timing, and exact source links. Excerpts remain partial and are not treated as complete filings.");
        let model: Awaited<ReturnType<typeof synthesizeResearch>> | null = null;
        let synthesisProvider: string | null = null;
        if (allowAnalysis && !linkedOutlook && configuredAiProviders().length && snapshots.some(snap => snap.visibleSources.length)) {
          try {
            model = await synthesizeResearch({
              question, marketScope: tokenizedMarketQuestion ? "tokenized" : "issuer", priorContext: researchContext,
              instrumentDefinitions: buildFlowInstrumentDefinitions(snapshots, tokenizedMarketQuestion),
              assets: snapshots.map(snap => ({ ticker: snap.ticker, issuer: snap.issuer, sources: snap.synthesisSources })),
            }, {
              budgetMs: 45_000, deadlineAt: analysisDeadline, healthAware: true,
              onProviderRouting: decision => { providerRouting = decision; },
              onAttempt: attempt => { if (providerAttempts.length < 6) providerAttempts.push(attempt); },
              onSuccess: provider => { synthesisProvider = `${provider.label === "qwen" ? "Qwen" : "Gemini"} · ${provider.model}`; },
            });
            stage("Research analyst", "complete", "Answer drafted", "The answer is linked to the available sources.");
          } catch (cause) {
            console.error("agent-flow-ai-unavailable", cause instanceof Error ? cause.message : "unknown");
            stage("Research analyst", "blocked", "Could not verify a full answer", "Checking if the filing supports a partial answer.");
          }
        } else stage("Research analyst", "blocked", "Could not verify a full answer", "Checking what the available filings can support.");
        const assessments = model?.assessments ?? {};
        const fallbackRows = allowAnalysis && !tokenizedMarketQuestion && !tradeRequested ? snapshots.flatMap(snap => {
          if (assessments[snap.ticker] || linkedOutlook && !snap.tokenIssuer) return [];
          const fallback = filingAnswer(question, snap.financialFacts, Date.parse(researchAsOf), snap.visibleSources.filter(source => source.via === "Official source"), snap.earningsEvidence ?? undefined, snap.filingIssuer);
          return fallback ? [{ ticker: snap.ticker, ...(snap.tokenIssuer ? explainLinkedIssuerOutlook(fallback, snap.ticker, snap.tokenIssuer) : fallback), status: fallback.status ?? "partial" as const }] : [];
        }) : [];
        const answer = makeResearchAnswer([...(model?.rows ?? []), ...fallbackRows], snapshots.length,
          unsafeContext ? UNRESOLVED_RESEARCH_CONTEXT : linkedOutlook && !snapshots.some(snap => snap.tokenIssuer) ? UNKNOWN_TOKEN_ISSUER :
            (!tokenizedMarketQuestion || threadDecision.datedOutlook) && !tradeRequested ? filingAnswerLimitation(question) : undefined);
        const researchThreadScope = threadDecision.thread;
        const now = Date.now();
        const guestThreadScope = guestSecret ? sealGuestResearchScope(researchThreadScope, guestSecret, now) : null;
        const assets = snapshots.map(snap => {
          const assessment = assessments[snap.ticker] ?? sourceOnlyRead(snap, tokenizedMarketQuestion);
          let completed: MarketSnapshot["candles"] = [];
          try { if (snap.perp) completed = prepareBacktestCandles(snap.candles, "4H", now); }
          catch { }
          const marketObservation = snap.perp ? createBacktestMarketObservation({ asset: snap.perp, candles: completed, interval: "4H", capturedAt: now }) : null;
          const signals = completed.length >= 60 ? buildSignals(completed, "sma_trend_v1") : [];
          const latestEnd = completed.length ? completed.at(-1)!.timestamp + 4 * 3_600_000 : null;
          const gate = gateFlowTrade({ assessment, sources: snap.sources, marketVerified: Boolean(snap.perp), marketTimestamp: snap.perp?.providerTimestamp ?? null,
            lastCompletedCandleEnd: latestEnd, completedCandles: completed.length, currentSignal: Boolean(signals.at(-1)), previousSignal: Boolean(signals.at(-2)), now });
          const gateReasons = assessments[snap.ticker] ? gate.reasons : ["No verified AI assessment was returned; headlines alone cannot unlock trade review.", ...gate.reasons];
          const reviewAllowed = tradeRequested && model?.rows.some(row => row.ticker === snap.ticker && row.status === "answered") === true && gate.tradeable;
          const destinations = reviewAllowed && user && snap.perp ? [
            { mode: "paper_futures" as const, label: "Review a paper futures check", href: `/futures?symbol=${encodeURIComponent(snap.perp.symbol)}&researchRunId=${encodeURIComponent(runId)}` },
            ...(tokenizedMarketQuestion && gate.direction === "long" && snap.spot ? [{ mode: "live_spot" as const, label: "Review a live rToken spot order", href: `/trading?symbol=${encodeURIComponent(snap.spot.symbol)}` }] : []),
          ] : [];
          if (tradeRequested) stage("Alpha Factory", signals.length ? "complete" : "blocked", `${snap.ticker}: completed-candle rule`, signals.length ? `SMA 20/50 checked on ${completed.length} completed 4H bars; ${signals.at(-1) !== signals.at(-2) ? "fresh transition" : "no fresh transition"}.` : snap.perp ? "Too few completed candles to test the fixed rule." : "Stock perpetual could not be verified.", snap.ticker);
          if (tradeRequested) stage("Trading agent", reviewAllowed && user ? "complete" : "blocked", `${snap.ticker}: ${reviewAllowed && user ? "eligible for order review" : "research only"}`, reviewAllowed && user ? "Source coverage, market freshness, confidence, and the fixed Alpha rule align. You must still choose and confirm any action." : guest && reviewAllowed ? "Research gates passed, but public judge sessions are read-only. Sign in to continue to a separate paper review." : gateReasons.join(" ") || "Only an evidence-backed answer can advance to review.", snap.ticker);
          return { ticker: snap.ticker, issuer: snap.issuer, summary: assessment.summary, stance: assessment.stance, confidence: assessment.confidence, confidenceCapped: Boolean(assessment.confidenceCapped), ...(tokenizedMarketQuestion ? { tokenizedMarketReview: tokenizedMarketReview({ ticker: snap.ticker, spotSymbol: snap.spot?.symbol ?? null, spotPrice: snap.spot?.lastPrice ?? null, spotTimestamp: snap.spot?.providerTimestamp ?? null, now }) } : {}),
            tradeable: reviewAllowed, gateReasons, sources: snap.visibleSources.map(({ title, url, publisher, publishedAt, via }): FlowSource => ({ title, url, publisher, publishedAt, via })),
            market: { perpSymbol: snap.perp?.symbol ?? null, perpLastPrice: snap.perp?.lastPrice ?? null, perpProviderTimestamp: snap.perp?.providerTimestamp ?? null, ...(tokenizedMarketQuestion ? { spotSymbol: snap.spot?.symbol ?? null, spotLastPrice: snap.spot?.lastPrice ?? null, spotProviderTimestamp: snap.spot?.providerTimestamp ?? null } : {}), lastPrice: snap.perp?.lastPrice ?? null, providerTimestamp: snap.perp?.providerTimestamp ?? null, interval: completed.length ? "4H" : null, candles: completed.slice(-30).map(candle => ({ timestamp: candle.timestamp, close: candle.close })) },
            ...(user && marketObservation ? { marketObservation: marketObservation.observation, marketObservationDigest: marketObservation.digest } : {}),
            handoff: reviewAllowed ? { destinations, reason: tokenizedMarketQuestion ? "Eligible for a separate, user-confirmed order review. Paper futures and live rToken spot use different instruments and accounts." : "Eligible for a separate, user-confirmed paper review. No order has been sent." } : null,
            evidenceBalance: { supporting: assessment.supportingEvidence, counter: assessment.counterEvidence },
            risks: assessment.risks, nextCheck: assessment.nextCheck };
        });
        const evidenceGraph = buildEvidenceGraph({ question, asOf: new Date(now).toISOString(), synthesisMode: synthesisProvider ? "model" : "source_only", assets: assets.map(asset => ({ ...asset, synthesisMode: assessments[asset.ticker] ? "model" : "source_only", sources: researchSourcesFor(snapshots.find(snapshot => snapshot.ticker === asset.ticker)!), financialFacts: snapshots.find(snapshot => snapshot.ticker === asset.ticker)?.financialFacts ?? [] })) });
        stage("Coordinator", answer.status === "unavailable" ? "blocked" : "complete", answer.status === "answered" ? "Answer ready" : answer.status === "partial" ? "Partial answer ready" : "No answer verified", "Supporting sources remain available with the response.");
        const result = { ...(user ? { researchRunId: runId } : { guestSessionResult: true, guestThreadQuestion: guestThreadScope ?? question, ...(guestThreadScope ? { guestThreadScope } : {}) }), question, answer, synthesis: synthesisProvider ? { mode: "model" as const, provider: synthesisProvider } : { mode: "source_only" as const, provider: null }, evidenceGraph, ...(providerAttempts.length || providerRouting ? { operationalDiagnostics: { providerAttempts, ...(providerRouting ? { providerRouting } : {}) } } : {}), researchCoverage: { mode: "deep", lookbackDays, queriesPerTicker: buildIssuerNewsQueries(tickers[0], getIssuerName(tickers[0]), question).length * 2, collectedItems: snapshots.reduce((count, snap) => count + snap.sources.length, 0), publishers: [...new Set(snapshots.flatMap(snap => snap.sources.map(source => source.publisher)))].length, sourceDomains: [...new Set(snapshots.flatMap(snap => snap.sources.map(source => new URL(source.url).hostname)))].length, collectedAt: new Date().toISOString(), limitations: ["Primary issuer excerpts are bounded and partial; open the cited source for the complete release.", "Public-feed coverage is bounded and cannot represent the entire internet.", "SEC facts filed on the research date are excluded because filing times are unavailable.", "Source links exceeding 2,000 UTF-8 bytes or 4,096 characters are omitted from saved research."] }, assets: user ? assets : assets.map(asset => ({ ...asset, tradeable: false, handoff: null, gateReasons: [...asset.gateReasons, "Guest research is read-only; sign in to review this decision in a paper workflow."] })), tradeable: user ? assets.some(asset => asset.tradeable) : false, trace, ...(user && contextRunId ? { contextRunId } : {}) };
        await recordProviderHealth(providerAttempts, requestId);
        if (user) { const { error: saveError } = await supabase.from("research_runs").update({ status: "complete", completed_at: new Date().toISOString(), summary: { ...result, researchThreadScope } }).eq("id", runId).eq("user_id", user.id); if (saveError) { stage("Coordinator", "blocked", "Private trace could not be saved", "No trade handoff was offered because the research record was not committed."); throw new Error(`research-save-failed:${saveError.code}`); } }
        let monitorObservationSaved = false;
        if (monitor && user) {
          const { error: observationError } = await supabase.from("research_monitor_observations").insert({ monitor_id: monitor.id, user_id: user.id, research_run_id: runId, thesis_revision: monitor.thesis_revision });
          monitorObservationSaved = !observationError;
          if (observationError) console.error("research-monitor-observation-save-failed", observationError.code);
        }
        push("result", { ...result, researchMonitorId: monitor?.id ?? null, ...(monitor ? { monitorObservationSaved } : {}) });
      } catch (cause) {
        console.error("agent-flow-failed", cause instanceof Error ? cause.message : "unknown");
        if (user) await supabase.from("research_runs").update({ status: "failed", completed_at: new Date().toISOString(), summary: { trace, error: "The market or research workflow did not complete." } }).eq("id", runId).eq("user_id", user.id);
        push("error", { error: "The research workflow could not finish. No paper or live order was placed." });
      } finally {
        try { controller.close(); } catch {}
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no", "Connection": "keep-alive" } });
}
