import Link from "next/link";
import { notFound } from "next/navigation";
import { parseBacktestReferenceBaselines } from "@/lib/backtest";
import { summarizeBacktestTradeDistribution } from "@/lib/backtest-outcomes";
import { createClient } from "@/lib/supabase/server";
import BacktestOutcomeSummary from "@/app/ui/backtest-outcome-summary";
import "./strategy-replay.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Public strategy replay · Tidelight", description: "A reproducible Tidelight historical strategy simulation with archived candles and assumptions.", robots: { index: false, follow: false } };

type Metrics = { totalReturnPct: number; buyAndHoldReturnPct: number; maxDrawdownPct: number; sharpeRatio: number | null; sortinoRatio: number | null; trades: number; winRatePct: number | null; exposurePct?: number | null; grossTurnoverPct?: number | null; endingEquity: number; candles: number; tradeLog?: Array<{ entryTime: number; exitTime: number; entryPrice: number; exitPrice: number; returnPct: number }>; equityCurve: Array<{ timestamp: number; equity: number }> };
type Replay = { schemaVersion: number; run: { id: string; symbol: string; interval: string; strategyKey: string; parameters: Record<string, unknown>; dataStart: string; dataEnd: string; candleCount: number; candleHash: string; createdAt: string }; experimentManifest?: { engine: { version: string; sourceRevision: string | null }; dataset: { fingerprint: { algorithm: string; encoding: string; value: string }; rowCount: number; capturedAt: number; providerTimestamp: number | null }; split: { trainStart: number; trainEnd: number; holdoutStart: number; holdoutEnd: number; splitIndex: number }; execution: { initialEquity: number; feeBpsPerSide: number; slippageBpsPerSide: number; positionModel: string; leverage: number; funding: string }; integrity: { manifestDigest: string } } | null; asset: { name: string; kind: string }; train: Metrics; holdout: Metrics; candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume?: number }>; notice: string };
const pct = (n: number | null) => n == null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
const plainPct = (n: number | null | undefined) => n == null ? "—" : `${n.toFixed(2)}%`;
const ratio = (n: number | null) => n == null ? "—" : n.toFixed(2);
function curvePath(points: Metrics["equityCurve"]) {
  if (points.length < 2) return "";
  const low = Math.min(...points.map(p => p.equity)); const high = Math.max(...points.map(p => p.equity)); const range = high - low || 1;
  return points.map((p, i) => `${i ? "L" : "M"}${(i / (points.length - 1)) * 1000},${12 + ((high - p.equity) / range) * 118}`).join(" ");
}
export default async function StrategyReplayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) notFound();
  const db = await createClient();
  const { data, error } = await db.from("public_strategy_replays").select("payload,created_at,expires_at").eq("public_id", token).is("revoked_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error || !data) notFound();
  const replay = data.payload as Replay;
  if (!replay || replay.schemaVersion !== 1 || !replay.run || !Array.isArray(replay.candles) || !replay.holdout) notFound();
  const path = curvePath(replay.holdout.equityCurve ?? []);
  const referenceBaselines = parseBacktestReferenceBaselines(replay.run.parameters.benchmarks);
  const tradeOutcomeDistribution = summarizeBacktestTradeDistribution(replay.holdout.tradeLog);
  return <main className="strategy-replay-page"><header><Link href="/judge">← TIDELIGHT / JUDGE MODE</Link><span>PUBLIC STRATEGY EVIDENCE · EXPIRES {new Date(data.expires_at).toLocaleDateString()}</span></header><section className="strategy-replay-hero"><span>REPRODUCIBLE STRATEGY REPLAY · {token.slice(0, 8).toUpperCase()}</span><h1>{replay.asset.name}<br/><em>{replay.run.symbol}</em></h1><p>{replay.notice}</p><div className="strategy-replay-meta"><span>Rule <b>{String(replay.run.parameters.strategyLabel ?? replay.run.strategyKey)}</b></span><span>Interval <b>{replay.run.interval}</b></span><span>Market <b>{replay.asset.kind}</b></span><span>Archived candles <b>{replay.candles.length}</b></span><span>Data window <b>{new Date(replay.run.dataStart).toLocaleDateString()} – {new Date(replay.run.dataEnd).toLocaleDateString()}</b></span></div><a href={`/api/strategy-replays/${token}`}>Download full replay JSON ↗</a></section><section className="strategy-replay-section">
  <span>OUT-OF-SAMPLE · AFTER COSTS</span>
  <h2>Holdout result</h2>
  <div className="strategy-replay-metrics">
    <article><small>Strategy return</small><b>{pct(replay.holdout.totalReturnPct)}</b></article>
    <article><small>Buy and hold</small><b>{pct(replay.holdout.buyAndHoldReturnPct)}</b></article>
    <article><small>Maximum drawdown</small><b>{pct(-replay.holdout.maxDrawdownPct)}</b></article>
    <article><small>Trades · win rate</small><b>{replay.holdout.trades} · {pct(replay.holdout.winRatePct)}</b></article>
  </div>
  <div className="strategy-replay-metrics strategy-replay-risk-metrics" role="group" aria-label="Holdout risk and trading activity">
    <article><small>Sharpe ratio · annualized</small><b>{ratio(replay.holdout.sharpeRatio)}</b></article>
    <article><small>Sortino ratio · annualized</small><b>{ratio(replay.holdout.sortinoRatio)}</b></article>
    <article><small>Exposure · holdout bars held long</small><b>{plainPct(replay.holdout.exposurePct)}</b></article>
    <article><small>Gross turnover · notional / starting equity</small><b>{plainPct(replay.holdout.grossTurnoverPct)}</b></article>
  </div>
  {replay.holdout.exposurePct == null || replay.holdout.grossTurnoverPct == null ? <p className="strategy-replay-boundary">Activity metrics were not saved with this older public replay.</p> : null}
  {path ? <svg className="strategy-replay-chart" viewBox="0 0 1000 160" role="img" aria-label="Archived holdout equity curve"><line x1="0" x2="1000" y1="138" y2="138"/><path d={`${path} L1000,138 L0,138 Z`} className="fill"/><path d={path} className="line"/></svg> : <p>Equity curve is unavailable for this archived run.</p>}
</section>
<section className="strategy-replay-section">
  <span>REFERENCE BASELINES · SAME HOLDOUT CLOSES</span>
  <h2>Against cash and fixed allocation.</h2>
  {referenceBaselines ? <div className="strategy-replay-metrics strategy-replay-reference-grid" role="group" aria-label="Cash and fixed-allocation benchmarks">
    <article><small>Cash · flat</small><b>{pct(referenceBaselines.cash.returnPct)}</b><small>Max drawdown {pct(-referenceBaselines.cash.maxDrawdownPct)} · no trading costs</small></article>
    <article><small>50% long / cash · fixed starting allocation</small><b>{pct(referenceBaselines.fixedExposure.returnPct)}</b><small>Max drawdown {pct(-referenceBaselines.fixedExposure.maxDrawdownPct)} · gross turnover {plainPct(referenceBaselines.fixedExposure.grossTurnoverPct)}</small></article>
  </div> : <p className="strategy-replay-boundary">Cash and fixed-allocation comparisons were not saved with this older public replay.</p>}
  <p className="strategy-replay-boundary">The fixed-allocation baseline allocates half of starting equity to a long position at the first holdout close and exits at the last close, with the configured fee and slippage charged on both sides.</p>
</section><BacktestOutcomeSummary distribution={tradeOutcomeDistribution} /><section className="strategy-replay-section"><span>REPRODUCIBILITY</span><h2>Recreate the evidence.</h2><div className="strategy-replay-meta"><span>Archived data SHA-256 <b>{replay.run.candleHash}</b></span><span>Train return <b>{pct(replay.train.totalReturnPct)}</b></span><span>Train baseline <b>{pct(replay.train.buyAndHoldReturnPct)}</b></span><span>Archived candle rows <b>{replay.candles.length} / {replay.run.candleCount}</b></span></div>{replay.experimentManifest ? <div className="strategy-replay-meta" aria-label="Experiment manifest"><span>Engine version <b>{replay.experimentManifest.engine.version}</b></span><span>Source revision <b>{replay.experimentManifest.engine.sourceRevision ?? "Not captured"}</b></span><span>Dataset fingerprint · SHA-256 <b>{replay.experimentManifest.dataset.fingerprint.value}</b></span><span>Cost assumptions · per side <b>{replay.experimentManifest.execution.feeBpsPerSide} bps fee · {replay.experimentManifest.execution.slippageBpsPerSide} bps slippage</b></span><span>Market model <b>{replay.experimentManifest.execution.positionModel} · {replay.experimentManifest.execution.leverage}× · funding {replay.experimentManifest.execution.funding}</b></span><span>Data captured <b>{new Date(replay.experimentManifest.dataset.capturedAt).toISOString()}</b></span><span>Manifest SHA-256 <b>{replay.experimentManifest.integrity?.manifestDigest ?? "Unavailable"}</b></span></div> : <p className="strategy-replay-boundary">This archived run predates versioned experiment manifests. Its historical rule and candle hash are shown above; engine revision and normalized execution assumptions were not captured.</p>}<div className="strategy-replay-trades"><h3>Holdout trades</h3>{replay.holdout.tradeLog?.length ? replay.holdout.tradeLog.map((trade,index)=><div key={`${trade.entryTime}-${index}`}><span>{new Date(trade.entryTime).toLocaleString()}</span><span>${trade.entryPrice.toFixed(4)} → ${trade.exitPrice.toFixed(4)}</span><b>{pct(trade.returnPct)}</b></div>) : <p>No closed trades in this holdout window.</p>}</div><p className="strategy-replay-boundary">Historical simulation only. Costs are estimates. Reality spot runs use tokenized stock prices; US stock perpetual runs are price-only and exclude leverage, funding, margin, and liquidation. No live orders were placed. A profitable historical result does not establish future performance.</p></section><footer>Published {new Date(data.created_at).toLocaleString()} · <Link href="/strategies">Open Strategy Lab →</Link></footer></main>;
}
