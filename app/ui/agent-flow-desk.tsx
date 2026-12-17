"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useBriefReturn } from "@/app/ui/brief-return-provider";
import { useExperience } from "@/app/ui/theme-provider";
import ResearchReplayShare from "@/app/ui/research-replay-share";
import ResearchSourceList, { type ResearchReference } from "@/app/ui/research-source-list";
import { withEvidenceGraphExcerpts } from "@/app/ui/research-source-excerpts";
import { localizeAfterHydration, useLanguage } from "@/app/ui/language-provider";
import { localizeResearchSuggestion } from "@/lib/research-question-localization";
import type { EvidenceGraph, EvidenceGraphNode } from "@/lib/evidence-graph";
import { explicitTradeResearch, NO_RESEARCH_ANSWER, type ResearchAnswer } from "@/lib/research-answer";
import { JUDGE_SESSION_KEY, storeJudgeResult, clearJudgeResult } from "@/lib/judge-session";
import { createDecisionCapsule, getCapsulePublicationStatus, getSavedDecisionCapsules, previewDecisionCapsuleShare, publishDecisionCapsuleShare, revokeDecisionCapsuleShare, type CapsulePublicationPreview, type CapsulePublicationSelection, type DecisionCapsuleReceipt, type SavedDecisionCapsule } from "@/lib/decision-capsule-client";
import { isCurrentDecisionCapsuleSave } from "@/lib/decision-capsule-save-scope";
import DecisionCapsuleHistory from "@/app/ui/decision-capsule-history";

type StageEvent = { id: string; agent: string; status: "running" | "complete" | "blocked"; title: string; detail: string; at: string; durationMs?: number; asset?: string };
type Destination = { mode: "paper_futures" | "live_spot"; label: string; href: string };
type MarketObservation = { capturedAt: number; quoteCurrency: string | null; instrumentStatus: string | null; providerTimestamp: number | null; receivedAt: number | null; candleProviderTimestamp: number | null; interval: "15m" | "1H" | "4H" | "1D"; timestampTimezone: "UTC"; candleFinality: "closed_by_interval_at_capture"; marketSessionStatus: "available" | "unavailable"; tradingSessions: string[]; weekendTradable: boolean | null; marketSession: { market: string; daylightType: string | null; schedule: Array<{ state: string; timeZone: string; startTime: string; endTime: string }> } | null };
type AssetRead = {
  ticker: string; issuer: string; summary: string; stance: "bullish" | "bearish" | "mixed" | "unclear";
  confidence: number; confidenceCapped?: boolean; tradeable: boolean; gateReasons: string[]; tokenizedMarketReview?: { verdict: string; quoteStatus: "unavailable" | "unverified" | "fresh" | "stale"; limitations: string[] };
  evidenceBalance?: { supporting: Array<{ text: string; citedUrls: string[] }>; counter: Array<{ text: string; citedUrls: string[] }> };
  sources: ResearchReference[];
  market: { perpSymbol: string | null; spotSymbol: string | null; lastPrice: number | null; providerTimestamp?: number | null; perpLastPrice?: number | null; perpProviderTimestamp?: number | null; spotLastPrice?: number | null; spotProviderTimestamp?: number | null };
  marketObservation?: MarketObservation; marketObservationDigest?: string; marketObservationStatus?: "verified" | "unverified";
  handoff: { destinations: Destination[]; reason: string } | null;
};

type FlowResult = { researchRunId?: string; guestSessionResult?: boolean; guestThreadQuestion?: string; guestThreadScope?: string; researchMonitorId?: string | null; monitorObservationSaved?: boolean; question: string; researchType?: "issuer" | "macro"; macroTopic?: "monetary_policy" | "inflation" | "labor_market"; assets: AssetRead[]; tradeable: boolean; answer?: ResearchAnswer; synthesis?: { mode: "model" | "source_only"; provider: string | null }; evidenceGraph?: EvidenceGraph; handoff?: unknown; trace: StageEvent[]; researchCoverage?: { mode: string; lookbackDays: number; queriesPerTicker: number; collectedItems?: number; publishers: number; sourceDomains: number; collectedAt: string; limitations: string[] } };

const DEFAULT_FAVORITES = ["NVDA", "TSLA", "AAPL", "MSFT"];
const QUESTION_PATTERNS = [
  (ticker: string) => `What has changed for ${ticker} recently?`,
  (ticker: string) => `What news about ${ticker} should I know?`,
  (ticker: string) => `Why are people talking about ${ticker} today?`,
  (ticker: string) => `How does the tokenized market for ${ticker} compare with the company's share?`,
];

function stageGlyph(agent: string) {
  const value = agent.toLowerCase();
  if (value.includes("coordinator")) return "✳";
  if (value.includes("market")) return "⌁";
  if (value.includes("evidence")) return "↗";
  if (value.includes("analyst")) return "◉";
  if (value.includes("alpha")) return "⌘";
  if (value.includes("trading")) return "◇";
  return "•";
}
function stageAgentLabel(stage: StageEvent) {
  const agent = stage.agent.toLowerCase();
  if (agent.includes("coordinator")) return "Tide";
  if (agent.includes("market scout")) return "Market research";
  if (agent.includes("evidence search")) return "Source collection";
  if (agent.includes("evidence scout")) return "Headline review";
  if (agent.includes("research analyst")) return "Evidence synthesis";
  if (agent.includes("alpha factory")) return "Signal check";
  if (agent.includes("trading agent")) return "Risk review";
  return stage.agent;
}

function stageDisplayTitle(stage: StageEvent, status: StageEvent["status"]) {
  const agent = stage.agent.toLowerCase();
  const title = stage.title.replace(new RegExp(`^${stage.asset ?? ""}:\\s*`, "i"), "");
  if (agent.includes("coordinator")) return title === "Question framed" ? "Setting the research scope" : "Research review ready";
  if (agent.includes("market scout")) return status === "running" ? "Mapping market and coverage" : "Market context checked";
  if (agent.includes("evidence search")) {
    if (title.toLowerCase().includes("agentkey added")) return title.replace(/AgentKey added/i, "AgentKey found");
    if (title.toLowerCase().includes("public sources used")) return "Public sources reviewed";
    if (title.toLowerCase().includes("no attributable coverage")) return "No attributable coverage found";
  }
  if (agent.includes("evidence scout")) {
    const count = title.match(/(\d+) recent source headlines/i)?.[1];
    return count ? `${count} recent headlines collected` : "Recent headlines collected";
  }
  if (agent.includes("research analyst")) {
    if (status === "running") return "Cross-checking source claims";
    if (status === "complete") return "Evidence assessment ready";
  }
  if (agent.includes("alpha factory")) return "Checking the completed-candle rule";
  if (agent.includes("trading agent")) return "Research-only risk gate";
  return title;
}

function QuoteFreshness({ market, now }: { market: AssetRead["market"]; now: number }) {
  const timestamp = market.providerTimestamp;
  const known = typeof timestamp === "number" && Number.isFinite(timestamp) && timestamp > 0 && timestamp <= now + 60_000;
  const fresh = known && now - timestamp <= 120_000;
  return <div className={`flow-quote ${fresh ? "flow-quote-fresh" : "flow-quote-stale"}`}>
    <b>{fresh ? "Within the 2-minute quote window" : known ? "Quote outside the 2-minute window" : "Quote freshness unverified"}</b>
    {known ? <span>Provider quote as of <time dateTime={new Date(timestamp).toISOString()}>{new Date(timestamp).toLocaleString([], { dateStyle: "medium", timeStyle: "medium" })}</time> (your local time)</span> : <span>No usable provider timestamp was returned.</span>}
    <span>Stock perpetual reference · {market.perpSymbol || "Unavailable"} · Snapshot from this research run; prices do not update here.</span>
  </div>;
}

function InstrumentChecks({ asset }: { asset: AssetRead }) {
  return <section className="flow-market-references" aria-label={`${asset.ticker} instrument checks`}>
    <b>Instrument checks</b>
    {asset.tokenizedMarketReview ? <span>Tokenized spot · {asset.market.spotSymbol ?? "No verified spot symbol"} · {asset.market.spotLastPrice != null ? `${asset.market.spotLastPrice.toLocaleString()}` : "No verified quote"}{asset.market.spotProviderTimestamp ? ` · ${new Date(asset.market.spotProviderTimestamp).toLocaleString()}` : " · freshness unverified"}</span> : null}
    <span>Stock perpetual · {asset.market.perpSymbol ?? "No verified contract symbol"} · {asset.market.perpLastPrice != null ? `$${asset.market.perpLastPrice.toLocaleString()}` : "No verified quote"}{asset.market.perpProviderTimestamp ? ` · ${new Date(asset.market.perpProviderTimestamp).toLocaleString()}` : " · freshness unverified"} · derivative reference</span>
  </section>;
}

function MacroAssessmentCard({ asset, evidenceGraph }: { asset: AssetRead; evidenceGraph?: EvidenceGraph }) {
  return <article className="flow-asset-card flow-macro-card">
    <header><div><span className="flow-kicker">FEDERAL RESERVE / BLS SOURCES</span><h3>{asset.issuer}</h3></div><span className="flow-verdict">RESEARCH ONLY</span></header>
    <div className="flow-asset-meta"><span>Evidence reading <b>{asset.stance}</b></span><span>Model confidence <b>{Math.round(asset.confidence * 100)}%</b></span></div>
    <p className="flow-confidence-note" role="note">Macro measurements, official decisions, and market interpretation are kept separate. This is not a policy forecast.</p>
    {asset.evidenceBalance && (asset.evidenceBalance.supporting.length > 0 || asset.evidenceBalance.counter.length > 0) ? <section className="flow-evidence-balance" aria-label="Macro evidence balance"><header><b>Evidence balance</b><span>Model-assigned; source support unverified</span></header><div className="flow-evidence-columns">{([ ["Supports this reading", asset.evidenceBalance.supporting], ["Challenges this reading", asset.evidenceBalance.counter] ] as const).map(([label, points]) => <section className="flow-evidence-side" key={label}><h4>{label}</h4>{points.length ? <ul>{points.map((point, index) => <li key={index}><p>{point.text}</p><div>{point.citedUrls.map(url => { const source = asset.sources.find(item => item.url === url); return source ? <a key={url} href={url} target="_blank" rel="noopener noreferrer">{source.publisher} ↗</a> : null; })}</div></li>)}</ul> : <p className="flow-evidence-empty">No source-linked points were established for this side.</p>}</section>)}</div></section> : null}
    {asset.gateReasons.length ? <div className="flow-gates"><b>Research limits</b><ul>{asset.gateReasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul></div> : null}
    <ResearchSourceList sources={withEvidenceGraphExcerpts(asset.sources, evidenceGraph)} macro />
  </article>;
}

function EvidenceGraphPanel({ graph }: { graph: EvidenceGraph }) {
  const { translate } = useLanguage();
  const nodesById = new Map(graph.nodes.map(node => [node.id, node]));
  const claims = graph.nodes.filter((node): node is Extract<EvidenceGraphNode, { type: "claim" }> => node.type === "claim");
  const hypotheses = graph.nodes.filter((node): node is Extract<EvidenceGraphNode, { type: "hypothesis" }> => node.type === "hypothesis");
  const instruments = graph.nodes.filter((node): node is Extract<EvidenceGraphNode, { type: "instrument" }> => node.type === "instrument");
  const sources = graph.nodes.filter((node): node is Extract<EvidenceGraphNode, { type: "source" }> => node.type === "source");
  const passagesFor = (claimId: string) => graph.edges.filter(edge => edge.from === claimId && edge.relation === "cites").map(edge => nodesById.get(edge.to)).filter((node): node is Extract<EvidenceGraphNode, { type: "passage" }> => node?.type === "passage");
  const sourcesFor = (claim: Extract<EvidenceGraphNode, { type: "claim" }>) => claim.sourceIds.map(id => nodesById.get(id)).filter((node): node is Extract<EvidenceGraphNode, { type: "source" }> => node?.type === "source");
  return <details className="flow-evidence-graph"><summary>{translate("Evidence trace")} · {graph.nodes.length} {translate("records")} / {graph.edges.length} {translate("links")}</summary><div className="flow-evidence-graph-body"><p>{translate("Snapshot as of")} <time dateTime={graph.asOf}>{new Date(graph.asOf).toLocaleString()}</time>. {translate("Source linkage shows provenance; it does not independently verify claim support.")} {translate("Retrieved excerpts are not quote-verified.")}</p>{hypotheses.map(hypothesis => <section className="flow-graph-hypothesis" key={hypothesis.id}><header><b>{hypothesis.ticker} {translate("hypothesis")} · {translate(hypothesis.stance)}</b><span>{hypothesis.confidenceOrigin === "model_reported" && hypothesis.reportedConfidence !== null ? `${translate("Model-reported")} ${Math.round(hypothesis.reportedConfidence * 100)}%` : hypothesis.confidenceOrigin === "application_calibrated" && hypothesis.reportedConfidence !== null ? `${translate("Application-capped")} ${Math.round(hypothesis.reportedConfidence * 100)}%` : translate("No model confidence recorded")}</span></header>{hypothesis.riskConsiderations.length ? <p>{translate("Risk considerations:")} {hypothesis.riskConsiderations.join(" · ")}</p> : null}</section>)}{instruments.length ? <div className="flow-graph-instruments"><b>{translate("Distinct market identities")}</b>{instruments.map(instrument => <span key={instrument.id}>{translate(instrument.marketType === "reality_tokenized_spot" ? "Reality tokenized spot" : "U.S. stock perpetual")} · {instrument.symbol} · {instrument.availability === "observed" && instrument.observedAt ? `${translate("observed at")} ${new Date(instrument.observedAt).toLocaleString()}` : translate("Observation unavailable or outside snapshot")}</span>)}</div> : null}<div className="flow-graph-claims">{claims.map(claim => <article className="flow-graph-claim" key={claim.id}><header><b>{translate(claim.polarity === "supporting" ? "Supports" : "Challenges")} · {claim.ticker}</b><span>{translate(claim.citationStatus.replaceAll("_", " "))}</span></header><p>{claim.text}</p>{sourcesFor(claim).map(source => <div className="flow-graph-source-passage" key={source.id}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.publisher} · {source.title} ↗</a>{passagesFor(claim.id).filter(passage => passage.sourceId === source.id).map(passage => <blockquote key={passage.id}><span>{translate("Retrieved excerpt")} · {translate("exact quote not verified")}</span><p>{passage.text}</p></blockquote>)}</div>)}</article>)}</div>{!claims.length ? <section className="flow-graph-empty"><p>{translate("No model-linked evidence points were recorded. The captured source references remain available below.")}</p>{sources.length ? <ul>{sources.map(source => <li key={source.id}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.publisher} · {source.title} ↗</a></li>)}</ul> : null}</section> : null}</div></details>;
}

function publicViewerUrl(apiUrl: string) {
  const token = apiUrl.match(/\/api\/decision-capsules\/public\/([A-Za-z0-9_-]{43})$/)?.[1];
  return token ? `/capsule/public/${token}` : apiUrl;
}

function DecisionCapsuleShare({ capsuleId }: { capsuleId: string }) {
  const { translate } = useLanguage();
  const [selection, setSelection] = useState<CapsulePublicationSelection>({ research: false, evidence: false, events: false });
  const [preview, setPreview] = useState<CapsulePublicationPreview | null>(null);
  const [published, setPublished] = useState(false);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const localShareChangeRef = useRef(false);
  useEffect(() => {
    let active = true;
    localShareChangeRef.current = false;
    getCapsulePublicationStatus(capsuleId).then(status => {
      if (active && !localShareChangeRef.current) { setPublished(status.published); setCreatedAt(status.published ? status.createdAt : null); }
    }).catch(cause => { if (active && !localShareChangeRef.current) setError(cause instanceof Error ? cause.message : translate("Capsule sharing status could not be loaded.")); });
    return () => { active = false; };
  }, [capsuleId, translate]);
  async function preparePreview() {
    setBusy(true); setError(""); setPreview(null); setConfirmed(false); setShareUrl(null);
    try { setPreview(await previewDecisionCapsuleShare(capsuleId, selection)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : translate("Public capsule preview could not be prepared.")); }
    finally { setBusy(false); }
  }
  async function publish() {
    if (!preview || !confirmed) return;
    setBusy(true); setError("");
    try {
      const result = await publishDecisionCapsuleShare(capsuleId, selection, preview.confirmationHash);
      localShareChangeRef.current = true;
      setShareUrl(result.url); setCreatedAt(result.createdAt); setPublished(true); setPreview(null); setConfirmed(false);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : translate("Public capsule could not be published.");
      if (message.includes("changed after preview")) { setPreview(null); setConfirmed(false); }
      if (message.includes("active public capsule link already exists")) { setPublished(true); setCreatedAt(null); setPreview(null); setConfirmed(false); }
      setError(message);
    }
    finally { setBusy(false); }
  }
  async function revoke() {
    setBusy(true); setError("");
    try { await revokeDecisionCapsuleShare(capsuleId); localShareChangeRef.current = true; setPublished(false); setCreatedAt(null); setShareUrl(null); setPreview(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : translate("Public capsule link could not be revoked.")); }
    finally { setBusy(false); }
  }
  return <section className="flow-capsule-share" aria-label={translate("Public capsule verification")}>
    <header><h4>{translate("Public verification")}</h4>{published ? <span>{translate("Published")}{createdAt ? ` · ${new Date(createdAt).toLocaleDateString()}` : ""}</span> : null}</header>
    <p>{translate("Select sections to publish. Account and storage IDs stay private. The hash verifies this copy, not source truth.")}</p>
    {!published ? <>
      <fieldset disabled={busy}><legend>{translate("Include in public copy")}</legend>
        <label><input type="checkbox" checked={selection.research} onChange={event => { setSelection(value => ({ ...value, research: event.target.checked })); setPreview(null); setConfirmed(false); }} />{translate("Question and research summary")}</label>
        <label><input type="checkbox" checked={selection.evidence} onChange={event => { setSelection(value => ({ ...value, evidence: event.target.checked })); setPreview(null); setConfirmed(false); }} />{translate("Sources and evidence claims")}</label>
        <label><input type="checkbox" checked={selection.events} onChange={event => { setSelection(value => ({ ...value, events: event.target.checked })); setPreview(null); setConfirmed(false); }} />{translate("Forecasts and reported outcomes")}</label>
      </fieldset>
      {!preview ? <button type="button" onClick={() => void preparePreview()} disabled={busy || !Object.values(selection).some(Boolean)} aria-busy={busy}>{busy ? translate("Preparing preview…") : translate("Preview public copy")}</button> : <div className="flow-capsule-share-preview">
        <details><summary>{translate("Review exact public content")}</summary><pre>{JSON.stringify(preview.preview, null, 2)}</pre></details>
        <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />{translate("I reviewed this content and want to publish it")}</label>
        <div><button type="button" onClick={() => void publish()} disabled={busy || !confirmed} aria-busy={busy}>{busy ? translate("Publishing…") : translate("Publish public copy")}</button><button type="button" onClick={() => { setPreview(null); setConfirmed(false); }}>{translate("Cancel")}</button></div>
      </div>}
    </> : <>
      {shareUrl ? <div className="flow-capsule-share-link" role="status" aria-live="polite"><a href={publicViewerUrl(shareUrl)} target="_blank" rel="noopener noreferrer">{translate("Open public verification")}</a><button type="button" onClick={() => { void navigator.clipboard.writeText(new URL(publicViewerUrl(shareUrl), window.location.href).toString()).then(() => setCopied(true)).catch(() => setCopied(false)); }}>{copied ? translate("Copied") : translate("Copy public link")}</button><code>{publicViewerUrl(shareUrl)}</code></div> : <span className="flow-capsule-share-note">{translate("The link is shown once after publishing. Revoke and republish to create a new link.")}</span>}
      <button type="button" onClick={() => void revoke()} disabled={busy} aria-busy={busy}>{busy ? translate("Revoking…") : translate("Revoke public link")}</button>
    </>}
    {error ? <p role="alert">{translate(error)}</p> : null}
  </section>;
}

function SavedDecisionCapsules() {
  const { translate } = useLanguage();
  const [capsules, setCapsules] = useState<SavedDecisionCapsule[]>([]);
  const [selected, setSelected] = useState<SavedDecisionCapsule | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useMemo(() => async () => {
    setLoading(true); setError("");
    try { setCapsules(await getSavedDecisionCapsules()); }
    catch (cause) {
      const message = cause instanceof Error ? cause.message : "Private decision capsules could not be loaded.";
      if (!message.toLowerCase().includes("sign in")) setError(message);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    getSavedDecisionCapsules().then(items => { if (active) setCapsules(items); }).catch(cause => {
      const message = cause instanceof Error ? cause.message : "Private decision capsules could not be loaded.";
      if (active && !message.toLowerCase().includes("sign in")) setError(message);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  if (!capsules.length && !error) return null;
  return <section className="flow-capsule-library" aria-label={translate("Saved decision capsules")}>
    <header><h3>{translate("Saved capsules")}</h3><button type="button" aria-label={translate("Refresh saved capsules")} onClick={() => void refresh()} disabled={loading}>↻</button></header>
    {error ? <p role="alert">{translate(error)}</p> : null}
    {capsules.length ? <ul>{capsules.map(capsule => <li key={capsule.id}>
      <button type="button" onClick={() => setSelected(capsule)} aria-pressed={selected?.id === capsule.id}>
        <span>{capsule.question}</span><time dateTime={capsule.createdAt}>{new Date(capsule.createdAt).toLocaleDateString()}</time>
      </button>
    </li>)}</ul> : null}
    {selected ? <div className="flow-capsule-library-detail"><div className="flow-capsule-receipt"><b>{translate("Capsule saved · integrity verified")}</b><span>{translate("Capsule ID")} · <code>{selected.id}</code></span><span>SHA-256 · <code>{selected.integrityHash}</code></span><a href={`/api/decision-capsules/${selected.id}`} target="_blank" rel="noopener noreferrer">{translate("Open verified capsule JSON")} ↗</a><a href={`/api/decision-capsules/${selected.id}?download=1`} target="_blank" rel="noopener noreferrer">{translate("Download verified capsule evidence")} ↓</a></div><DecisionCapsuleShare key={selected.id} capsuleId={selected.id} /><DecisionCapsuleHistory key={selected.id} capsuleId={selected.id} /></div> : null}
  </section>;
}

function safeDeskLink(destination: Destination) {
  try {
    const url = new URL(destination.href, "https://tidelight.local");
    if (url.origin !== "https://tidelight.local") return null;
    if (destination.mode === "paper_futures" && url.pathname === "/futures") return url.pathname + url.search;
    if (destination.mode === "live_spot" && url.pathname === "/trading") return url.pathname + url.search;
  } catch { }
  return null;
}

export default function AgentFlowDesk({ initialQuestion, initialMonitorId = null, initialMonitorRevision = null, favorites = [], recentQuestions = [], evaluatorMode = false }: { initialQuestion: string; initialMonitorId?: string | null; initialMonitorRevision?: number | null; favorites?: string[]; recentQuestions?: Array<{ question: string; tickers: string[] }>; evaluatorMode?: boolean }) {
  const { mode, setMode } = useExperience();
  const { language, translate } = useLanguage();
  const [question, setQuestion] = useState(initialQuestion);
  const [askedQuestion, setAskedQuestion] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [roomRecent, setRoomRecent] = useState<string[]>([]);
  const [historyFilter, setHistoryFilter] = useState("");
  const [activityOpen, setActivityOpen] = useState(false);
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const historyButtonRef = useRef<HTMLButtonElement>(null);
  const handoff = useBriefReturn()?.flow;
  useEffect(() => {
    if (!handoff) return;
    const frame = window.requestAnimationFrame(() => {
      const draft = handoff.take();
      if (draft && !initialQuestion && !initialMonitorId && !evaluatorMode && !window.location.search) {
        setQuestion(current => current || draft);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [handoff, initialQuestion, initialMonitorId, evaluatorMode]);
  const [stages, setStages] = useState<StageEvent[]>([]);
  const [result, setResult] = useState<FlowResult | null>(null);
  const [followFrom, setFollowFrom] = useState<FlowResult | null>(null);
  const [previousTurn, setPreviousTurn] = useState<FlowResult | null>(null);
  const [capsuleReceipt, setCapsuleReceipt] = useState<DecisionCapsuleReceipt | null>(null);
  const [capsuleReceiptRunId, setCapsuleReceiptRunId] = useState<string | null>(null);
  const [capsuleError, setCapsuleError] = useState("");
  const [capsuleErrorRunId, setCapsuleErrorRunId] = useState<string | null>(null);
  const [capsuleSaving, setCapsuleSaving] = useState(false);
  const [error, setError] = useState("");
  const [guestStored, setGuestStored] = useState(false);
  const [clearError, setClearError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busySince, setBusySince] = useState<number | null>(null);
  const [busySeconds, setBusySeconds] = useState(0);
  const [quoteNow, setQuoteNow] = useState(0);
  const [focused, setFocused] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [suggestionOffset, setSuggestionOffset] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const researchGeneration = useRef(0);
  const restoreFrame = useRef<number | null>(null);
  const stageStartedAt = useRef(new Map<string, number>());
  const suggestionListRef = useRef<HTMLDivElement>(null);
  const showTradeReview = Boolean(result && explicitTradeResearch(result.question));
  const tradeableAssets = result?.assets.filter((asset) => asset.tradeable && asset.handoff?.destinations.length) ?? [];
  const questionOptions = useMemo(() => {
    const tickers = [...new Set([...favorites, ...recentQuestions.flatMap((item) => item.tickers), ...DEFAULT_FAVORITES].map((ticker) => ticker.toUpperCase()).filter((ticker) => /^[A-Z]{1,6}$/.test(ticker)))];
    const recent = recentQuestions.map((item) => item.question.trim().replace(/\s+/g, " ")).filter((item) => item.length >= 5 && item.length <= 220);
    return [...new Set([...recent, ...tickers.flatMap((ticker) => QUESTION_PATTERNS.map((makeQuestion) => makeQuestion(ticker)))])];
  }, [favorites, recentQuestions]);
  const suggestions = useMemo(() => {
    const typed = question.trim().toLowerCase();
    const matching = typed ? questionOptions.filter((option) => option.toLowerCase().startsWith(typed) && option.toLowerCase() !== typed) : questionOptions;
    const visible = matching.length ? matching : typed ? questionOptions.filter((option) => option.toLowerCase().includes(typed)) : questionOptions;
    if (!visible.length) return [];
    const offset = typed ? 0 : suggestionOffset % visible.length;
    return Array.from({ length: Math.min(3, visible.length) }, (_, index) => visible[(offset + index) % visible.length]);
  }, [question, questionOptions, suggestionOffset]);

  useEffect(() => {
    if (!evaluatorMode) return;
    try {
      const saved = sessionStorage.getItem(JUDGE_SESSION_KEY);
      if (saved && saved.length < 1_500_000) {
        const parsed = JSON.parse(saved) as FlowResult;
        if (parsed?.guestSessionResult === true && Array.isArray(parsed.assets) && Array.isArray(parsed.trace)) restoreFrame.current = window.requestAnimationFrame(() => { restoreFrame.current = null; setGuestStored(true); setResult(parsed); });
      } else if (saved) sessionStorage.removeItem(JUDGE_SESSION_KEY);
    } catch { try { sessionStorage.removeItem(JUDGE_SESSION_KEY); } catch { } }
    return () => { if (restoreFrame.current !== null) { window.cancelAnimationFrame(restoreFrame.current); restoreFrame.current = null; } };
  }, [evaluatorMode]);

  useEffect(() => {
    if (!focused) return;
    suggestionListRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [activeSuggestion, focused, suggestions]);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!historyOpen) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !historyRef.current?.contains(event.target)) setHistoryOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [historyOpen]);
  useEffect(() => {
    if (focused || question.trim()) return;
    const timer = window.setInterval(() => setSuggestionOffset((offset) => offset + 1), 6500);
    return () => window.clearInterval(timer);
  }, [focused, question]);
  useEffect(() => {
    if (!busy || busySince === null) return;
    const update = () => setBusySeconds(Math.max(0, Math.floor((Date.now() - busySince) / 1000)));
    update();
    const timer = window.setInterval(update, 1_000);
    return () => window.clearInterval(timer);
  }, [busy, busySince]);
  useEffect(() => {
    if (!result) return;
    const timer = window.setInterval(() => setQuoteNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [result]);


  async function saveDecisionCapsule() {
    if (!result?.researchRunId || capsuleSaving) return;
    const runId = result.researchRunId;
    const generation = researchGeneration.current;
    setCapsuleSaving(true);
    setCapsuleError("");
    setCapsuleErrorRunId(null);
    try {
      const receipt = await createDecisionCapsule(runId);
      if (!isCurrentDecisionCapsuleSave({ currentGeneration: researchGeneration.current, requestGeneration: generation, currentRunId: result?.researchRunId, requestRunId: runId })) return;
      setCapsuleReceipt(receipt);
      setCapsuleReceiptRunId(runId);
    } catch (cause) {
      if (isCurrentDecisionCapsuleSave({ currentGeneration: researchGeneration.current, requestGeneration: generation, currentRunId: result?.researchRunId, requestRunId: runId })) {
        setCapsuleError(cause instanceof Error ? cause.message : "The private decision capsule could not be saved. Try again shortly.");
        setCapsuleErrorRunId(runId);
      }
    } finally {
      if (isCurrentDecisionCapsuleSave({ currentGeneration: researchGeneration.current, requestGeneration: generation, currentRunId: result?.researchRunId, requestRunId: runId })) setCapsuleSaving(false);
    }
  }

  async function runFlow(event?: FormEvent) {
    event?.preventDefault();
    const submitted = question.trim();
    if (submitted.length < 4) { setError("Ask about a company, a Federal Reserve decision, or a jobs or inflation report."); return; }
    researchGeneration.current += 1;
    setAskedQuestion(submitted);
    setPreviousTurn(followFrom);
    setActivityOpen(false);
    setHistoryOpen(false);
    setFocused(false);
    setCapsuleSaving(false);
    if (restoreFrame.current !== null) { window.cancelAnimationFrame(restoreFrame.current); restoreFrame.current = null; }
    if (evaluatorMode) { const cleared = clearJudgeResult(); setClearError(!cleared); setGuestStored(false); }
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setBusy(true); setBusySince(Date.now()); setBusySeconds(0); setError(""); setResult(null); setCapsuleReceipt(null); setCapsuleReceiptRunId(null); setCapsuleError(""); setCapsuleErrorRunId(null); setStages([]); stageStartedAt.current.clear();
    let completed = false;
    try {
      const response = await fetch("/api/research/agent-flow", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ question: submitted, ...(evaluatorMode ? { judgeMode: true, ...(followFrom?.guestThreadScope ? { followUpScope: followFrom.guestThreadScope } : followFrom?.question ? { followUpQuestion: followFrom.guestThreadQuestion ?? followFrom.question } : {}) } : followFrom?.researchRunId ? { contextRunId: followFrom.researchRunId } : {}), ...(initialMonitorId && initialMonitorRevision ? { researchMonitorId: initialMonitorId, researchMonitorRevision: initialMonitorRevision } : {}) }), signal: request.signal,
      });
      if (!response.ok || !response.body) {
        const failure = await response.json().catch(() => null);
        throw new Error(failure?.error || "The research flow could not start. Please try again.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      function receive(block: string) {
        const kind = block.match(/^event:\s*(.+)$/m)?.[1]?.trim();
        const payload = block.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
        if (!kind || !payload) return;
        const data = JSON.parse(payload);
        if (kind === "stage") {
          const stage = data as StageEvent;
          if (!stage.id || !stage.title) return;
          const eventAt = Date.parse(stage.at);
          if (stage.status === "running" && !stageStartedAt.current.has(stage.id) && Number.isFinite(eventAt)) stageStartedAt.current.set(stage.id, eventAt);
          const startedAt = stageStartedAt.current.get(stage.id);
          if (stage.status !== "running" && startedAt !== undefined && Number.isFinite(eventAt)) {
            stage.durationMs = Math.max(0, eventAt - startedAt);
            stageStartedAt.current.delete(stage.id);
          }
          setStages((previous) => {
            const index = previous.findIndex((item) => item.id === stage.id);
            if (index < 0) return [...previous, stage];
            return previous.map((item, i) => i === index ? stage : item);
          });
        } else if (kind === "result") {
          completed = true;
          setQuoteNow(Date.now());
          const stored = data.guestSessionResult === true && storeJudgeResult(data);
          setGuestStored(stored);
          if (stored) setClearError(false);
          setResult(data as FlowResult);
          if (!initialMonitorId) setQuestion("");
          setFollowFrom(null);
          if (!evaluatorMode && !data.guestSessionResult) setRoomRecent((items) => [submitted, ...items.filter((item) => item !== submitted)].slice(0, 8));
        } else if (kind === "error") {
          throw new Error(data.error || "The research flow stopped before completion.");
        }
      }
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          receive(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf("\n\n");
        }
      }
      buffer += decoder.decode().replace(/\r\n/g, "\n");
      if (buffer.trim()) receive(buffer);
      if (!completed) throw new Error("The connection ended before the research was complete. Please retry.");
    } catch (cause) {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "The research flow could not finish.");
    } finally {
      if (controller.current === request) { controller.current = null; setBusy(false); setBusySince(null); }
    }
  }

  function completeSuggestion(value: string) {
    setQuestion(value);
    setFollowFrom(null);
    setActiveSuggestion(-1);
    setFocused(false);
  }

  function handleQuestionKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!suggestions.length || !focused || followFrom || event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setFocused(false);
      setActiveSuggestion(-1);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveSuggestion(index => (index < 0 && step < 0 ? suggestions.length - 1 : (index + step + suggestions.length) % suggestions.length));
    } else if ((event.key === "Enter" || event.key === "Tab") && suggestions[activeSuggestion]) {
      event.preventDefault();
      completeSuggestion(suggestions[activeSuggestion]);
    }
  }

  const showSuggestions = focused && suggestions.length > 0 && !busy && !followFrom;
  const shownStages = stages.length ? stages : result?.trace ?? [];
  const displayQuestion = askedQuestion || result?.question || "";
  const activeStage = [...shownStages].reverse().find((stage) => stage.status === "running");
  const historyItems = [...new Set([...roomRecent, ...recentQuestions.map((item) => item.question)])].slice(0, 8).filter((item) => item.toLowerCase().includes(historyFilter.trim().toLowerCase()));
  function clearGuestResearch() {
    if (busy) return;
    const cleared = clearJudgeResult();
    setQuestion(""); setAskedQuestion(""); setStages([]); setActivityOpen(false);
    setFollowFrom(null); setPreviousTurn(null);
    stageStartedAt.current.clear();
    setResult(null); setGuestStored(false); setClearError(!cleared); setBusySeconds(0);
  }
  function startNewResearch() {
    if (busy || initialMonitorId) return;
    researchGeneration.current += 1;
    handoff?.clear();
    setHistoryOpen(false); setHistoryFilter(""); setQuestion(""); setAskedQuestion("");
    setFollowFrom(null); setPreviousTurn(null);
    setResult(null); setStages([]); setActivityOpen(false); setError(""); setBusySeconds(0);
    setCapsuleReceipt(null); setCapsuleReceiptRunId(null); setCapsuleError(""); setCapsuleErrorRunId(null); setCapsuleSaving(false);
    stageStartedAt.current.clear();
    questionRef.current?.focus();
  }
  const answer = result?.answer ?? (result?.synthesis?.mode === "model" ? {
    status: "partial" as const,
    sections: result.assets.map(asset => ({ ticker: asset.ticker, text: asset.summary, sourceUrls: [] })),
  } : null);
  const outcomeLabel = answer?.status === "answered" ? translate("Answer ready") : answer?.status === "partial" ? translate("Partial answer") : translate("No answer verified");
  const progressPanel = (busy || shownStages.length > 0) ? <section className="flow-work-thread" aria-label="Research activity">
      <div className="flow-thread-head">
        <span className={`flow-agent-mark ${busy ? "flow-agent-mark-live" : ""}`} aria-hidden="true"><Image src="/tidelight-mark.svg" alt="" width={21} height={21} /></span>
        <div className="flow-thread-identity"><b>Tide</b><span>{error ? "Research paused" : busy ? "Tide is researching…" : result ? outcomeLabel : translate("Research stopped")}</span></div>
        {shownStages.length ? <button type="button" className="flow-room-activity-toggle" aria-label={translate("Show research activity")} aria-expanded={activityOpen} aria-controls="flow-room-checkpoints" onClick={() => setActivityOpen(!activityOpen)}>{shownStages.length} {translate(shownStages.length === 1 ? "step" : "steps")} <span aria-hidden="true">⌄</span></button> : null}
      </div>
      <p className="flow-room-progress" role="status">{error ? translate("Research did not finish.") : busy ? activeStage ? stageDisplayTitle(activeStage, activeStage.status) : translate("Starting research…") : result ? outcomeLabel : translate("Research stopped")}</p>
      <div id="flow-room-checkpoints" className="flow-trace" hidden={!activityOpen} aria-busy={busy} aria-label="Research checkpoints" role="list">{shownStages.map((stage) => {
        const effectiveStatus = stage.status === "running" && !busy ? "blocked" : stage.status;
        const statusLabel = effectiveStatus === "running" ? "In progress" : effectiveStatus === "blocked" ? "On hold" : "Complete";
        return <details className={`flow-stage flow-stage-${effectiveStatus}`} key={stage.id} role="listitem" aria-current={effectiveStatus === "running" ? "step" : undefined}>
          <summary className="flow-stage-summary" aria-label={`${stage.agent}${stage.asset ? ` · ${stage.asset}` : ""}: ${stage.title}. ${statusLabel}`}>
            <span className={`flow-stage-node flow-stage-node-${effectiveStatus}`} aria-hidden="true"><i>{effectiveStatus === "running" ? <span className="flow-stage-spinner" /> : effectiveStatus === "blocked" ? "!" : stageGlyph(stage.agent)}</i></span>
            <span className="flow-stage-body"><span className="flow-stage-meta"><span>{stageAgentLabel(stage)}{stage.asset ? ` · ${stage.asset}` : ""}</span><time dateTime={stage.at || undefined}>{stage.durationMs !== undefined ? `${Math.max(1, Math.round(stage.durationMs / 1000))}s` : effectiveStatus === "running" ? `${busySeconds}s` : ""}</time></span><span className="flow-stage-title">{stageDisplayTitle(stage, effectiveStatus)}</span></span>
            <span className="flow-stage-chevron" aria-hidden="true">⌄</span>
          </summary>
          <p className="flow-stage-detail">{stage.detail}</p>
        </details>;
      })}</div>
    </section> : null;
  function askFollowUp() {
    if (!result || initialMonitorId || busy) return;
    setFollowFrom(result);
    setQuestion("");
    setFocused(false);
    questionRef.current?.focus();
  }
  return <div className="content-wrap inner-page agent-flow-page" {...localizeAfterHydration}>
    {evaluatorMode ? <span className="sr-only" role="status" aria-live="polite">{result?.guestSessionResult ? (guestStored ? "This result is stored in this tab session, not in an account." : "Browser storage is unavailable or the result is too large. This result will be lost if you leave or reload this page.") : ""}</span> : null}
    {evaluatorMode ? <section className="flow-evaluator" aria-label="Evaluator guide">
      <ol><li><b>Evidence</b></li><li><b>Exposure</b></li><li><b>Decision</b></li></ol>
    </section> : null}
    <section className="flow-room" aria-labelledby="flow-title">
      <header className="flow-room-bar">
        <div><Image src="/tidelight-mark.svg" alt="" width={27} height={27} /><h1 id="flow-title">{translate("Research Room")}</h1></div>
        {!evaluatorMode && !initialMonitorId ? <div className="flow-room-actions" ref={historyRef} onKeyDown={(event) => {
          if (event.key === "Escape" && historyOpen) { setHistoryOpen(false); historyButtonRef.current?.focus(); }
        }}>
          <button type="button" ref={historyButtonRef} aria-expanded={historyOpen} aria-controls={historyOpen ? "flow-room-history" : undefined} onClick={() => setHistoryOpen(!historyOpen)}>{translate("Recent questions")} <span aria-hidden="true">⌄</span></button>
          <button type="button" onClick={startNewResearch} disabled={busy} aria-label={translate("New research")}>{translate("New")} <span aria-hidden="true">+</span></button>
          {historyOpen ? <div className="flow-room-history" id="flow-room-history" aria-label="Recent research questions" role="region">
            <label htmlFor="flow-history-filter">{translate("Recent questions")}</label>
            <input id="flow-history-filter" type="search" placeholder={translate("Find a question…")} value={historyFilter} onChange={(event) => setHistoryFilter(event.target.value)} />
            {historyItems.length ? <ul>{historyItems.map((item) => <li key={item}><button type="button" disabled={busy} onClick={() => { handoff?.clear(); completeSuggestion(item); setHistoryOpen(false); questionRef.current?.focus(); }}>{item}</button></li>)}</ul> : <p>{roomRecent.length || recentQuestions.length ? translate("No matching questions.") : translate("Completed account research will appear here.")}</p>}
          </div> : null}
        </div> : null}
      </header>
      {evaluatorMode ? <p className="flow-guest-note">Public judge research works without an account. Results may be kept in this tab session when browser storage is available; account history and trading actions require sign-in. Avoid sensitive account or personal data; see <Link href="/privacy">Privacy and provider handling</Link>.</p> : null}
      {previousTurn ? <div className="flow-previous-turn"><p>{previousTurn.question}</p>{previousTurn.answer?.sections.map(section => <blockquote key={section.ticker}>{section.text}</blockquote>)}</div> : null}
      {displayQuestion ? <div className="flow-room-question"><span className="sr-only">{translate("Your question")}</span><p>{displayQuestion}</p></div> : <div className="flow-room-welcome"><h2>{translate("What do you want to research?")}</h2><p>{translate("Ask about a company or market event. Tide checks public sources, explains its findings, and shows what’s still unclear.")}</p></div>}



    {busy || error ? progressPanel : null}
    {clearError ? <div className="flow-error" role="alert"><b>Session result could not be cleared</b><span>Clear this site’s browser storage to remove the session result.</span><button type="button" onClick={() => { const cleared = clearJudgeResult(); setClearError(!cleared); if (cleared) setGuestStored(false); }}>Retry clearing ↗</button></div> : null}
    {error ? <div className="flow-error" role="alert"><b>Research paused</b><span>{error}</span>{error.toLowerCase().includes("sign in") ? <Link href="/login">Sign in ↗</Link> : <button type="button" onClick={() => void runFlow()} disabled={busy}>Try again ↗</button>}</div> : null}


    {result ? <section className="flow-results flow-reply" aria-label="Research response">
      <article className="flow-room-answer">
        <div className="flow-room-answer-head"><span className="flow-agent-mark" aria-hidden="true"><Image src="/tidelight-mark.svg" alt="" width={21} height={21} /></span><b>Tide</b><span className="sr-only" role="status">{outcomeLabel}</span></div>
        {answer?.sections.length ? answer.sections.map(section => <section key={section.ticker} className="flow-room-answer-section">
          {result.assets.length > 1 ? <h2>{result.assets.find(asset => asset.ticker === section.ticker)?.issuer ?? section.ticker}</h2> : null}
          {section.text.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        </section>) : <p>{translate(answer?.limitation ?? NO_RESEARCH_ANSWER)}</p>}
        {answer?.status === "partial" && answer.limitation ? <p className="flow-room-answer-limit">{translate(answer.limitation)}</p> : null}
        <div className="flow-room-answer-actions">
          {!initialMonitorId && (result.researchRunId || result.guestSessionResult) && answer?.sections.length ? <button className="flow-room-follow" type="button" onClick={askFollowUp} disabled={busy}>{translate("Ask a follow-up")} <span aria-hidden="true">↳</span></button> : null}
          {answer?.status !== "answered" ? <button className="flow-room-follow" type="button" onClick={() => { setFollowFrom(result.researchRunId || result.guestThreadScope ? result : previousTurn); setQuestion(result.question); questionRef.current?.focus(); }} disabled={busy || Boolean(initialMonitorId)}>{translate("Try the question again")}</button> : null}
        </div>
      </article>
      <details className="flow-room-research">
        <summary>{translate("View research")} <span aria-hidden="true">⌄</span></summary>
        <div className="flow-room-research-body">
        {answer?.sections.some(section => section.sourceUrls.length) ? <section className="flow-room-citations" aria-label={translate("Sources in the answer")}>
          <h2>{translate("Sources in the answer")}</h2>
          <ul>{[...new Set(answer.sections.flatMap(section => section.sourceUrls))].map(url => {
            if (!/^https:\/\//i.test(url)) return null;
            const source = result.assets.flatMap(asset => asset.sources).find(item => item.url === url);
            return <li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{source?.title ?? url} ↗</a></li>;
          })}</ul>
        </section> : null}
        {progressPanel}
        {result.guestSessionResult ? <aside className="flow-guest-result" role="note"><b>Public judge research · browser session</b><span>{guestStored ? "This result is stored in this tab session, not in an account." : "Browser storage is unavailable or the result is too large. This result will be lost if you leave or reload this page."}</span><Link href="/login">Sign in to save future research ↗</Link><button type="button" onClick={clearGuestResearch} disabled={busy}>Clear this result</button></aside> : null}
        {result.researchCoverage?.limitations?.length ? <div className="flow-gates" role="note"><b>Research coverage limits</b><ul>{result.researchCoverage.limitations.map((limit, index) => <li key={index}>{limit}</li>)}</ul></div> : null}
        {result.evidenceGraph ? <EvidenceGraphPanel graph={result.evidenceGraph} /> : null}
        {result.researchRunId ? <section className="flow-capsule" aria-label={translate("Decision Capsule")}>
        <Link className="flow-decision-record" href={`/decisions/${result.researchRunId}`} aria-label={translate("Open decision record")}>{translate("Decision record")}</Link>
        {capsuleReceipt && capsuleReceiptRunId === result.researchRunId ? <>
          <div className="flow-capsule-receipt" role="status" aria-live="polite">
            <b>{translate("Capsule saved · integrity verified")}</b>
            <span>{translate("Capsule ID")} · <code>{capsuleReceipt.id}</code></span>
            <span>SHA-256 · <code>{capsuleReceipt.integrityHash}</code></span>
            <a href={`/api/decision-capsules/${capsuleReceipt.id}`} target="_blank" rel="noopener noreferrer">{translate("Open verified capsule JSON")} ↗</a>
            <a href={`/api/decision-capsules/${capsuleReceipt.id}?download=1`} target="_blank" rel="noopener noreferrer">{translate("Download verified capsule evidence")} ↓</a>
          </div>
          <DecisionCapsuleHistory key={capsuleReceipt.id} capsuleId={capsuleReceipt.id} />
        </> : <button type="button" onClick={() => void saveDecisionCapsule()} disabled={capsuleSaving} aria-busy={capsuleSaving}>
          {capsuleSaving ? translate("Saving capsule…") : translate("Save private Decision Capsule ↗")}
        </button>}
        {capsuleError && capsuleErrorRunId === result.researchRunId ? <p className="flow-capsule-error" role="alert">{capsuleError}</p> : null}
      </section> : null}
      <div className="flow-asset-grid">{result.researchType === "macro" ? result.assets.map((asset) => <MacroAssessmentCard key={asset.ticker} asset={asset} evidenceGraph={result.evidenceGraph} />) : null}{result.researchType !== "macro" ? result.assets.map((asset) => <article key={asset.ticker} className="flow-asset-card"><header><div><span className="flow-kicker">{asset.ticker} / {asset.issuer}</span><h3>{asset.issuer}</h3></div>{showTradeReview ? <span className={`flow-verdict ${asset.tradeable ? "flow-verdict-ready" : ""}`}>{asset.tradeable ? "REVIEW AVAILABLE" : "NO TRADE HANDOFF"}</span> : null}</header>{showTradeReview && asset.tokenizedMarketReview ? <section className="flow-token-verdict" aria-label="Tokenized market finding"><span className="flow-kicker">R TOKEN / MARKET FINDING</span><b>{asset.tokenizedMarketReview.verdict}</b><span className={`flow-token-quote flow-token-quote-${asset.tokenizedMarketReview.quoteStatus}`}>Token quote freshness: {asset.tokenizedMarketReview.quoteStatus}</span><ul>{asset.tokenizedMarketReview.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul></section> : null}{showTradeReview ? <><div className="flow-asset-meta"><span>Read <b>{asset.stance}</b></span><span>Model confidence <b>{Math.round(asset.confidence * 100)}%</b></span></div><InstrumentChecks asset={asset} />{asset.marketObservation ? <details className="flow-sources"><summary>Inspect verified private market capture</summary><ul><li>Captured at {new Date(asset.marketObservation.capturedAt).toISOString()} · {asset.marketObservationDigest?.slice(0, 16)}</li><li>Bitget provider time {asset.marketObservation.providerTimestamp ? new Date(asset.marketObservation.providerTimestamp).toISOString() : "unverified"}; received {asset.marketObservation.receivedAt ? new Date(asset.marketObservation.receivedAt).toISOString() : "unavailable"}</li><li>{asset.marketObservation.quoteCurrency ?? "Currency unavailable"} · {asset.marketObservation.instrumentStatus ?? "Contract status unavailable"} · {asset.marketObservation.interval} candles · {asset.marketObservation.candleFinality.replaceAll("_", " ")}</li><li>Session data {asset.marketObservation.marketSessionStatus}; weekend trading {asset.marketObservation.weekendTradable === null ? "unverified" : asset.marketObservation.weekendTradable ? "available" : "unavailable"}</li></ul></details> : asset.marketObservationStatus === "unverified" ? <p className="flow-confidence-note" role="note">Saved market capture failed integrity verification and is hidden.</p> : null}<p className="flow-confidence-note" role="note">{asset.confidenceCapped ? "Evidence is limited: the score is capped until two recent, distinct publishers support the assessment. " : ""}Model-reported score, not a calibrated probability.</p><QuoteFreshness market={asset.market} now={quoteNow} /></> : null}{asset.evidenceBalance && (asset.evidenceBalance.supporting.length > 0 || asset.evidenceBalance.counter.length > 0) ? <section className="flow-evidence-balance" aria-label={`${asset.ticker} evidence balance`}><header><b>Evidence balance</b><span>Model-assigned; source support unverified</span></header><div className="flow-evidence-columns">{([["Supports this reading", asset.evidenceBalance.supporting], ["Challenges this reading", asset.evidenceBalance.counter]] as const).map(([label, points]) => <section className="flow-evidence-side" key={label}><h4>{label}</h4>{points.length ? <ul>{points.map((point, index) => <li key={index}><p>{point.text}</p><div>{point.citedUrls.map((url) => { const source = asset.sources.find((item) => item.url === url); return source ? <a key={url} href={url} target="_blank" rel="noopener noreferrer">{source.publisher} ↗</a> : null; })}</div></li>)}</ul> : <p className="flow-evidence-empty">No source-linked points were established for this side.</p>}</section>)}</div></section> : null}{showTradeReview && asset.gateReasons?.length ? <div className="flow-gates"><b>Decision gates</b><ul>{asset.gateReasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul></div> : null}<ResearchSourceList sources={withEvidenceGraphExcerpts(asset.sources, result.evidenceGraph)} /></article>) : null}</div>
        </div>
      </details>
      {showTradeReview && (tradeableAssets.length ? <div className="flow-handoff" role="region" aria-label="Choose a trading review desk"><div className="flow-handoff-intro"><span className="flow-kicker">NEXT / YOUR DECISION</span><h2>Review the market before acting.</h2><p>The research gates found a scenario worth inspecting. Choose paper futures, or review a Bitget tokenized stock spot order in demo or live account mode. You can review both desks. Every order still requires your own approval and risk checks.</p></div><div className="flow-handoff-list">{tradeableAssets.map((asset) => <div className="flow-handoff-asset" key={asset.ticker}><div><b>{asset.ticker}</b><span>{asset.handoff?.reason}</span></div><div className="flow-handoff-actions">{asset.handoff?.destinations.flatMap((destination) => { const href = safeDeskLink(destination); if (!href) return []; if (destination.mode === "paper_futures") return [<Link key="paper" href={href} onClick={() => setMode("pro")}>Review paper futures <span>↗</span></Link>]; const demo = `${href}${href.includes("?") ? "&" : "?"}intent=demo`; const live = `${href}${href.includes("?") ? "&" : "?"}intent=live`; return [<Link key="demo" href={demo} onClick={() => setMode("pro")}>Review Bitget demo spot <span>↗</span></Link>, <Link key="live" href={live} onClick={() => setMode("pro")}>Review Bitget live spot <span>↗</span></Link>]; })}</div></div>)}</div><small>Research can be uncertain. A review link never places a trade or switches your account into live mode.{mode === "mini" ? ` ${translate("Trade reviews open in Full view.")}` : ""}</small></div> : result.researchType !== "macro" ? <div className="flow-no-handoff"><span className="flow-kicker">RISK GATE / HOLD</span><b>No trading handoff for this read.</b><p>Review the research before placing a trade.</p></div> : null)}
    </section> : null}
      <div className="flow-room-composer">
        <form className={`flow-form${showSuggestions ? " flow-form-open" : ""}`} onSubmit={runFlow}>
          <label htmlFor="flow-question">{followFrom ? translate("Ask a follow-up") : translate("What would you like to understand?")}</label>
          {followFrom ? <p className="flow-room-follow-context">{translate("Following up on")} <span>{followFrom.question}</span> <button type="button" onClick={() => setFollowFrom(null)}>{translate("Clear context")}</button></p> : null}
          <span id="flow-suggestion-instructions" className="sr-only">{language === "zh-CN" ? "使用上下方向键选择建议，按 Enter 或 Tab 填入，或按 Esc 关闭建议。" : "Use the up and down arrows to choose a suggestion, Enter or Tab to accept it, or Escape to dismiss."}</span>
          <div className="flow-form-row">
            <textarea id="flow-question" ref={questionRef} value={question} maxLength={500} rows={2} readOnly={Boolean(initialMonitorId)}
              onFocus={() => { setFocused(!initialMonitorId); setActiveSuggestion(-1); }}
              onBlur={() => setFocused(false)} onKeyDown={handleQuestionKeyDown}
              onChange={event => { handoff?.clear(); setQuestion(event.target.value); setActiveSuggestion(-1); setFocused(!initialMonitorId); }}
              placeholder={translate("Ask about a company or market event…")}
              disabled={busy} autoComplete="off" aria-autocomplete="list" aria-controls={showSuggestions ? "flow-suggestions" : undefined}
              aria-activedescendant={showSuggestions && suggestions[activeSuggestion] ? `flow-suggestion-${activeSuggestion}` : undefined}
              aria-describedby="flow-suggestion-instructions" />
            <button type="submit" disabled={busy || question.trim().length < 4}>{busy ? translate("Researching…") : translate("Research")}</button>
          </div>
          {showSuggestions && (
            <div className="flow-suggestion-list" id="flow-suggestions" role="listbox" aria-label={translate("Suggested questions")} ref={suggestionListRef}>
              {suggestions.map((suggestion, index) => (
                <button type="button" role="option" tabIndex={-1} aria-selected={index === activeSuggestion}
                  id={`flow-suggestion-${index}`} data-active={index === activeSuggestion} key={suggestion}
                  onMouseDown={event => event.preventDefault()} onClick={() => completeSuggestion(suggestion)}>
                  <span>{localizeResearchSuggestion(suggestion, language)}</span><kbd aria-hidden="true">↵</kbd>
                </button>
              ))}
            </div>
          )}
        </form>
        {!displayQuestion && !focused && suggestions.length ? <div className="flow-room-starters" aria-label="Suggested questions">{suggestions.map((suggestion) => <button type="button" key={suggestion} onClick={() => { completeSuggestion(suggestion); questionRef.current?.focus(); }} disabled={busy || Boolean(initialMonitorId)}>{localizeResearchSuggestion(suggestion, language)}</button>)}</div> : null}
        <ResearchReplayShare researchRunId={result?.researchRunId} />
        {initialMonitorId && result ? <div className={`monitor-flow-return ${result.monitorObservationSaved ? "is-saved" : "is-failed"}`} role="status">{result.monitorObservationSaved ? <>This dated review is saved to your Research Monitor. <Link href="/monitor">Return to the monitor ↗</Link></> : <>Research finished, but its monitor link could not be saved. Your research brief remains available. <Link href="/monitor">Open Research Monitor ↗</Link></>}</div> : null}

      </div>
    </section>
    {!evaluatorMode ? <SavedDecisionCapsules /> : null}
  </div>;
}
