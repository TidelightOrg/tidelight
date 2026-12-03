import { reproduceCapturedPassage } from "./evidence.ts";
import type { FlowSource } from "./agent-flow-policy.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STRATEGY_SYMBOL = /^[A-Z0-9]{2,32}$/;
const NIGHTWATCH_SYMBOL = /^[A-Z0-9]{2,24}USDT$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const LINK_LIMIT = 50;
const sourceColumns = "id,title,publisher,source_type,url,published_at,retrieved_at,excerpt";

export class DecisionRecordUnavailable extends Error {
  constructor() {
    super("decision-record-unavailable");
    this.name = "DecisionRecordUnavailable";
  }
}

export type DecisionRecordResult = { data: unknown; error: { message: string; code?: string } | null };

export type DecisionRecordQuery = {
  select(columns: string): DecisionRecordQuery;
  eq(column: string, value: string): DecisionRecordQuery;
  lt(column: string, value: string): DecisionRecordQuery;
  filter(column: string, operator: string, value: string): DecisionRecordQuery;
  or(filters: string): DecisionRecordQuery;
  order(column: string, options: { ascending: boolean }): DecisionRecordQuery;
  limit(count: number): DecisionRecordQuery & PromiseLike<DecisionRecordResult>;
  maybeSingle(): Promise<DecisionRecordResult>;
};

export type DecisionRecordClient = { from(table: string): DecisionRecordQuery };

export type DecisionRecordResearchRun = { id: string; question: string; status: string; createdAt: string };
export type DecisionRecordAnalysisPoint = { text: string; sources: { title: string; href: string }[] };
export type DecisionRecordAnalysis =
  | { kind: "brief"; summary: string; insufficientEvidence: boolean; upside: string | null; downside: string | null; catalysts: string[]; conditions: string[] }
  | { kind: "assets"; sourceOnly: boolean; items: { ticker: string; issuer: string | null; summary: string; risks: string[]; nextCheck: string | null; evidence?: { supporting: DecisionRecordAnalysisPoint[]; counter: DecisionRecordAnalysisPoint[] } }[] };
export type DecisionRecordCapsule = { id: string; createdAt: string };
export type DecisionRecordMarket = "SPOT" | "USDT-FUTURES";
export type DecisionRecordBacktest = {
  id: string;
  strategyKey: string;
  symbol: string;
  interval: string;
  marketCategory: DecisionRecordMarket;
  createdAt: string;
  assetName: string | null;
  assetKind: string | null;
  dataStart: string;
  dataEnd: string;
  candleCount: number | null;
  providerTimestamp: number | null;
  engineVersion: "alpha-backtest-v1" | "alpha-backtest-v2" | "alpha-backtest-v3" | "alpha-backtest-v4" | null;
  candleFingerprint: string | null;
  manifestDigest: string | null;
  initialEquity: number | null;
  feeBpsPerSide: number | null;
  slippageBpsPerSide: number | null;
  funding: "excluded" | "not_applicable" | "historical_settlements_included" | null;
};
export type DecisionRecordSchedule = { id: string; label: string; symbol: string; playbookKey: string; enabled: boolean };
export type DecisionRecordPaperDecision = { id: string; symbol: string; signal: string; outcome: string; createdAt: string };
type DiscoveryMethod = NonNullable<FlowSource["via"]>;
export type DecisionRecordSource = { id: string; title: string; publisher: string | null; sourceType: "web" | "market_data" | "filing" | "user_note"; href: string | null; publishedAt: string | null; retrievedAt: string; excerpt: string | null; discoveredVia?: DiscoveryMethod[] };
export type DecisionRecordEvidence = { id: string; sourceId: string | null; source: { id: string; title: string; publisher: string | null; href: string | null } | null; capturedSource?: DecisionRecordSource; claim: string; stance: "supports" | "contradicts" | "context"; confidence: number | null; createdAt: string; passage: string | null; quoteMatch: "not_recorded" | "reproduced" | "not_reproduced" };
export type DecisionRecordExposure = { id: string; ticker: string; name: string; subjectType: "issuer" | "macro_topic" };
export type DecisionRecordInstrument = { id: string; symbol: string; marketType: "reality_tokenized_spot" | "us_stock_perpetual" };
export type DecisionRecordGraph = { eventId: string; asOf: string; subjects: DecisionRecordExposure[]; instruments: DecisionRecordInstrument[] };
export type DecisionRecordList<T> = { items: T[]; earlier: string | null };
export type DecisionRecordWindow = { strategiesBefore?: string | null; schedulesBefore?: string | null; decisionsBefore?: string | null; sourcesBefore?: string | null; evidenceBefore?: string | null; publicReplaysBefore?: string | null };
export type DecisionRecordPublicReplay = { id: string; createdAt: string; expiresAt: string; status: "active" | "expired" | "revoked" };
export type DecisionRecordNightwatchPreferences = { triggerMode: "manual" | "every_check"; symbol: string | null; playbookKey: string; alertOnSignal: boolean; alertOnFill: boolean };

export type DecisionRecord = {
  schemaVersion: 1;
  id: string;
  anchor: "research_run" | "decision_capsule";
  researchRun: DecisionRecordResearchRun | null;
  savedAnalysis: DecisionRecordAnalysis | null;
  evidenceGraph: DecisionRecordGraph | null;
  capsule: DecisionRecordCapsule | null;
  strategyBacktests: DecisionRecordList<DecisionRecordBacktest>;
  nightwatchSchedules: DecisionRecordList<DecisionRecordSchedule>;
  nightwatchPreferences: DecisionRecordNightwatchPreferences | null;
  paperDecisions: DecisionRecordList<DecisionRecordPaperDecision>;
  publicReplays: DecisionRecordList<DecisionRecordPublicReplay>;
  sources: DecisionRecordList<DecisionRecordSource>;
  evidence: DecisionRecordList<DecisionRecordEvidence>;
};

type DecisionRecordRead = { userId: string; user: DecisionRecordClient; capsules: DecisionRecordClient };

export const decisionRecordHref = {
  capsule(id: string) {
    return UUID.test(id) ? `/api/decision-capsules/${id}` : null;
  },
  strategy(researchRunId: string, symbol: string, market: DecisionRecordMarket) {
    if (!UUID.test(researchRunId) || !STRATEGY_SYMBOL.test(symbol) || (market !== "SPOT" && market !== "USDT-FUTURES")) return null;
    return `/strategies?${new URLSearchParams({ symbol, researchRunId, market }).toString()}`;
  },
  savedStrategyRun(id: string) {
    return UUID.test(id) ? `/strategies/runs/${encodeURIComponent(id)}` : null;
  },
  nightwatch(researchRunId: string, symbol: string) {
    if (!UUID.test(researchRunId) || !NIGHTWATCH_SYMBOL.test(symbol)) return null;
    return `/nightwatch?symbol=${encodeURIComponent(symbol)}&researchRunId=${encodeURIComponent(researchRunId)}`;
  },
};

function row(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new DecisionRecordUnavailable();
  return value as Record<string, unknown>;
}

function uuid(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new DecisionRecordUnavailable();
  return value;
}

function text(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length < 1 || value.length > max) throw new DecisionRecordUnavailable();
  return value;
}

function oneOf(value: unknown, allowed: readonly string[]): string {
  if (typeof value !== "string" || !allowed.includes(value)) throw new DecisionRecordUnavailable();
  return value;
}

function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new DecisionRecordUnavailable();
  return value;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function safeLabel(value: unknown, max: number): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim().slice(0, max) : null;
}

function nonnegative(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function positiveInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function digest(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{64}$/i.test(value) ? value : null;
}

function replayAssumptions(item: Record<string, unknown>): Pick<DecisionRecordBacktest, "assetName" | "assetKind" | "providerTimestamp" | "engineVersion" | "candleFingerprint" | "manifestDigest" | "initialEquity" | "feeBpsPerSide" | "slippageBpsPerSide" | "funding"> {
  const parameters = object(item.parameters);
  const manifest = object(parameters.experimentManifest);
  const engine = object(manifest.engine);
  const instrument = object(manifest.instrument);
  const dataset = object(manifest.dataset);
  const fingerprint = object(dataset.fingerprint);
  const execution = object(manifest.execution);
  const integrity = object(manifest.integrity);
  const providerTimestamp = dataset.providerTimestamp;
  const engineVersion = engine.version;
  return {
    assetName: safeLabel(instrument.assetName ?? parameters.assetName, 160),
    assetKind: safeLabel(instrument.assetKind ?? parameters.assetKind, 48),
    providerTimestamp: providerTimestamp === null ? null : positiveInteger(providerTimestamp),
    engineVersion: engineVersion === "alpha-backtest-v1" || engineVersion === "alpha-backtest-v2" || engineVersion === "alpha-backtest-v3" || engineVersion === "alpha-backtest-v4" ? engineVersion : null,
    candleFingerprint: digest(fingerprint.value ?? parameters.candleHash),
    manifestDigest: digest(integrity.manifestDigest),
    initialEquity: nonnegative(execution.initialEquity ?? parameters.initialEquity),
    feeBpsPerSide: nonnegative(execution.feeBpsPerSide ?? parameters.feeBpsPerSide),
    slippageBpsPerSide: nonnegative(execution.slippageBpsPerSide ?? parameters.slippageBpsPerSide),
    funding: execution.funding === "excluded" || execution.funding === "not_applicable" || execution.funding === "historical_settlements_included" ? execution.funding : null,
  };
}

function failRead(error: { message: string; code?: string } | null): never {
  console.error("Decision record read failed", { code: error?.code, message: error?.message ?? "The read returned no rows." });
  throw new DecisionRecordUnavailable();
}

async function single(query: DecisionRecordQuery): Promise<Record<string, unknown> | null> {
  const { data, error } = await query.maybeSingle();
  if (error) failRead(error);
  return data === null ? null : row(data);
}

function before(query: DecisionRecordQuery, cursor: string | null | undefined, column: string): DecisionRecordQuery {
  if (!cursor) return query;
  const [timestamp, id, extra] = cursor.split("~");
  if (!TIMESTAMP.test(timestamp ?? "") || !UUID.test(id ?? "") || extra !== undefined) return query;
  return query.or(`${column}.lt.${timestamp},and(${column}.eq.${timestamp},id.lt.${id})`);
}

async function many(query: DecisionRecordQuery, timestampColumn = "created_at"): Promise<{ rows: Record<string, unknown>[]; earlier: string | null }> {
  const { data, error } = await query.order(timestampColumn, { ascending: false }).order("id", { ascending: false }).limit(LINK_LIMIT + 1);
  if (error || !Array.isArray(data)) failRead(error);
  const visible = data.slice(0, LINK_LIMIT).map(row);
  const last = visible.at(-1);
  const earlier = data.length > LINK_LIMIT && last ? `${text(last[timestampColumn], 80)}~${uuid(last.id)}` : null;
  return { rows: visible, earlier };
}

function optionalText(value: unknown, max: number): string | null {
  return value == null || value === "" ? null : text(value, max);
}

function displayText(value: unknown, maxCodepoints: number): string {
  if (typeof value !== "string" || value.length === 0) throw new DecisionRecordUnavailable();
  return Array.from(value).slice(0, maxCodepoints).join("");
}

function sourceHref(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function capturedExcerpt(value: unknown): string | null {
  return typeof value === "string" && value.length <= 6_000 && value.trim() ? value : null;
}

const discoveryMethods: DiscoveryMethod[] = ["AgentKey", "Public feeds", "Issuer primary source", "Official source", "Independent reporting"];

function savedSourceDiscovery(data: Record<string, unknown>) {
  const methods = new Map<string, DiscoveryMethod[]>();
  if (data.status !== "complete" || !Array.isArray(data.brief_assets)) return methods;
  for (const asset of data.brief_assets.slice(0, 3)) {
    const { sources } = object(asset);
    if (!Array.isArray(sources)) continue;
    for (const raw of sources.slice(0, 30)) {
      const { url, via } = object(raw);
      const method = discoveryMethods.find(candidate => candidate === via);
      if (typeof url !== "string" || !method || !sourceHref(url)) continue;
      const recorded = methods.get(url) ?? [];
      if (!recorded.includes(method)) methods.set(url, [...recorded, method]);
    }
  }
  return methods;
}

function sourceCapture(item: Record<string, unknown>, discovery: ReadonlyMap<string, DiscoveryMethod[]>): DecisionRecordSource {
  const discoveredVia = typeof item.url === "string" ? discovery.get(item.url) : undefined;
  return {
    id: uuid(item.id),
    title: displayText(item.title, 300),
    publisher: optionalText(item.publisher, 120),
    sourceType: oneOf(item.source_type, ["web", "market_data", "filing", "user_note"]) as DecisionRecordSource["sourceType"],
    href: sourceHref(item.url),
    publishedAt: optionalText(item.published_at, 80),
    retrievedAt: text(item.retrieved_at, 80),
    excerpt: capturedExcerpt(item.excerpt),
    ...(discoveredVia ? { discoveredVia } : {}),
  };
}

function evidenceSource(value: unknown): DecisionRecordEvidence["source"] {
  if (value == null) return null;
  const source = row(value);
  return { id: uuid(source.id), title: displayText(source.title, 300), publisher: optionalText(source.publisher, 120), href: sourceHref(source.url) };
}

function confidence(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : failRead(null);
}

function marketCategory(value: unknown, symbol: string): DecisionRecordMarket {
  if (value === "SPOT" || value === "USDT-FUTURES") return value;
  if (value == null || value === "") return /^R[A-Z0-9]+USDT$/.test(symbol) ? "SPOT" : "USDT-FUTURES";
  throw new DecisionRecordUnavailable();
}

function researchRun(data: Record<string, unknown>): DecisionRecordResearchRun {
  return {
    id: uuid(data.id),
    question: text(data.question, 2000),
    status: oneOf(data.status, ["queued", "collecting", "analyzing", "complete", "failed"]),
    createdAt: text(data.created_at, 80),
  };
}

const researchRunColumns = [
  "id", "question", "status", "created_at", "evidence_graph:summary->evidenceGraph",
  "brief_text:summary->summary", "brief_status:summary->answer_status", "brief_upside:summary->upside",
  "brief_downside:summary->downside", "brief_catalysts:summary->catalysts", "brief_conditions:summary->what_would_change",
  "brief_assets:summary->assets", "brief_synthesis:summary->synthesis",
].join(",");

function savedText(value: unknown, maxCodepoints: number): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  return Array.from(value).slice(0, maxCodepoints).join("");
}

function savedTextList(value: unknown, maxItems: number, maxCodepoints: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, maxItems).flatMap(item => {
    const text = savedText(item, maxCodepoints);
    return text === null ? [] : [text];
  });
}

function savedAnalysisEvidence(asset: Record<string, unknown>) {
  if (!Array.isArray(asset.sources)) return;
  const balance = object(asset.evidenceBalance);
  const byUrl = new Map<string, DecisionRecordAnalysisPoint["sources"][number]>();
  for (const raw of asset.sources.slice(0, 30)) {
    const { url, title } = object(raw);
    if (typeof url !== "string") continue;
    const href = sourceHref(url);
    const label = savedText(title, 300);
    if (href && label) byUrl.set(url, { title: label, href });
  }
  function points(raw: unknown): DecisionRecordAnalysisPoint[] {
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 8).flatMap(item => {
      const point = object(item);
      const text = savedText(point.text, 700);
      if (!text || !Array.isArray(point.citedUrls)) return [];
      const urls = new Set(point.citedUrls.slice(0, 6));
      const sources = [...urls].flatMap(url => typeof url === "string" ? byUrl.get(url) ?? [] : []);
      return sources.length ? [{ text, sources }] : [];
    });
  }
  const supporting = points(balance.supporting);
  const counter = points(balance.counter);
  return supporting.length || counter.length ? { supporting, counter } : undefined;
}

function savedAnalysis(data: Record<string, unknown>): DecisionRecordAnalysis | null {
  if (data.status !== "complete") return null;
  const summary = savedText(data.brief_text, 2_000);
  if (summary) return {
    kind: "brief", summary, insufficientEvidence: data.brief_status === "insufficient_evidence",
    upside: savedText(data.brief_upside, 1_200),
    downside: savedText(data.brief_downside, 1_200),
    catalysts: savedTextList(data.brief_catalysts, 8, 400),
    conditions: savedTextList(data.brief_conditions, 8, 400),
  };
  if (!Array.isArray(data.brief_assets)) return null;
  const items = data.brief_assets.slice(0, 3).flatMap(value => {
    const asset = object(value);
    const ticker = typeof asset.ticker === "string" && /^[A-Z0-9.]{1,16}$/.test(asset.ticker) ? asset.ticker : null;
    const summary = savedText(asset.summary, 2_000);
    if (!ticker || !summary) return [];
    const evidence = savedAnalysisEvidence(asset);
    return [{ ticker, summary, issuer: savedText(asset.issuer, 120), risks: savedTextList(asset.risks, 8, 400), nextCheck: savedText(asset.nextCheck, 500), ...(evidence ? { evidence } : {}) }];
  });
  return items.length ? { kind: "assets", sourceOnly: object(data.brief_synthesis).mode === "source_only", items } : null;
}

function graphIdentity(value: unknown, kinds: readonly string[]): string | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^([a-z_]+):([0-9a-f]{24})$/i);
  return match && kinds.includes(match[1]) ? value : null;
}

function evidenceGraph(value: unknown): DecisionRecordGraph | null {
  const saved = object(value);
  if (saved.version !== 1 || typeof saved.asOf !== "string" || !TIMESTAMP.test(saved.asOf) || !Number.isFinite(Date.parse(saved.asOf)) || !Array.isArray(saved.nodes)) return null;
  const nodes = saved.nodes.map(object);
  const event = nodes.find(node => node.type === "event");
  const eventId = graphIdentity(event?.id, ["event"]);
  if (!eventId) return null;
  const subjects: DecisionRecordExposure[] = [];
  const instruments: DecisionRecordInstrument[] = [];
  for (const node of nodes) {
    if (node.type === "subject" && subjects.length < 3) {
      const id = graphIdentity(node.id, ["subject"]);
      const ticker = typeof node.ticker === "string" && /^[A-Z0-9.]{1,16}$/.test(node.ticker) ? node.ticker : null;
      const name = safeLabel(node.name, 120);
      if (id && ticker && name && (node.subjectType === "issuer" || node.subjectType === "macro_topic")) subjects.push({ id, ticker, name, subjectType: node.subjectType });
    } else if (node.type === "instrument" && instruments.length < 6) {
      const id = graphIdentity(node.id, ["instrument"]);
      const symbol = typeof node.symbol === "string" && /^[A-Z0-9.]{1,32}$/.test(node.symbol) ? node.symbol : null;
      if (id && symbol && (node.marketType === "reality_tokenized_spot" || node.marketType === "us_stock_perpetual")) instruments.push({ id, symbol, marketType: node.marketType });
    }
  }
  return { eventId, asOf: saved.asOf, subjects, instruments };
}

function capsule(data: Record<string, unknown>): DecisionRecordCapsule {
  return { id: uuid(data.id), createdAt: text(data.created_at, 80) };
}

function emptyList<T>(): DecisionRecordList<T> {
  return { items: [], earlier: null };
}

async function linked(read: DecisionRecordRead, researchRunId: string, saved: DecisionRecordCapsule | null, window: DecisionRecordWindow, inspectedClaimId: string | null, discovery: ReadonlyMap<string, DiscoveryMethod[]>): Promise<Pick<DecisionRecord, "capsule" | "strategyBacktests" | "nightwatchSchedules" | "nightwatchPreferences" | "paperDecisions" | "publicReplays" | "sources" | "evidence">> {
  const [savedCapsule, backtests, schedules, preferences, decisions, sources, evidence, replays] = await Promise.all([
    saved ? Promise.resolve(saved) : single(read.capsules.from("decision_capsules").select("id,created_at").eq("user_id", read.userId).eq("research_run_id", researchRunId)).then(item => item ? capsule(item) : null),
    many(before(read.user.from("strategy_backtest_runs").select("id,strategy_key,symbol,interval,created_at,market_category:parameters->>marketCategory,parameters,data_start,data_end,candle_count").eq("user_id", read.userId).filter("parameters->>researchRunId", "ilike", researchRunId), window.strategiesBefore, "created_at")),
    many(before(read.user.from("nightwatch_schedules").select("id,label,symbol,playbook_key,enabled,created_at").eq("user_id", read.userId).eq("research_run_id", researchRunId), window.schedulesBefore, "created_at")),
    single(read.user.from("nightwatch_preferences").select("trigger_mode,monitor_symbol,playbook_key,alert_on_signal,alert_on_fill").eq("user_id", read.userId).eq("research_run_id", researchRunId)),
    many(before(read.user.from("nightwatch_runs").select("id,symbol,signal,outcome,created_at").eq("user_id", read.userId).filter("snapshot->>researchRunId", "ilike", researchRunId), window.decisionsBefore, "created_at")),
    many(before(read.user.from("research_sources").select(sourceColumns).eq("research_run_id", researchRunId), window.sourcesBefore, "retrieved_at"), "retrieved_at"),
    many(before(read.user.from("research_evidence").select(`id,source_id,claim,stance,confidence,created_at,supporting_quote,quote_match_status,passage_start_codepoint,passage_end_codepoint,source:research_sources!research_evidence_source_run_fkey(${sourceColumns})`).eq("research_run_id", researchRunId), window.evidenceBefore, "created_at")),
    many(before(read.capsules.from("public_research_replays").select("id,public_id,created_at,expires_at,revoked_at").eq("user_id", read.userId).eq("research_run_id", researchRunId), window.publicReplaysBefore, "created_at")),
  ]);
  return {
    capsule: savedCapsule,
    strategyBacktests: {
      items: backtests.rows.map(item => {
        const symbol = text(item.symbol, 32);
        return {
          id: uuid(item.id),
          strategyKey: text(item.strategy_key, 64),
          symbol,
          interval: oneOf(item.interval, ["1H", "4H", "1D"]),
          marketCategory: marketCategory(item.market_category, symbol),
          createdAt: text(item.created_at, 80),
          ...replayAssumptions(item),
          dataStart: text(item.data_start, 80),
          dataEnd: text(item.data_end, 80),
          candleCount: positiveInteger(item.candle_count),
        };
      }),
      earlier: backtests.earlier,
    },
    nightwatchSchedules: {
      items: schedules.rows.map(item => ({
        id: uuid(item.id),
        label: text(item.label, 64),
        symbol: text(item.symbol, 32),
        playbookKey: text(item.playbook_key, 64),
        enabled: flag(item.enabled),
      })),
      earlier: schedules.earlier,
    },
    nightwatchPreferences: preferences ? {
      triggerMode: oneOf(preferences.trigger_mode, ["manual", "every_check"]) as DecisionRecordNightwatchPreferences["triggerMode"],
      symbol: typeof preferences.monitor_symbol === "string" && NIGHTWATCH_SYMBOL.test(preferences.monitor_symbol) ? preferences.monitor_symbol : null,
      playbookKey: oneOf(preferences.playbook_key, ["sma_trend_v1", "rsi_reversion_v1", "channel_breakout_v1", "weekend_drift_v1", "trend_pullback_v1", "semi_breakout_v1"]),
      alertOnSignal: flag(preferences.alert_on_signal),
      alertOnFill: flag(preferences.alert_on_fill),
    } : null,
    paperDecisions: {
      items: decisions.rows.map(item => ({
        id: uuid(item.id),
        symbol: text(item.symbol, 32),
        signal: oneOf(item.signal, ["buy", "sell", "hold"]),
        outcome: oneOf(item.outcome, ["executed", "rejected", "no_action"]),
        createdAt: text(item.created_at, 80),
      })),
      earlier: decisions.earlier,
    },
    publicReplays: {
      items: replays.rows.map(item => {
        const revoked = item.revoked_at != null;
        const createdAt = text(item.created_at, 80);
        const expiresAt = text(item.expires_at, 80);
        if (!TIMESTAMP.test(createdAt) || !Number.isFinite(Date.parse(createdAt)) || !TIMESTAMP.test(expiresAt) || !Number.isFinite(Date.parse(expiresAt))) return failRead(null);
        return { id: uuid(item.public_id), createdAt, expiresAt, status: revoked ? "revoked" : Date.parse(expiresAt) <= Date.now() ? "expired" : "active" };
      }),
      earlier: replays.earlier,
    },
    sources: {
      items: sources.rows.map(item => sourceCapture(item, discovery)),
      earlier: sources.earlier,
    },
    evidence: {
      items: evidence.rows.map(item => {
        const source = evidenceSource(item.source);
        const excerpt = capturedExcerpt(object(item.source).excerpt);
        const passage = reproduceCapturedPassage(excerpt ? Array.from(excerpt) : undefined, {
          status: item.quote_match_status,
          quote: typeof item.supporting_quote === "string" && item.supporting_quote.length <= 600 ? item.supporting_quote : null,
          start: item.passage_start_codepoint,
          end: item.passage_end_codepoint,
        });
        return {
          id: uuid(item.id),
          sourceId: item.source_id == null ? null : uuid(item.source_id),
          source,
          ...(source && item.id === inspectedClaimId ? { capturedSource: sourceCapture(row(item.source), discovery) } : {}),
          claim: displayText(item.claim, 2000),
          stance: oneOf(item.stance, ["supports", "contradicts", "context"]) as DecisionRecordEvidence["stance"],
          confidence: confidence(item.confidence),
          createdAt: text(item.created_at, 80),
          passage,
          quoteMatch: passage ? "reproduced" : item.quote_match_status === "matched_to_captured_text" ? "not_reproduced" : "not_recorded",
        };
      }),
      earlier: evidence.earlier,
    },
  };
}

export function decisionRecordCompositeCursor(value: string | string[] | undefined): string | null {
  if (typeof value !== "string" || !value) return null;
  const [timestamp, id, extra] = value.split("~");
  return TIMESTAMP.test(timestamp ?? "") && UUID.test(id ?? "") && extra === undefined ? value : null;
}

export function decisionRecordClaimId(value: string | string[] | undefined): string | null {
  return typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
}

function decisionRecordUrl(id: string, query: Record<string, string | null | undefined>) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value) params.set(name, value);
  }
  return `/decisions/${id}${params.size ? `?${params}` : ""}`;
}

export function decisionRecordPageHref(id: string, cursors: DecisionRecordWindow, key: keyof DecisionRecordWindow, cursor: string | null) {
  return decisionRecordUrl(id, { ...cursors, [key]: cursor });
}

export function decisionRecordClaimAnchor(claimId: string, showSource = false) {
  return `decision-record-${showSource ? "capture" : "claim"}-${claimId}`;
}

export function decisionRecordClaimSourceHref(id: string, cursors: DecisionRecordWindow, claimId: string, open: boolean) {
  return `${decisionRecordUrl(id, { ...cursors, sourceFor: open ? claimId : null })}#${decisionRecordClaimAnchor(claimId, open)}`;
}

export async function resolveDecisionRecord(read: DecisionRecordRead, id: string, window: DecisionRecordWindow = {}, inspectedClaimId: string | null = null): Promise<DecisionRecord | null> {
  if (!UUID.test(id)) return null;
  const runRow = await single(read.user.from("research_runs").select(researchRunColumns).eq("id", id).eq("user_id", read.userId));
  if (runRow) {
    const run = researchRun(runRow);
    const links = await linked(read, run.id, null, window, inspectedClaimId, savedSourceDiscovery(runRow));
    return { schemaVersion: 1, id: run.id, anchor: "research_run", researchRun: run, savedAnalysis: savedAnalysis(runRow), evidenceGraph: evidenceGraph(runRow.evidence_graph), ...links };
  }

  const capsuleRow = await single(read.capsules.from("decision_capsules").select("id,created_at,research_run_id").eq("id", id).eq("user_id", read.userId));
  if (!capsuleRow) return null;
  const saved = capsule(capsuleRow);
  if (capsuleRow.research_run_id == null) {
    return { schemaVersion: 1, id: saved.id, anchor: "decision_capsule", researchRun: null, savedAnalysis: null, evidenceGraph: null, capsule: saved, strategyBacktests: emptyList(), nightwatchSchedules: emptyList(), nightwatchPreferences: null, paperDecisions: emptyList(), publicReplays: emptyList(), sources: emptyList(), evidence: emptyList() };
  }
  const linkedRunRow = await single(read.user.from("research_runs").select(researchRunColumns).eq("id", uuid(capsuleRow.research_run_id)).eq("user_id", read.userId));
  if (!linkedRunRow) return null;
  const run = researchRun(linkedRunRow);
  const links = await linked(read, run.id, saved, window, inspectedClaimId, savedSourceDiscovery(linkedRunRow));
  return { schemaVersion: 1, id: run.id, anchor: "research_run", researchRun: run, savedAnalysis: savedAnalysis(linkedRunRow), evidenceGraph: evidenceGraph(linkedRunRow.evidence_graph), ...links };
}
