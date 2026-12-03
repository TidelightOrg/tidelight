import Link from "next/link";
import { notFound } from "next/navigation";
import { parseBacktestReferenceBaselines } from "@/lib/backtest";
import type { BacktestFundingIntervalHours, BacktestFundingSettlement } from "@/lib/backtest-funding";
import { backtestManifestMatchesRun, verifyBacktestExperimentManifest, type BacktestExperimentManifest } from "@/lib/backtest-manifest";
import { backtestExchangeExecutionFromManifest, reproduceBacktestMetrics, reproduceBacktestReferenceBaselines, reproduceBacktestSupplementaryEvidence, reproduceBacktestVariantLedger } from "@/lib/backtest-replay-verification";
import { summarizeBacktestTradeDistribution } from "@/lib/backtest-outcomes";
import type { BitgetHistoricalMarkCandle, MarketCandle } from "@/lib/bitget-market";
import { createClient } from "@/lib/supabase/server";
import BacktestOutcomeSummary from "@/app/ui/backtest-outcome-summary";
import BacktestArchivedEvidence from "@/app/ui/backtest-archived-evidence";
import BacktestCandleSpacing from "@/app/ui/backtest-candle-spacing";
import BacktestReferenceBaselineStatus from "@/app/ui/backtest-reference-baseline-status";
import BacktestVariantLedger from "@/app/ui/backtest-variant-ledger";
import "./strategy-replay.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Public strategy replay · Tidelight", description: "A reproducible Tidelight historical strategy simulation with archived candles and assumptions.", robots: { index: false, follow: false } };

type Metrics = { totalReturnPct: number; buyAndHoldReturnPct: number; maxDrawdownPct: number; sharpeRatio: number | null; sortinoRatio: number | null; trades: number; winRatePct: number | null; exposurePct?: number | null; grossTurnoverPct?: number | null; fundingCost?: number | null; exchangeFees?: number; modelledSlippageCost?: number; liquidationCount?: number; rejectedEntryCount?: number; endingEquity: number; candles: number; tradeLog?: Array<{ entryTime: number; exitTime: number; entryPrice: number; exitPrice: number; returnPct: number; quantity?: number; exitReason?: string }>; equityCurve: Array<{ timestamp: number; equity: number }> };
type Replay = { schemaVersion: number; run: { id: string; symbol: string; interval: string; strategyKey: string; parameters: Record<string, unknown>; dataStart: string; dataEnd: string; candleCount: number; candleHash: string; createdAt: string }; experimentManifest?: BacktestExperimentManifest | null; asset: { name: string; kind: string }; train: Metrics; holdout: Metrics; candles: MarketCandle[]; notice: string };
const pct = (n: number | null) => n == null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
const plainPct = (n: number | null | undefined) => n == null ? "—" : `${n.toFixed(2)}%`;
const ratio = (n: number | null) => n == null ? "—" : n.toFixed(2);
function curvePath(points: Metrics["equityCurve"]) {
  if (points.length < 2) return "";
  const low = Math.min(...points.map(p => p.equity)); const high = Math.max(...points.map(p => p.equity)); const range = high - low || 1;
  return points.map((p, i) => `${i ? "L" : "M"}${(i / (points.length - 1)) * 1000},${12 + ((high - p.equity) / range) * 118}`).join(" ");
}
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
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
  const candidateManifest = replay.experimentManifest;
  const replayParameters = object(replay.run.parameters);
  const fundingSettlements = Array.isArray(replayParameters.fundingSettlements) ? replayParameters.fundingSettlements as BacktestFundingSettlement[] : undefined;
  const riskMarkCandles = Array.isArray(replayParameters.riskMarkCandles) ? replayParameters.riskMarkCandles as BitgetHistoricalMarkCandle[] : undefined;
  const fundingIntervalHours = replayParameters.fundingIntervalHours === 4 || replayParameters.fundingIntervalHours === 8 ? replayParameters.fundingIntervalHours as BacktestFundingIntervalHours : undefined;
  const manifest = candidateManifest
    && verifyBacktestExperimentManifest(candidateManifest, replay.candles, fundingSettlements, riskMarkCandles)
    && backtestManifestMatchesRun({
      symbol: replay.run.symbol,
      interval: replay.run.interval,
      strategy_key: replay.run.strategyKey,
      data_start: replay.run.dataStart,
      data_end: replay.run.dataEnd,
      candle_count: replay.run.candleCount,
    }, replayParameters, candidateManifest)
    && candidateManifest.instrument.assetName === replay.asset.name
    && candidateManifest.instrument.assetKind === replay.asset.kind
    ? candidateManifest
    : null;
  const exchangeExecution = backtestExchangeExecutionFromManifest(manifest, riskMarkCandles);
  const metricsReproduced = manifest ? reproduceBacktestMetrics({
    engineVersion: manifest.engine.version,
    symbol: replay.run.symbol,
    interval: replay.run.interval,
    strategyKey: replay.run.strategyKey,
    candles: replay.candles,
    capturedAt: manifest.dataset.capturedAt,
    trainMetrics: replay.train,
    holdoutMetrics: replay.holdout,
    fundingSettlements,
    fundingIntervalHours,
    exchangeExecution,
  }) : null;
  const variantLedgerReproduced = manifest ? reproduceBacktestVariantLedger({
    engineVersion: manifest.engine.version,
    symbol: replay.run.symbol,
    interval: replay.run.interval,
    selectedStrategyKey: replay.run.strategyKey,
    candles: replay.candles,
    capturedAt: manifest.dataset.capturedAt,
    ledger: replayParameters.variantLedger,
    fundingSettlements,
    fundingIntervalHours,
    exchangeExecution,
  }) : null;
  const referenceBaselinesReproduced = manifest ? reproduceBacktestReferenceBaselines({
    engineVersion: manifest.engine.version,
    symbol: replay.run.symbol,
    interval: replay.run.interval,
    strategyKey: replay.run.strategyKey,
    candles: replay.candles,
    capturedAt: manifest.dataset.capturedAt,
    baselines: replayParameters.benchmarks,
    fundingSettlements,
    fundingIntervalHours,
    exchangeExecution,
  }) : null;
  const savedBenchmarks = object(replayParameters.benchmarks);
  const archivedEvidence = {
    walkForward: replayParameters.walkForward,
    costSensitivity: replayParameters.costSensitivity,
    momentum: savedBenchmarks.momentum,
    randomEntry: savedBenchmarks.randomEntry,
  };
  const archivedEvidenceReproduced = manifest ? reproduceBacktestSupplementaryEvidence({
    engineVersion: manifest.engine.version,
    symbol: replay.run.symbol,
    interval: replay.run.interval,
    strategyKey: replay.run.strategyKey,
    candles: replay.candles,
    capturedAt: manifest.dataset.capturedAt,
    ...archivedEvidence,
    fundingSettlements,
    fundingIntervalHours,
    exchangeExecution,
  }) : { walkForward: null, costSensitivity: null, momentum: null, randomEntry: null };
  const reproducibilityLabel = !manifest ? "ARCHIVE UNVERIFIED" : metricsReproduced === true ? "ARCHIVE AND METRICS REPRODUCED" : metricsReproduced === false ? "ARCHIVE VERIFIED · METRIC MISMATCH" : "ARCHIVE VERIFIED · REPRODUCTION UNAVAILABLE";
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
    {manifest?.schemaVersion === 4 ? <><article><small>Captured exchange fees</small><b>${(replay.holdout.exchangeFees ?? 0).toFixed(2)}</b></article><article><small>Tick and modeled slippage</small><b>${(replay.holdout.modelledSlippageCost ?? 0).toFixed(2)}</b></article><article><small>Liquidations · rejected entries</small><b>{replay.holdout.liquidationCount ?? 0} · {replay.holdout.rejectedEntryCount ?? 0}</b></article></> : null}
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
  </div> : <p className="strategy-replay-boundary">{replayParameters.benchmarks == null ? "Cash and fixed-allocation comparisons were not saved with this older public replay." : "Stored reference baselines are incomplete or invalid."}</p>}
  <BacktestReferenceBaselineStatus value={replayParameters.benchmarks} verification={referenceBaselinesReproduced} className="strategy-replay-boundary" />
  <p className="strategy-replay-boundary">The fixed-allocation baseline allocates half of starting equity to a long position at the first holdout {manifest?.schemaVersion === 4 ? "open" : "close"} and exits at the last close, with the saved fee and slippage model applied on both sides.</p>
</section>
<BacktestOutcomeSummary distribution={tradeOutcomeDistribution} />
<BacktestVariantLedger value={replayParameters.variantLedger} verification={variantLedgerReproduced} />
<BacktestArchivedEvidence value={archivedEvidence} verification={archivedEvidenceReproduced} className="strategy-replay-section" />
{manifest ? <BacktestCandleSpacing candles={replay.candles} interval={manifest.instrument.interval} className="strategy-replay-section" /> : null}
<section className="strategy-replay-section">
  <span>REPRODUCIBILITY · {reproducibilityLabel}</span>
  <h2>Recreate the evidence.</h2>
  <div className="strategy-replay-meta"><span>Archived data SHA-256 <b>{replay.run.candleHash}</b></span><span>Train return <b>{pct(replay.train.totalReturnPct)}</b></span><span>Train baseline <b>{pct(replay.train.buyAndHoldReturnPct)}</b></span><span>Archived candle rows <b>{replay.candles.length} / {replay.run.candleCount}</b></span></div>
  {manifest ? <div className="strategy-replay-meta" aria-label="Experiment manifest"><span>Engine version <b>{manifest.engine.version}</b></span><span>Source revision <b>{manifest.engine.sourceRevision ?? "Not captured"}</b></span><span>Dataset fingerprint · SHA-256 <b>{manifest.dataset.fingerprint.value}</b></span><span>Cost assumptions · per side <b>{manifest.execution.feeBpsPerSide} bps fee · {manifest.execution.slippageBpsPerSide} bps slippage</b></span><span>Market model <b>{manifest.execution.positionModel} · {manifest.execution.leverage}× · funding {manifest.execution.funding}</b></span>{manifest.dataset.funding ? <span>Funding archive <b>{manifest.dataset.funding.rowCount} settlements · {manifest.dataset.funding.settlementIntervalHours}-hour schedule · received {new Date(manifest.dataset.funding.receivedAt).toISOString()} · {manifest.dataset.markPrices ? "historical 4-hour mark-candle close" : "4-hour candle-close proxy"} · SHA-256 {manifest.dataset.funding.fingerprint.value}</b></span> : null}{manifest.dataset.markPrices ? <span>Mark archive <b>{manifest.dataset.markPrices.rowCount} closes · {new Date(manifest.dataset.markPrices.receivedAt).toISOString()} · SHA-256 {manifest.dataset.markPrices.fingerprint.value}</b></span> : null}{manifest.dataset.riskMarkCandles ? <span>Risk mark archive <b>{manifest.dataset.riskMarkCandles.rowCount} historical 4-hour OHLC candles · received {new Date(manifest.dataset.riskMarkCandles.receivedAt).toISOString()} · SHA-256 {manifest.dataset.riskMarkCandles.fingerprint.value}</b></span> : null}{manifest.dataset.positionTiers ? <span>Maintenance tiers <b>{manifest.dataset.positionTiers.rowCount} tiers captured {new Date(manifest.dataset.positionTiers.receivedAt).toISOString()} · SHA-256 {manifest.dataset.positionTiers.fingerprint.value}</b></span> : null}{manifest.dataset.contractSpecification ? <span>Contract snapshot <b>{manifest.dataset.contractSpecification.specification.sizeMultiplier} {manifest.dataset.contractSpecification.specification.baseCoin} quantity increment · {manifest.dataset.contractSpecification.specification.priceEndStep} × 10⁻{manifest.dataset.contractSpecification.specification.pricePlace} price increment · captured {new Date(manifest.dataset.contractSpecification.receivedAt).toISOString()} · SHA-256 {manifest.dataset.contractSpecification.fingerprint.value}</b></span> : null}<span>Data captured <b>{new Date(manifest.dataset.capturedAt).toISOString()}</b></span><span>Manifest SHA-256 <b>{manifest.integrity.manifestDigest}</b></span></div> : replay.experimentManifest ? <p className="strategy-replay-boundary" role="alert">The archived candles or experiment manifest failed integrity checks. Stored metrics remain visible for inspection, but this replay is unverified.</p> : <p className="strategy-replay-boundary">This archived run predates versioned experiment manifests. Its historical rule and candle hash are shown above; engine revision and normalized execution assumptions were not captured.</p>}
  {metricsReproduced === true ? <p className="strategy-replay-boundary" role="status">The archived candles and manifest verify, and the saved training and holdout metrics match a fresh calculation with this engine. This confirms internal consistency; it does not prove the original data provider or strategy result was truthful.</p> : metricsReproduced === false ? <p className="strategy-replay-boundary" role="alert">The archived candles verify, but the current calculation does not match the saved metrics. The stored values are shown as captured.</p> : manifest ? <p className="strategy-replay-boundary" role="status">The archive and manifest verify, but this app cannot reproduce the recorded engine or strategy version. Saved metrics remain shown as captured.</p> : null}
  <div className="strategy-replay-trades"><h3>Holdout trades</h3>{replay.holdout.tradeLog?.length ? replay.holdout.tradeLog.map((trade,index)=><div key={`${trade.entryTime}-${index}`}><span>{new Date(trade.entryTime).toLocaleString()}</span><span>${trade.entryPrice.toFixed(4)} → ${trade.exitPrice.toFixed(4)}</span><b>{pct(trade.returnPct)}</b></div>) : <p>No closed trades in this holdout window.</p>}</div>
  <p className="strategy-replay-boundary">Historical simulation only. {manifest?.schemaVersion === 4 ? "V4 applies the captured public instrument taker-fee reference, contract quantity step and market-order cap, adverse tick rounding, 1× isolated collateral, funding, and the captured position-tier maintenance rate. It checks liquidation using each 4H mark-candle low and models the exit at that low plus configured slippage and taker fee. The tier schedule is a current snapshot applied to the historical window. User fee discounts, intrabar price paths, partial liquidation, insurance-fund/ADL, liquidity and fill gaps, historical contract-term changes, and issuer actions are not modeled; this is not exchange account P&L." : manifest?.execution.funding === "historical_settlements_included" ? manifest.dataset.markPrices ? `Perpetual funding uses Bitget's captured ${manifest.dataset.funding?.settlementIntervalHours}-hour schedule and the preceding 4-hour historical mark-candle close at each settlement. This sampled mark is not the exact settlement tick. The contract fields are captured for reproducibility; quantity rounding, exchange fee rates, margin, and liquidation are not applied.` : `Perpetual funding uses Bitget's captured ${manifest.dataset.funding?.settlementIntervalHours}-hour schedule with a 4-hour candle-close proxy; margin and liquidation are excluded.` : "Only an intact versioned manifest certifies historical funding treatment; older perpetual replays exclude funding or have incomplete assumptions."} No live orders were placed. A profitable historical result does not establish future performance.</p>
</section>
<footer>Published {new Date(data.created_at).toLocaleString()} · <Link href="/strategies">Open Strategy Lab →</Link></footer></main>;
}
