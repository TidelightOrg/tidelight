"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ALPHA_STRATEGIES, BACKTEST_STRATEGY, type StrategyKey, type BacktestMetrics, type BacktestReferenceBaselines, type BacktestResult, type RandomEntryPlacebo, type WalkForwardResult } from "@/lib/backtest";
import { summarizeBacktestTradeDistribution } from "@/lib/backtest-outcomes";
import { STOCK_PERP_UNIVERSE, type AlphaMarketCategory, type CandleInterval, type MarketCandle } from "@/lib/bitget-market";
import type { BacktestFundingIntervalHours, BacktestFundingSettlement } from "@/lib/backtest-funding";
import type { BacktestExperimentManifest } from "@/lib/backtest-manifest";
import { hasAlignedHoldout } from "@/lib/alpha-matrix";
import { assessSharpeDecay } from "@/lib/alpha-generalization";
import StrategyReplayShare from "@/app/ui/strategy-replay-share";
import BacktestOutcomeSummary from "@/app/ui/backtest-outcome-summary";
import BacktestVariantLedger from "@/app/ui/backtest-variant-ledger";
import DiscoveredPerpetualContext from "@/app/ui/discovered-perpetual-context";

type SavedRun = {
  id: string;
  symbol: string;
  interval: string;
  strategy_key: string;
  parameters: Record<string, unknown>;
  train_metrics: BacktestMetrics;
  test_metrics: BacktestMetrics;
  data_start: string;
  data_end: string;
  candle_count: number;
  created_at: string;
};
type AlphaDraft = { strategyKey: StrategyKey; thesis: string; entryConditions: string[]; exitConditions: string[]; risks: string[]; validationFocus: string };
type DisplayRun = BacktestResult & { parameters: BacktestResult["parameters"] & { hypothesis?: AlphaDraft; marketCategory?: AlphaMarketCategory; variantLedger?: unknown; fundingSettlements?: BacktestFundingSettlement[]; fundingIntervalHours?: BacktestFundingIntervalHours; experimentManifest?: BacktestExperimentManifest }; id: string; runId: string; createdAt: string; assetName: string; assetKind: string; candleHash: string; candles: MarketCandle[]; fundingSettlements?: BacktestFundingSettlement[]; fundingIntervalHours?: BacktestFundingIntervalHours; walkForward: WalkForwardResult | null; walkForwardStatus: string; costSensitivity: Array<{ label: string; feeBpsPerSide: number; slippageBpsPerSide: number; returnPct: number }>; benchmarks: BacktestReferenceBaselines & { momentum: { strategyKey: "channel_breakout_v1"; returnPct: number; maxDrawdownPct: number; trades: number }; randomEntry: RandomEntryPlacebo }; researchRunId: string | null; providerTimestamp: number | null; sessionHours: string[]; weekendTradable: boolean | null };
const validationSet = [
  { label: "NVIDIA · rToken", symbol: "RNVDAUSDT", interval: "4H" as CandleInterval },
  { label: "AMD · rToken", symbol: "RAMDUSDT", interval: "4H" as CandleInterval },
  { label: "Tesla · rToken", symbol: "RTSLAUSDT", interval: "4H" as CandleInterval },
  { label: "Apple · rToken", symbol: "RAAPLUSDT", interval: "4H" as CandleInterval },
  { label: "Microsoft · rToken", symbol: "RMSFTUSDT", interval: "4H" as CandleInterval },
];
const stockPerpSet = ["NVDAUSDT", "AMDUSDT", "MSFTUSDT", "AAPLUSDT", "TSLAUSDT"].map(symbol => ({ label: `${symbol.slice(0, -4)} · perpetual`, symbol, interval: "4H" as CandleInterval }));
const semiconductorSet = ["NVDAUSDT", "AMDUSDT", "INTCUSDT", "ASMLUSDT", "QCOMUSDT", "MUUSDT"].map(symbol => ({ label: `${symbol.slice(0, -4)} · semiconductor`, symbol, interval: "4H" as CandleInterval }));
function marketSymbol(value: string, category: AlphaMarketCategory) {
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return category === "SPOT" ? /^R[A-Z0-9]+USDT$/.test(clean) ? clean : `R${clean.replace(/^R/, "").replace(/USDT$/, "")}USDT` : clean.endsWith("USDT") ? clean : `${clean}USDT`;
}

function pct(value: number | null | undefined) { return value == null ? "—" : `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`; }
function plainPct(value: number | null | undefined) { return value == null ? "—" : `${value.toFixed(2)}%`; }
function number(value: number | null | undefined) { return value == null ? "—" : value.toFixed(2); }
function date(value: number | string) { return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); }

function downloadRun(run: DisplayRun) {
  const bundle = {
    schema: "tidelight.strategy-run.v1",
    exportedAt: new Date().toISOString(),
    run: {
      id: run.runId, symbol: run.symbol, assetName: run.assetName, assetKind: run.assetKind,
      interval: run.interval, strategyKey: run.strategyKey, marketCategory: run.parameters.marketCategory ?? "SPOT", parameters: run.parameters,
      researchRunId: run.researchRunId, providerTimestamp: run.providerTimestamp,
      sessionHours: run.sessionHours, weekendTradable: run.weekendTradable,
      dataStart: new Date(run.dataStart).toISOString(), dataEnd: new Date(run.dataEnd).toISOString(),
      candleCount: run.candleCount,
      validation: run.validation,
      candleHash: { algorithm: "SHA-256", canonicalization: "JSON.stringify(completed candles in ascending timestamp order)", value: run.candleHash },
      train: run.train, holdout: run.test, walkForward: run.walkForward,
      benchmarks: run.benchmarks,
      sharpeDecay: assessSharpeDecay(run.train, run.test),
      walkForwardStatus: run.walkForwardStatus, costSensitivity: run.costSensitivity,
      assumptions: ["Signals use the prior completed candle and execute at the next candle open.", "Fee and slippage assumptions are applied on entry and exit.", run.fundingSettlements?.length ? run.parameters.experimentManifest?.schemaVersion === 4 ? `Captured ${run.fundingIntervalHours}-hour funding uses Bitget historical mark closes. Contract quantity, price ticks, captured public taker fees, 1× isolated margin, and maintenance tiers are applied; mark-bar lows trigger a modeled full-position close. Current fee/tier snapshots span the historical window and may differ from historical or account-specific terms; intrabar liquidation paths and market impact are not modeled.` : run.parameters.experimentManifest?.schemaVersion === 3 ? `Captured ${run.fundingIntervalHours}-hour settlements use Bitget historical 4-hour mark-candle closes aligned to each settlement. The 4-hour close is a sampled mark, not the exact settlement tick.` : `Bitget's captured ${run.fundingIntervalHours}-hour settlement schedule uses a 4-hour candle-close proxy; the historical exchange mark archive is unavailable for this older run.` : "This is a price replay. Funding, leverage, margin, liquidation, order-book depth, and corporate actions are not modeled."],
    },
    candles: run.candles,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `tidelight-${run.symbol}-${run.interval}-${run.runId.slice(0, 8)}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function EquityCurve({ points }: { points: Array<{ timestamp: number; equity: number }> }) {
  if (points.length < 2) return null;
  const stride = Math.max(1, Math.ceil(points.length / 90));
  const sampled = points.filter((_, index) => index === 0 || index === points.length - 1 || index % stride === 0);
  const low = Math.min(...sampled.map((point) => point.equity));
  const high = Math.max(...sampled.map((point) => point.equity));
  const range = high - low || 1;
  const path = sampled.map((point, index) => `${index ? "L" : "M"}${(index / (sampled.length - 1)) * 1000},${16 + ((high - point.equity) / range) * 150}`).join(" ");
  return <div className="strategy-equity"><div className="strategy-equity-head"><span className="eyebrow small-eyebrow">HOLDOUT EQUITY · AFTER COSTS</span><b>$10,000 <i>→</i> ${sampled[sampled.length - 1].equity.toLocaleString(undefined, { maximumFractionDigits: 0 })}</b></div><svg viewBox="0 0 1000 190" role="img" aria-label="Out-of-sample simulated equity curve"><line x1="0" x2="1000" y1="170" y2="170" className="equity-baseline"/><path d={`${path} L1000,170 L0,170 Z`} className="equity-fill"/><path d={path} className="equity-path"/><text x="2" y="187">{date(sampled[0].timestamp)}</text><text x="998" y="187" textAnchor="end">{date(sampled.at(-1)!.timestamp)}</text></svg></div>;
}

function MetricCard({ label, value, note, positive }: { label: string; value: string; note: string; positive?: boolean }) {
  return <div className="strategy-metric"><span>{label}</span><b className={positive === undefined ? "" : positive ? "metric-positive" : "metric-negative"}>{value}</b><small>{note}</small></div>;
}

export default function StrategyLab({ signedIn, initialRuns, initialSymbol = "RAAPLUSDT", initialResearchRunId = null, initialMarketCategory = "SPOT" }: { signedIn: boolean; initialRuns: SavedRun[]; initialSymbol?: string; initialResearchRunId?: string | null; initialMarketCategory?: AlphaMarketCategory }) {
  const router = useRouter();
  const [symbol, setSymbol] = useState(initialSymbol);
  const [marketCategory, setMarketCategory] = useState<AlphaMarketCategory>(initialMarketCategory);
  const [futuresBasket, setFuturesBasket] = useState<"leaders" | "semiconductors">("leaders");
  const [interval, setInterval] = useState<CandleInterval>("4H");
  const [strategyKey, setStrategyKey] = useState<StrategyKey>(BACKTEST_STRATEGY);
  const [objective, setObjective] = useState("");
  const [hypothesis, setHypothesis] = useState<AlphaDraft | null>(null);
  const [hypothesisBusy, setHypothesisBusy] = useState(false);
  const [run, setRun] = useState<DisplayRun | null>(null);
  const [matrix, setMatrix] = useState<DisplayRun[]>([]);
  const [busy, setBusy] = useState(false);
  const [matrixBusy, setMatrixBusy] = useState(false);
  const [error, setError] = useState("");
  const [visibleRuns, setVisibleRuns] = useState(5);

  async function draftStrategy() {
    if (!signedIn) { router.push("/login"); return; }
    const token = marketSymbol(symbol, "SPOT");
    setHypothesisBusy(true); setError(""); setHypothesis(null);
    try {
      const response = await fetch("/api/strategies/hypothesize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ objective, symbol: token, interval }) });
      const payload = await response.json() as { hypothesis?: AlphaDraft; error?: string };
      if (!response.ok || !payload.hypothesis) throw new Error(payload.error ?? "Could not draft an Alpha hypothesis.");
      setSymbol(token); setStrategyKey(payload.hypothesis.strategyKey); setHypothesis(payload.hypothesis);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Alpha hypothesis unavailable."); }
    finally { setHypothesisBusy(false); }
  }

  async function execute(strategyOverride: StrategyKey = strategyKey, hypothesisOverride: AlphaDraft | null = hypothesis?.strategyKey === strategyOverride ? hypothesis : null) {
    if (!signedIn) { router.push("/login"); return; }
    setBusy(true); setError(""); setRun(null);
    try {
      const response = await fetch("/api/strategies/backtest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol: marketSymbol(symbol, marketCategory), marketCategory, interval, researchRunId: initialResearchRunId, strategyKey: strategyOverride, ...(hypothesisOverride && marketCategory === "SPOT" ? { hypothesis: hypothesisOverride } : {}) }) });
      const payload = await response.json() as { run?: DisplayRun; error?: string };
      if (!response.ok || !payload.run) throw new Error(payload.error ?? "Could not run backtest.");
      setRun(payload.run);
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Backtest unavailable."); }
    finally { setBusy(false); }
  }

  async function executeMatrix() {
    if (!signedIn) { router.push("/login"); return; }
    setMatrixBusy(true); setError(""); setMatrix([]);
    try {
      const results: DisplayRun[] = [];
      for (const item of marketCategory === "SPOT" ? validationSet : futuresBasket === "leaders" ? stockPerpSet : semiconductorSet) {
        const response = await fetch("/api/strategies/backtest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol: item.symbol, interval: item.interval, strategyKey, marketCategory }) });
        const payload = await response.json() as { run?: DisplayRun; error?: string };
        if (payload.run) results.push(payload.run);
        else if (!response.ok) throw new Error(`${item.label}: ${payload.error ?? "validation failed"}`);
        setMatrix([...results]);
      }
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Validation matrix unavailable."); }
    finally { setMatrixBusy(false); }
  }

  const display = run;
  const test = display?.test;
  const tradeOutcomeDistribution = display ? summarizeBacktestTradeDistribution(display.test.tradeLog) : null;
  const sharpeDecay = display ? assessSharpeDecay(display.train, display.test) : null;
  const latestSaved = initialRuns[0];
  const matrixReturn = matrix.length ? matrix.reduce((sum, item) => sum + item.test.totalReturnPct, 0) / matrix.length : null;
  const matrixWinRate = matrix.length ? matrix.reduce((sum, item) => sum + (item.test.winRatePct ?? 0), 0) / matrix.length : null;
  const matrixDrawdown = matrix.length ? matrix.reduce((sum, item) => sum + item.test.maxDrawdownPct, 0) / matrix.length : null;
  const activeSet = marketCategory === "SPOT" ? validationSet : futuresBasket === "leaders" ? stockPerpSet : semiconductorSet;
  const matrixComplete = matrix.length === activeSet.length;
  const alignedHoldout = matrixComplete && hasAlignedHoldout(matrix);
  const selectedLeader = marketCategory === "USDT-FUTURES" && alignedHoldout ? [...matrix]
    .filter(item => item.train.trades >= 2 && item.train.maxDrawdownPct <= 20 && item.train.sharpeRatio != null && item.train.sharpeRatio > 0)
    .sort((a, b) => (b.train.sharpeRatio ?? 0) - (a.train.sharpeRatio ?? 0))[0] ?? null : null;

  return <>
    <section className="strategy-spine" aria-label="Tidelight decision spine" tabIndex={0}><span>EVENT</span><i>→</i><span>EVIDENCE</span><i>→</i><span>EXPOSURE</span><i>→</i><span>SCENARIO</span><i>→</i><b>DECISION</b></section>
    <section className="strategy-workbench" aria-labelledby="strategy-workbench-title">
      <div className="strategy-workbench-head"><div><span className="eyebrow small-eyebrow">ALPHA FACTORY · REPRODUCIBLE REPLAY</span><h2 id="strategy-workbench-title">Test the rule, then test its limits.</h2></div><span className="strategy-readonly">PAPER RESEARCH ONLY</span></div>
      <div className="alpha-market-switch" role="group" aria-label="Market to validate"><button type="button" aria-pressed={marketCategory === "SPOT"} disabled={busy || matrixBusy || hypothesisBusy} onClick={() => { setMarketCategory("SPOT"); setSymbol("RNVDAUSDT"); setRun(null); setMatrix([]); setError(""); }}>Reality rTokens · spot</button><button type="button" aria-pressed={marketCategory === "USDT-FUTURES"} disabled={busy || matrixBusy || hypothesisBusy} onClick={() => { setMarketCategory("USDT-FUTURES"); setInterval("4H"); setSymbol("NVDAUSDT"); setHypothesis(null); setRun(null); setMatrix([]); setError(""); }}>US stocks · perpetuals</button></div>
      <p className="alpha-market-context">{marketCategory === "SPOT" ? "Bitget Reality stock tokens. This market can feed the Nightwatch spot paper account." : "New 4-hour stock-perpetual replays capture Bitget funding, mark OHLC, contract terms, and maintenance tiers. The v4 model applies exchange sizing, public taker-fee reference, 1× isolated margin, and a mark-low liquidation approximation. Current fee/tier snapshots span the historical window; exact exchange fills and intrabar liquidation paths are not reconstructed. No futures order is placed."}</p>
      <DiscoveredPerpetualContext key={`${marketCategory}:${symbol}`} symbol={symbol} enabled={marketCategory === "USDT-FUTURES"} />
      {marketCategory === "USDT-FUTURES" ? <div className="alpha-market-switch alpha-basket-switch" role="group" aria-label="Stock market basket"><button type="button" aria-pressed={futuresBasket === "leaders"} disabled={busy || matrixBusy} onClick={() => { setFuturesBasket("leaders"); setMatrix([]); }}>US stock leaders</button><button type="button" aria-pressed={futuresBasket === "semiconductors"} disabled={busy || matrixBusy} onClick={() => { setFuturesBasket("semiconductors"); setMatrix([]); }}>Semiconductor basket</button></div> : null}
      {marketCategory === "SPOT" ? <section className="alpha-hypothesis-card" aria-label="Draft an Alpha Factory hypothesis"><div className="alpha-hypothesis-intro"><span className="eyebrow small-eyebrow">ALPHA FACTORY · HYPOTHESIS STUDIO</span><h3>Start with a market idea.</h3><p>Describe the behavior you want to test. Tidelight maps it to an inspectable rule, then replays it against a Reality rToken with costs and a separate holdout window.</p></div><div className="alpha-hypothesis-form"><label htmlFor="alpha-objective">WHAT WOULD YOU LIKE TO TEST?</label><textarea id="alpha-objective" value={objective} onChange={(event) => setObjective(event.target.value.slice(0, 800))} placeholder="For example: test whether oversold moves in NVIDIA’s rToken tend to rebound over the next few candles." rows={3} maxLength={800}/><div><small>{objective.length}/800 · Suggestions are hypotheses, not performance claims.</small><button type="button" className="strategy-run-button" onClick={() => void draftStrategy()} disabled={hypothesisBusy || objective.trim().length < 12 || !symbol}>{hypothesisBusy ? <><span className="strategy-spinner"/> Drafting…</> : <>Draft a testable idea <span>↗</span></>}</button></div></div>{hypothesis ? <div className="alpha-hypothesis-result" aria-live="polite"><div className="alpha-hypothesis-result-head"><span>TESTABLE HYPOTHESIS</span><b>{ALPHA_STRATEGIES[hypothesis.strategyKey].label}</b></div><p>{hypothesis.thesis}</p><div className="alpha-hypothesis-conditions"><div><span>ENTRY TO TEST</span>{hypothesis.entryConditions.map((item,index) => <small key={index}>• {item}</small>)}</div><div><span>EXIT TO TEST</span>{hypothesis.exitConditions.map((item,index) => <small key={index}>• {item}</small>)}</div></div>{hypothesis.risks.length ? <div className="alpha-hypothesis-risk"><b>What could break it</b><span>{hypothesis.risks.join(" · ")}</span></div> : null}<div className="alpha-hypothesis-validate"><p><b>Validation focus</b> · {hypothesis.validationFocus}</p><button type="button" className="strategy-run-button" onClick={() => void execute(hypothesis.strategyKey, hypothesis)} disabled={busy}>Validate this idea <span>↗</span></button></div></div> : null}</section> : null}
      <div className="strategy-controls"><label>ALPHA RULE<select value={strategyKey} onChange={(event) => setStrategyKey(event.target.value as StrategyKey)}>{Object.entries(ALPHA_STRATEGIES).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}</select><small>{ALPHA_STRATEGIES[strategyKey].description}</small></label><label>{marketCategory === "SPOT" ? "Reality rToken symbol" : "US stock perpetual"}{marketCategory === "SPOT" ? <input value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 32))} placeholder="RNVDAUSDT" maxLength={32} /> : <select value={symbol} onChange={(event) => setSymbol(event.target.value)}>{STOCK_PERP_UNIVERSE.map(item => <option key={item} value={item}>{item}</option>)}</select>}</label><label>Candle interval<select value={interval} onChange={(event) => setInterval(event.target.value as CandleInterval)}>{marketCategory === "SPOT" ? <><option value="1H">1 hour</option><option value="4H">4 hours</option><option value="1D">1 day</option></> : <option value="4H">4 hours · settlement aligned</option>}</select></label><button type="button" className="strategy-run-button" onClick={() => void execute()} disabled={busy || !symbol}>{busy ? <><span className="strategy-spinner"/> Replaying candles…</> : <>Run holdout test <span>↗</span></>}</button></div>
      <div className="validation-set"><span>REPRESENTATIVE VALIDATION SET</span>{activeSet.map((item) => <button type="button" key={item.symbol} onClick={() => { setSymbol(item.symbol); setInterval(item.interval); }}>{item.label}</button>)}<button type="button" className="validation-matrix-button" onClick={() => void executeMatrix()} disabled={matrixBusy}>{matrixBusy ? "Running matrix…" : "Run full matrix ↗"}</button></div>
      {error ? <div className="strategy-error" role="alert">{error}</div> : null}
      {busy ? <div className="strategy-progress"><span/><span/><span/> Fetching Bitget candles and evaluating {ALPHA_STRATEGIES[strategyKey].label}…</div> : null}
      {display ? <div className="strategy-result" aria-live="polite">
        <div className="strategy-result-heading"><div><span className="eyebrow small-eyebrow">{display.parameters.marketCategory === "USDT-FUTURES" ? "US STOCK PERPETUAL" : "REALITY SPOT"} · {display.parameters.strategyLabel} · OUT-OF-SAMPLE</span><h3>{display.assetName} <small>{display.symbol} · {display.interval}</small></h3></div><div className="strategy-result-actions"><button type="button" className="strategy-export-button" onClick={() => downloadRun(display)}>Export reproducible run ↓</button><span className="strategy-result-status">SAVED</span></div></div>
        {signedIn ? <StrategyReplayShare runId={display.runId} /> : null}
        {display.parameters.hypothesis ? <div className="alpha-saved-hypothesis"><span>HYPOTHESIS SAVED WITH THIS RUN</span><p>{display.parameters.hypothesis.thesis}</p></div> : null}<div className="strategy-metric-grid"><MetricCard label="Holdout return" value={pct(test?.totalReturnPct)} note={display.fundingSettlements?.length ? "After fees, slippage and funding" : "After estimated costs"} positive={(test?.totalReturnPct ?? 0) >= 0}/><MetricCard label="Buy & hold" value={pct(test?.buyAndHoldReturnPct)} note="Same holdout window" positive={(test?.buyAndHoldReturnPct ?? 0) >= 0}/><MetricCard label="Max drawdown" value={pct(test?.maxDrawdownPct ? -test.maxDrawdownPct : 0)} note="Marked at each candle close" positive={false}/><MetricCard label="Trades · win rate" value={`${test?.trades ?? 0} · ${test?.winRatePct == null ? "—" : `${test.winRatePct.toFixed(0)}%`}`} note="Closed positions in holdout"/></div>
        <div className="strategy-risk-grid" role="group" aria-label="Holdout risk and trading activity"><MetricCard label="Sharpe ratio" value={number(test?.sharpeRatio)} note="Annualized return / volatility"/><MetricCard label="Sortino ratio" value={number(test?.sortinoRatio)} note="Annualized return / downside deviation"/><MetricCard label="Exposure" value={plainPct(test?.exposurePct)} note="Share of holdout bars held long"/><MetricCard label="Gross turnover" value={plainPct(test?.grossTurnoverPct)} note="Entry + exit notional / $10,000 start"/>{display.fundingSettlements?.length ? <MetricCard label="Net funding cost" value={test?.fundingCost == null ? "—" : `${test.fundingCost >= 0 ? "−" : "+"}$${Math.abs(test.fundingCost).toFixed(2)}`} note={`Captured ${display.fundingIntervalHours}-hour schedule · ${(display.parameters.experimentManifest?.schemaVersion ?? 0) >= 3 ? "historical 4H mark close" : "4H candle-close proxy"}`}/> : null}{display.parameters.experimentManifest?.schemaVersion === 4 ? <><MetricCard label="Captured exchange fees" value={`$${(test?.exchangeFees ?? 0).toFixed(2)}`} note="Market taker rate · entry and exit"/><MetricCard label="Tick / slippage cost" value={`$${(test?.modelledSlippageCost ?? 0).toFixed(2)}`} note="Adverse 5 bps plus contract tick"/><MetricCard label="Liquidations · rejected entries" value={`${test?.liquidationCount ?? 0} · ${test?.rejectedEntryCount ?? 0}`} note="4H mark-low close · lot/minimum gates"/></> : null}</div>
        <BacktestOutcomeSummary distribution={tradeOutcomeDistribution}/>
        <BacktestVariantLedger value={display.parameters.variantLedger}/>
        <div className="strategy-walkforward strategy-walkforward-limited" role="status"><span className="eyebrow small-eyebrow">HOLDOUT EVIDENCE CHECK</span><p><b>{display.validation.verdict === "outperformed_benchmark" ? "Outperformed the same-window baseline." : display.validation.verdict === "underperformed_benchmark" ? "Underperformed the same-window baseline." : display.validation.verdict === "insufficient_trades" ? "Too few closed trades for a useful comparison." : "Matched the same-window baseline."}</b> Training: {display.validation.trainingDays.toFixed(0)} days · holdout: {display.validation.holdoutDays.toFixed(0)} days · excess return: <span className={display.validation.holdoutExcessReturnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(display.validation.holdoutExcessReturnPct)}</span>. This is historical evidence, not a forecast.</p></div>
        {display.benchmarks ? <section className="strategy-benchmark-panel" aria-label="Same-window strategy baselines">
          <header><span className="eyebrow small-eyebrow">BASELINES · SAME HOLDOUT · AFTER ESTIMATED COSTS</span><b>How does it compare?</b></header>
          <div className="strategy-benchmark-grid">
            <article><span>Cash · flat</span><b className={display.benchmarks.cash.returnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(display.benchmarks.cash.returnPct)}</b><small>Cash-only over the holdout window · no trading costs</small></article>
            <article><span>50% long / cash · fixed starting allocation</span><b className={display.benchmarks.fixedExposure.returnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(display.benchmarks.fixedExposure.returnPct)}</b><small>Half of starting equity allocated at the first holdout close and held to the last close</small><small>Max drawdown {pct(-display.benchmarks.fixedExposure.maxDrawdownPct)} · gross turnover {plainPct(display.benchmarks.fixedExposure.grossTurnoverPct)}</small></article>
            <article><span>20/10 channel momentum</span><b className={display.benchmarks.momentum.returnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(display.benchmarks.momentum.returnPct)}</b><small>{display.benchmarks.momentum.trades} closed trades · max drawdown {pct(-display.benchmarks.momentum.maxDrawdownPct)}</small></article>
            <article><span>Random-entry long / cash placebo</span><b>{pct(display.benchmarks.randomEntry.medianReturnPct)}</b><small>5th–95th percentile {pct(display.benchmarks.randomEntry.p05ReturnPct)} to {pct(display.benchmarks.randomEntry.p95ReturnPct)}</small><small>{display.benchmarks.randomEntry.beatsStrategyPct.toFixed(0)}% of placebo runs matched or exceeded this rule</small></article>
          </div>
          <p>Cash and fixed-allocation references share the holdout close window; the fixed-allocation run applies configured fee and slippage at entry and exit. Placebo entries and exits use state-conditional training-window transition rates, including the first holdout open. Initial state: {display.benchmarks.randomEntry.initialState === "training_long_occupancy" ? "all-long training occupancy" : display.benchmarks.randomEntry.initialState === "training_cash_occupancy" ? "all-cash training occupancy" : "randomized from training transition rates"}. Placebo runs use the same fixed fees and slippage; this comparison is not a statistical significance test.</p>
        </section> : null}
        {test ? <EquityCurve points={test.equityCurve} /> : null}
        {sharpeDecay ? <div className="strategy-walkforward strategy-walkforward-limited" role="status"><span className="eyebrow small-eyebrow">IN-SAMPLE → HOLDOUT SHARPE</span><p>Training <b>{number(display.train.sharpeRatio)}</b> · holdout <b>{number(test?.sharpeRatio)}</b> · {sharpeDecay.state === "insufficient" ? "Too few closed trades or no positive training Sharpe for a useful decay comparison." : sharpeDecay.state === "alert" ? `Decay alert: holdout Sharpe is below half of training (${number(sharpeDecay.ratio)}×).` : `No half-Sharpe decay alert (${number(sharpeDecay.ratio)}×). This alone does not validate the strategy.`}</p></div> : null}
      <div className="strategy-result-foot"><span>{display.candleCount} candles · {date(display.dataStart)} — {date(display.dataEnd)}</span><span title={display.candleHash}>SHA-256 {display.candleHash.slice(0, 12)}…</span></div>
        {display.parameters.marketCategory === "USDT-FUTURES" ? <p className="alpha-market-context">{display.parameters.experimentManifest?.schemaVersion === 4 ? "This v4 replay applies the captured public taker-rate reference, quantity step and market-order cap, adverse tick rounding, funding, 1× isolated margin, and captured maintenance tiers. It checks full-position liquidation against historical 4H mark-candle lows and uses that bar low plus configured slippage as the exit proxy. The risk tiers are a current snapshot applied across this historical window; exact liquidation timing/fills, partial reductions, insurance-fund or ADL behavior, order-book depth, and user-specific fee discounts are not modeled." : display.parameters.experimentManifest?.schemaVersion === 3 ? `Historical funding uses Bitget's captured ${display.fundingIntervalHours ?? "contract"}-hour schedule and the preceding 4-hour historical mark-candle close at each settlement. The sample is not an exact settlement tick.` : `This earlier run uses Bitget's captured ${display.fundingIntervalHours ?? "contract"}-hour schedule with a 4-hour candle-close proxy.`} Nightwatch currently runs Reality spot paper positions.</p> : <p className="strategy-history-link"><Link href={`/nightwatch?symbol=${encodeURIComponent(display.symbol)}&playbook=${encodeURIComponent(display.strategyKey)}${display.researchRunId ? `&researchRunId=${encodeURIComponent(display.researchRunId)}` : ""}`}>Use this playbook in Nightwatch paper agent <span>↗</span></Link></p>}
        {display.parameters.experimentManifest?.dataset.contractSpecification ? <details className="strategy-train-details"><summary>Inspect captured Bitget contract inputs</summary><div className="strategy-train-grid"><span>Quantity increment <b>{display.parameters.experimentManifest.dataset.contractSpecification.specification.sizeMultiplier} {display.parameters.experimentManifest.dataset.contractSpecification.specification.baseCoin}</b></span><span>Minimum order <b>{display.parameters.experimentManifest.dataset.contractSpecification.specification.minTradeNum} {display.parameters.experimentManifest.dataset.contractSpecification.specification.baseCoin}</b></span><span>Minimum notional <b>{display.parameters.experimentManifest.dataset.contractSpecification.specification.minTradeUSDT} {display.parameters.experimentManifest.dataset.contractSpecification.specification.quoteCoin}</b></span><span>Price increment <b>{display.parameters.experimentManifest.dataset.contractSpecification.specification.priceEndStep} × 10⁻{display.parameters.experimentManifest.dataset.contractSpecification.specification.pricePlace}</b></span><span>Maker / taker fee reference <b>{(Number(display.parameters.experimentManifest.dataset.contractSpecification.specification.makerFeeRate) * 100).toFixed(3)}% / {(Number(display.parameters.experimentManifest.dataset.contractSpecification.specification.takerFeeRate) * 100).toFixed(3)}%</b></span><span>Leverage bounds <b>{display.parameters.experimentManifest.dataset.contractSpecification.specification.minLever}×–{display.parameters.experimentManifest.dataset.contractSpecification.specification.maxLever}×</b></span><span>Supported margin assets <b>{display.parameters.experimentManifest.dataset.contractSpecification.specification.supportMarginCoins.join(", ")}</b></span><span>Spec captured <b>{date(display.parameters.experimentManifest.dataset.contractSpecification.receivedAt)}</b></span><span>Contract spec SHA-256 <b>{display.parameters.experimentManifest.dataset.contractSpecification.fingerprint.value.slice(0, 16)}…</b></span><span>Funding mark archive SHA-256 <b>{display.parameters.experimentManifest.dataset.markPrices?.fingerprint.value.slice(0, 16) ?? "—"}…</b></span>{display.parameters.experimentManifest.dataset.riskMarkCandles ? <span>Risk mark OHLC SHA-256 <b>{display.parameters.experimentManifest.dataset.riskMarkCandles.fingerprint.value.slice(0, 16)}…</b></span> : null}{display.parameters.experimentManifest.dataset.positionTiers ? <span>Maintenance-tier SHA-256 <b>{display.parameters.experimentManifest.dataset.positionTiers.fingerprint.value.slice(0, 16)}…</b></span> : null}</div><p>{display.parameters.experimentManifest.schemaVersion === 4 ? "V4 uses the public Bitget taker fee reference for all market fills; a user's actual tier or discount can differ. Contract quantity caps and rounding are applied. Margin uses a single 1× isolated position, and the current captured maintenance-tier schedule is applied across the full historical sample. Liquidation triggers from mark-candle low and closes at that low with configured slippage and taker fee. It does not model intrabar paths, partial liquidation, insurance fund or ADL, or liquidity-driven fill gaps." : "Earlier contract snapshots are evidence only. Those runs retain the older configured fees and do not apply exchange quantity increments, price ticks, margin, or liquidation rules."}</p></details> : null}
        {display.walkForward ? <section className="strategy-walkforward" aria-label="Walk-forward validation"><div className="walkforward-heading"><div><span className="eyebrow small-eyebrow">ROLLING OUT-OF-SAMPLE</span><h4>Does it hold across time?</h4></div><b className={display.walkForward.positiveFolds === display.walkForward.totalFolds ? "metric-positive" : "metric-negative"}>{display.walkForward.positiveFolds} / {display.walkForward.totalFolds} positive windows</b></div><div className="walkforward-grid">{display.walkForward.folds.map((fold) => <article key={fold.index}><span>WINDOW 0{fold.index}</span><b className={fold.metrics.totalReturnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(fold.metrics.totalReturnPct)}</b><small>{date(fold.testStart)} – {date(fold.testEnd)}</small><small>{fold.metrics.trades} trades · {pct(fold.metrics.buyAndHoldReturnPct)} buy & hold</small></article>)}</div><p>Three disjoint trailing windows after estimated costs. The selected rule is fixed; prior candles provide indicator context and are not used to tune parameters. Mean window return: <b>{pct(display.walkForward.meanReturnPct)}</b>.</p></section> : <div className="strategy-walkforward strategy-walkforward-limited"><span className="eyebrow small-eyebrow">ROLLING WINDOWS NOT AVAILABLE</span><p>{display.walkForwardStatus || "More completed candle history is needed for three useful evaluation windows."} The main holdout and cost stress remain available.</p></div>}
        {display.costSensitivity?.length ? <section className="strategy-cost-sensitivity"><div><span className="eyebrow small-eyebrow">EXECUTION COST STRESS</span><h4>How sensitive is the result to friction?</h4></div><div className="cost-sensitivity-grid">{display.costSensitivity.map((scenario) => <article key={scenario.label}><span>{scenario.label}</span><b className={scenario.returnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(scenario.returnPct)}</b><small>{(scenario.feeBpsPerSide / 100).toFixed(2)}% fee + {(scenario.slippageBpsPerSide / 100).toFixed(2)}% slippage per side</small></article>)}</div></section> : null}
        <details className="strategy-train-details"><summary>View training window, risk metrics and raw trades</summary><div className="strategy-train-grid"><span>Training return <b>{pct(display.train.totalReturnPct)}</b></span><span>Training baseline <b>{pct(display.train.buyAndHoldReturnPct)}</b></span><span>Holdout Sharpe / Sortino <b>{number(display.test.sharpeRatio)} / {number(display.test.sortinoRatio)}</b></span><span>Starting equity <b>$10,000 simulated</b></span><span>Saved run ID <b>{display.runId.slice(0, 8)}…</b></span><span>Provider mark <b>{display.providerTimestamp ? date(display.providerTimestamp) : "Unavailable"}</b></span></div><div className="strategy-trades"><span className="eyebrow small-eyebrow">HOLDOUT EXECUTIONS · COSTS APPLIED ON BOTH SIDES</span>{display.test.tradeLog.length ? display.test.tradeLog.map((trade, index) => <div className="strategy-trade-row" key={`${trade.entryTime}-${index}`}><span>{date(trade.entryTime)}</span><span>${trade.entryPrice.toFixed(4)}</span><span>→ {date(trade.exitTime)}</span><span>${trade.exitPrice.toFixed(4)}</span><b className={trade.returnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(trade.returnPct)}</b></div>) : <p>No long entries triggered in this holdout window.</p>}</div></details>
      </div> : null}
    </section>
    {matrix.length ? <section className="strategy-history validation-matrix"><div className="section-heading"><div><div className="eyebrow small-eyebrow">{marketCategory === "SPOT" ? "RTOKEN" : "STOCK PERPETUAL"} VALIDATION · AFTER COSTS</div><h2>One rule, {activeSet.length} US equity markets.</h2></div><span className="strategy-history-note">{matrix.length} / {activeSet.length} complete</span></div>{marketCategory === "USDT-FUTURES" && matrixComplete ? <div className="alpha-leader-card"><span className="eyebrow small-eyebrow">TRAINING-ONLY SELECTION · UNTOUCHED HOLDOUT</span>{!alignedHoldout ? <p>The markets did not share the same completed holdout candles. Their individual runs remain below; no leader or cross-market result is selected.</p> : selectedLeader ? <><h3>{selectedLeader.assetName} <small>{selectedLeader.symbol}</small></h3><p>Selected by highest positive training Sharpe after costs, at least two closed training trades, and training drawdown ≤20%. Its separate holdout returned <b className={selectedLeader.test.totalReturnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(selectedLeader.test.totalReturnPct)}</b> against <b>{pct(selectedLeader.test.buyAndHoldReturnPct)}</b> buy and hold. Selection is a single historical test, not continuous rotation.</p></> : <p>No market met the predeclared training gates. The experiment stays in cash; no holdout winner is chosen in hindsight.</p>}</div> : null}{alignedHoldout ? <div className="validation-summary"><div><span>AVERAGE HOLDOUT</span><b className={matrixReturn != null && matrixReturn >= 0 ? "metric-positive" : "metric-negative"}>{matrixReturn == null ? "—" : pct(matrixReturn)}</b></div><div><span>AVERAGE DRAWDOWN</span><b className="metric-negative">{matrixDrawdown == null ? "—" : `-${matrixDrawdown.toFixed(2)}%`}</b></div><div><span>AVERAGE WIN RATE</span><b>{matrixWinRate == null ? "—" : `${matrixWinRate.toFixed(0)}%`}</b></div></div> : null}<div className="strategy-history-table"><div className="strategy-history-row strategy-history-labels"><span>Market</span><span>Holdout</span><span>Max drawdown</span><span>Trades / win</span></div>{matrix.map((item) => <div className="strategy-history-row" key={item.id}><span><b>{item.assetName}</b><small>{item.symbol} · {item.interval}</small></span><b className={item.test.totalReturnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(item.test.totalReturnPct)}</b><span className="metric-negative">-{item.test.maxDrawdownPct.toFixed(2)}%</span><small>{item.test.trades} / {item.test.winRatePct == null ? "—" : `${item.test.winRatePct.toFixed(0)}%`}</small></div>)}</div><p className="strategy-history-note matrix-note">These are independent one-market replays, not a rotation portfolio. Basket averages and leader selection appear only when every training period ends before an identical holdout candle series.{marketCategory === "USDT-FUTURES" ? <>{" "}{matrix.every((item) => item.parameters.experimentManifest?.schemaVersion === 4) ? "Perpetual results shown apply captured contract terms, public taker fees, 1× isolated margin, and a modeled mark-low liquidation close. Funding uses sampled historical mark closes, not exact settlement ticks." : matrix.some((item) => item.parameters.experimentManifest?.schemaVersion === 4) ? "Perpetual results shown mix model versions. Inspect each run before comparing contract, margin, liquidation, or funding assumptions." : "These perpetual results do not show the v4 contract, margin, and liquidation model. Inspect each run for its funding assumptions."}</> : null}</p></section> : null}
    {latestSaved ? <section className="strategy-history"><div className="section-heading"><div><div className="eyebrow small-eyebrow">PRIVATE RUN LOG</div><h2>Recent replays</h2></div><span className="strategy-history-note">{initialRuns.length} latest saved</span></div><div className="strategy-history-table"><div className="strategy-history-row strategy-history-labels"><span>Market</span><span>Holdout</span><span>Return vs hold</span><span>Ran</span></div>{initialRuns.slice(0, visibleRuns).map((item) => <Link className="strategy-history-row strategy-history-row-link" href={`/strategies/runs/${encodeURIComponent(item.id)}`} key={item.id} aria-label={`Open saved replay ${item.symbol}, ${item.interval}`}><span><b>{item.symbol}</b><small>{item.interval} · {ALPHA_STRATEGIES[item.strategy_key as StrategyKey]?.label ?? item.strategy_key}</small></span><b className={item.test_metrics.totalReturnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(item.test_metrics.totalReturnPct)}</b><span>{pct(item.test_metrics.buyAndHoldReturnPct)}</span><small>{date(item.created_at)}</small></Link>)}</div>{initialRuns.length>5?<button type="button" className="history-more-button" onClick={()=>setVisibleRuns(count=>count>=initialRuns.length?5:Math.min(count+5,initialRuns.length))}>{visibleRuns>=initialRuns.length?"Show the latest 5":"Show 5 more replays"}<span>{Math.min(visibleRuns,initialRuns.length)} of {initialRuns.length}</span></button>:null}<p className="strategy-history-link"><Link href="/markets">Choose from the live Bitget market map <span>↗</span></Link></p></section> : null}
  </>;
}
