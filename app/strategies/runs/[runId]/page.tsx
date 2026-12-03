import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ALPHA_STRATEGIES, parseBacktestReferenceBaselines, type BacktestMetrics, type StrategyKey } from "@/lib/backtest";
import { summarizeBacktestTradeDistribution } from "@/lib/backtest-outcomes";
import type { BacktestFundingIntervalHours, BacktestFundingSettlement } from "@/lib/backtest-funding";
import { backtestManifestMatchesRun, verifyBacktestExperimentManifest, verifyBacktestMarketObservation } from "@/lib/backtest-manifest";
import { backtestExchangeExecutionFromManifest, reproduceBacktestMetrics, reproduceBacktestReferenceBaselines, reproduceBacktestSupplementaryEvidence, reproduceBacktestVariantLedger } from "@/lib/backtest-replay-verification";
import BacktestOutcomeSummary from "@/app/ui/backtest-outcome-summary";
import BacktestArchivedEvidence from "@/app/ui/backtest-archived-evidence";
import BacktestCandleSpacing from "@/app/ui/backtest-candle-spacing";
import BacktestReferenceBaselineStatus from "@/app/ui/backtest-reference-baseline-status";
import BacktestVariantLedger from "@/app/ui/backtest-variant-ledger";
import { createClient } from "@/lib/supabase/server";
import { getServerAuthState } from "@/lib/supabase/auth-user";
import type { BitgetHistoricalMarkCandle, MarketCandle } from "@/lib/bitget-market";
import "./saved-run.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Saved strategy replay · Tidelight", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type MetricSummary = Pick<BacktestMetrics, "totalReturnPct" | "buyAndHoldReturnPct" | "maxDrawdownPct" | "trades" | "winRatePct" | "endingEquity" | "equityCurve" | "sharpeRatio" | "sortinoRatio"> & { exposurePct: number | null; grossTurnoverPct: number | null; exchangeFees: number | null; modelledSlippageCost: number | null; liquidationCount: number | null; rejectedEntryCount: number | null };

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function metricSummary(value: unknown): MetricSummary | null {
  const metric = object(value);
  const equityCurve = Array.isArray(metric.equityCurve) ? metric.equityCurve.slice(-1000).filter((point) => {
    const row = object(point);
    return Number.isSafeInteger(row.timestamp) && typeof row.equity === "number" && Number.isFinite(row.equity);
  }).map(point => ({ timestamp: Number((point as Record<string, unknown>).timestamp), equity: Number((point as Record<string, unknown>).equity) })) : [];
  const required = [metric.totalReturnPct, metric.buyAndHoldReturnPct, metric.maxDrawdownPct, metric.trades, metric.endingEquity];
  if (required.some(value => typeof value !== "number" || !Number.isFinite(value)) || !Number.isSafeInteger(metric.trades) || (metric.trades as number) < 0) return null;
  const optionalNumber = (key: string) => typeof metric[key] === "number" && Number.isFinite(metric[key]) ? metric[key] as number : null;
  return {
    totalReturnPct: metric.totalReturnPct as number,
    buyAndHoldReturnPct: metric.buyAndHoldReturnPct as number,
    maxDrawdownPct: metric.maxDrawdownPct as number,
    trades: metric.trades as number,
    winRatePct: typeof metric.winRatePct === "number" && Number.isFinite(metric.winRatePct) ? metric.winRatePct : null,
    sharpeRatio: optionalNumber("sharpeRatio"),
    sortinoRatio: optionalNumber("sortinoRatio"),
    exposurePct: optionalNumber("exposurePct"),
    grossTurnoverPct: optionalNumber("grossTurnoverPct"),
    exchangeFees: optionalNumber("exchangeFees"),
    modelledSlippageCost: optionalNumber("modelledSlippageCost"),
    liquidationCount: Number.isSafeInteger(metric.liquidationCount) ? metric.liquidationCount as number : null,
    rejectedEntryCount: Number.isSafeInteger(metric.rejectedEntryCount) ? metric.rejectedEntryCount as number : null,
    endingEquity: metric.endingEquity as number,
    equityCurve,
  };
}

function when(value: string | number) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : `${date.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC`;
}

function pct(value: number | null) {
  return value === null ? "—" : `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function plainPct(value: number | null) {
  return value === null ? "—" : `${value.toFixed(2)}%`;
}

function ratio(value: number | null) {
  return value === null ? "—" : value.toFixed(2);
}

function curvePath(points: MetricSummary["equityCurve"]) {
  if (points.length < 2) return "";
  const stride = Math.max(1, Math.ceil(points.length / 120));
  const sampled = points.filter((_, index) => index === 0 || index === points.length - 1 || index % stride === 0);
  const low = Math.min(...sampled.map(point => point.equity));
  const high = Math.max(...sampled.map(point => point.equity));
  const range = high - low || 1;
  return sampled.map((point, index) => `${index ? "L" : "M"}${(index / (sampled.length - 1)) * 1000},${12 + ((high - point.equity) / range) * 118}`).join(" ");
}

export default async function SavedStrategyRunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (!UUID.test(runId)) notFound();
  const auth = await getServerAuthState();
  if (auth.errorCode) return <main className="saved-strategy-replay"><h1>Saved replay</h1><p role="alert">Sign-in could not be verified.</p></main>;
  if (!auth.user) redirect(`/login?next=${encodeURIComponent(`/strategies/runs/${runId}`)}`);

  const db = await createClient();
  const { data, error } = await db.from("strategy_backtest_runs").select("id,symbol,interval,strategy_key,parameters,train_metrics,test_metrics,data_start,data_end,candle_count,candles,created_at").eq("id", runId).eq("user_id", auth.user.id).maybeSingle();
  if (error || !data) notFound();

  const row = data as Record<string, unknown>;
  const parameters = object(row.parameters);
  const candles = Array.isArray(row.candles) ? row.candles as MarketCandle[] : [];
  const rawManifest = parameters.experimentManifest;
  const fundingSettlements = Array.isArray(parameters.fundingSettlements) ? parameters.fundingSettlements as BacktestFundingSettlement[] : undefined;
  const riskMarkCandles = Array.isArray(parameters.riskMarkCandles) ? parameters.riskMarkCandles as BitgetHistoricalMarkCandle[] : undefined;
  const fundingIntervalHours = parameters.fundingIntervalHours === 4 || parameters.fundingIntervalHours === 8 ? parameters.fundingIntervalHours as BacktestFundingIntervalHours : undefined;
  const manifestValid = verifyBacktestExperimentManifest(rawManifest, candles, fundingSettlements, riskMarkCandles);
  const manifest = manifestValid && backtestManifestMatchesRun(row, parameters, rawManifest) ? rawManifest : null;
  const exchangeExecution = backtestExchangeExecutionFromManifest(manifest, riskMarkCandles);
  const referenceBaselines = parseBacktestReferenceBaselines(parameters.benchmarks);
  const marketObservation = verifyBacktestMarketObservation(parameters.marketObservation, parameters.marketObservationDigest, candles) ? parameters.marketObservation : null;
  const train = metricSummary(row.train_metrics);
  const holdout = metricSummary(row.test_metrics);
  const tradeOutcomeDistribution = summarizeBacktestTradeDistribution(object(row.test_metrics).tradeLog);
  if (!train || !holdout || typeof row.symbol !== "string" || typeof row.interval !== "string" || typeof row.strategy_key !== "string") notFound();

  const metricsReproduced = manifest ? reproduceBacktestMetrics({
    engineVersion: manifest.engine.version,
    symbol: row.symbol,
    interval: row.interval,
    strategyKey: row.strategy_key,
    candles,
    capturedAt: manifest.dataset.capturedAt,
    trainMetrics: row.train_metrics,
    holdoutMetrics: row.test_metrics,
    fundingSettlements,
    fundingIntervalHours,
    exchangeExecution,
  }) : null;
  const variantLedgerReproduced = manifest ? reproduceBacktestVariantLedger({
    engineVersion: manifest.engine.version,
    symbol: row.symbol,
    interval: row.interval,
    selectedStrategyKey: row.strategy_key,
    candles,
    capturedAt: manifest.dataset.capturedAt,
    ledger: parameters.variantLedger,
    fundingSettlements,
    fundingIntervalHours,
    exchangeExecution,
  }) : null;
  const referenceBaselinesReproduced = manifest ? reproduceBacktestReferenceBaselines({
    engineVersion: manifest.engine.version,
    symbol: row.symbol,
    interval: row.interval,
    strategyKey: row.strategy_key,
    candles,
    capturedAt: manifest.dataset.capturedAt,
    baselines: parameters.benchmarks,
    fundingSettlements,
    fundingIntervalHours,
    exchangeExecution,
  }) : null;
  const savedBenchmarks = object(parameters.benchmarks);
  const archivedEvidence = {
    walkForward: parameters.walkForward,
    costSensitivity: parameters.costSensitivity,
    momentum: savedBenchmarks.momentum,
    randomEntry: savedBenchmarks.randomEntry,
  };
  const archivedEvidenceReproduced = manifest ? reproduceBacktestSupplementaryEvidence({
    engineVersion: manifest.engine.version,
    symbol: row.symbol,
    interval: row.interval,
    strategyKey: row.strategy_key,
    candles,
    capturedAt: manifest.dataset.capturedAt,
    ...archivedEvidence,
    fundingSettlements,
    fundingIntervalHours,
    exchangeExecution,
  }) : { walkForward: null, costSensitivity: null, momentum: null, randomEntry: null };

  const researchRunId = typeof parameters.researchRunId === "string" && UUID.test(parameters.researchRunId) ? parameters.researchRunId : null;
  const assetName = typeof parameters.assetName === "string" ? parameters.assetName.slice(0, 160) : row.symbol;
  const assetKind = typeof parameters.assetKind === "string" ? parameters.assetKind.slice(0, 48) : "Unspecified instrument";
  const strategyLabel = ALPHA_STRATEGIES[row.strategy_key as StrategyKey]?.label ?? row.strategy_key;
  const path = curvePath(holdout.equityCurve);

  return <main className="saved-strategy-replay">
    <header><Link href="/strategies">← STRATEGY LAB</Link><span>PRIVATE SAVED REPLAY · {String(row.id).slice(0, 8).toUpperCase()}</span></header>
    <section className="saved-strategy-hero"><span>{!manifest ? "ARCHIVED RESULT · ASSUMPTIONS UNVERIFIED" : metricsReproduced === true ? "ARCHIVE AND METRICS REPRODUCED" : metricsReproduced === false ? "ARCHIVE VERIFIED · METRIC MISMATCH" : "ARCHIVE VERIFIED · ENGINE VERSION NOT CURRENT"}</span><h1>{assetName}<br/><em>{String(row.symbol)}</em></h1><p>This view uses only the archived candle set. It does not request new market data.</p>
      <div className="saved-strategy-facts"><span>Rule <b>{strategyLabel}</b></span><span>Interval <b>{String(row.interval)}</b></span><span>Instrument <b>{assetKind}</b></span><span>Archived candles <b>{candles.length} / {String(row.candle_count)}</b></span><span>Data window <b>{when(String(row.data_start))} – {when(String(row.data_end))}</b></span></div>
      {researchRunId ? <Link className="saved-strategy-context" href={`/decisions/${researchRunId}`}>Open linked Decision Record →</Link> : null}
    </section>
    <section className="saved-strategy-section"><span>OUT-OF-SAMPLE · AFTER MODELED COSTS</span><h2>Holdout result</h2><div className="saved-strategy-metrics"><article><small>Strategy return</small><b>{pct(holdout.totalReturnPct)}</b></article><article><small>Buy and hold</small><b>{pct(holdout.buyAndHoldReturnPct)}</b></article><article><small>Maximum drawdown</small><b>{pct(-holdout.maxDrawdownPct)}</b></article><article><small>Trades · win rate</small><b>{holdout.trades} · {pct(holdout.winRatePct)}</b></article></div><div className="saved-strategy-metrics saved-strategy-risk-metrics" role="group" aria-label="Holdout risk and trading activity"><article><small>Sharpe ratio · annualized</small><b>{ratio(holdout.sharpeRatio)}</b></article><article><small>Sortino ratio · annualized</small><b>{ratio(holdout.sortinoRatio)}</b></article><article><small>Exposure · holdout bars held long</small><b>{plainPct(holdout.exposurePct)}</b></article><article><small>Gross turnover · notional / starting equity</small><b>{plainPct(holdout.grossTurnoverPct)}</b></article>{manifest?.schemaVersion === 4 ? <><article><small>Captured exchange fees</small><b>${(holdout.exchangeFees ?? 0).toFixed(2)}</b></article><article><small>Tick and modeled slippage</small><b>${(holdout.modelledSlippageCost ?? 0).toFixed(2)}</b></article><article><small>Liquidations · rejected entries</small><b>{holdout.liquidationCount ?? 0} · {holdout.rejectedEntryCount ?? 0}</b></article></> : null}</div>{holdout.exposurePct === null || holdout.grossTurnoverPct === null ? <p className="saved-strategy-boundary">Activity metrics were not saved with this older run.</p> : null}{path ? <svg viewBox="0 0 1000 160" role="img" aria-label="Saved holdout equity curve"><line x1="0" x2="1000" y1="138" y2="138"/><path d={`${path} L1000,138 L0,138 Z`} className="fill"/><path d={path} className="line"/></svg> : <p>Equity curve unavailable.</p>}</section>
    <section className="saved-strategy-section"><span>REFERENCE BASELINES · SAME HOLDOUT WINDOW</span><h2>Against cash and fixed allocation.</h2>{referenceBaselines ? <div className="saved-strategy-metrics saved-strategy-risk-metrics saved-strategy-reference-grid" role="group" aria-label="Cash and fixed-allocation benchmarks"><article><small>Cash · flat</small><b>{pct(referenceBaselines.cash.returnPct)}</b><small>Max drawdown {pct(-referenceBaselines.cash.maxDrawdownPct)} · no trading costs</small></article><article><small>50% long / cash · fixed starting allocation</small><b>{pct(referenceBaselines.fixedExposure.returnPct)}</b><small>Max drawdown {pct(-referenceBaselines.fixedExposure.maxDrawdownPct)} · gross turnover {plainPct(referenceBaselines.fixedExposure.grossTurnoverPct)}</small></article></div> : <p className="saved-strategy-boundary">{parameters.benchmarks == null ? "Cash and fixed-allocation comparisons were not saved with this older run." : "Stored reference baselines are incomplete or invalid."}</p>}<BacktestReferenceBaselineStatus value={parameters.benchmarks} verification={referenceBaselinesReproduced} className="saved-strategy-boundary" /><p className="saved-strategy-boundary">The fixed-allocation baseline allocates half of starting equity to a long position at the first holdout {manifest?.schemaVersion === 4 ? "open" : "close"} and exits at the last close, with the saved fee and slippage model charged on both sides.</p></section>
    <BacktestOutcomeSummary distribution={tradeOutcomeDistribution} />
    <BacktestVariantLedger value={parameters.variantLedger} verification={variantLedgerReproduced} />
    <BacktestArchivedEvidence value={archivedEvidence} verification={archivedEvidenceReproduced} className="saved-strategy-section" />
    {manifest ? <BacktestCandleSpacing candles={candles} interval={manifest.instrument.interval} className="saved-strategy-section" /> : null}
    <section className="saved-strategy-section"><span>REPRODUCIBILITY</span><h2>Saved assumptions</h2><div className="saved-strategy-facts"><span>Training return <b>{pct(train.totalReturnPct)}</b></span><span>Training baseline <b>{pct(train.buyAndHoldReturnPct)}</b></span><span>Initial equity <b>{manifest ? `$${manifest.execution.initialEquity.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "Unavailable"}</b></span><span>Fee per side <b>{manifest ? `${manifest.execution.feeBpsPerSide} bps` : "Unavailable"}</b></span><span>Slippage per side <b>{manifest ? `${manifest.execution.slippageBpsPerSide} bps` : "Unavailable"}</b></span><span>Funding <b>{manifest?.execution.funding ?? "Unavailable"}</b></span>{manifest?.dataset.funding ? <span>Funding archive <b>{manifest.dataset.funding.rowCount} settlements · {manifest.dataset.funding.settlementIntervalHours}-hour schedule · {manifest.dataset.markPrices ? "historical 4-hour mark-candle close" : "4-hour candle-close proxy"} · SHA-256 {manifest.dataset.funding.fingerprint.value}</b></span> : null}{manifest?.dataset.markPrices ? <span>Mark-price archive <b>{manifest.dataset.markPrices.rowCount} settlement-aligned closes · {when(manifest.dataset.markPrices.receivedAt)} · SHA-256 {manifest.dataset.markPrices.fingerprint.value}</b></span> : null}{manifest?.dataset.riskMarkCandles ? <span>Risk mark archive <b>{manifest.dataset.riskMarkCandles.rowCount} historical 4-hour OHLC candles · SHA-256 {manifest.dataset.riskMarkCandles.fingerprint.value}</b></span> : null}{manifest?.dataset.positionTiers ? <span>Maintenance tiers <b>{manifest.dataset.positionTiers.rowCount} captured at {when(manifest.dataset.positionTiers.receivedAt)} · SHA-256 {manifest.dataset.positionTiers.fingerprint.value}</b></span> : null}{manifest?.dataset.contractSpecification ? <span>Contract specification <b>{manifest.dataset.contractSpecification.specification.sizeMultiplier} {manifest.dataset.contractSpecification.specification.baseCoin} quantity increment · {manifest.dataset.contractSpecification.specification.priceEndStep} × 10⁻{manifest.dataset.contractSpecification.specification.pricePlace} price increment · received {when(manifest.dataset.contractSpecification.receivedAt)} · SHA-256 {manifest.dataset.contractSpecification.fingerprint.value}</b></span> : null}<span>Provider observation <b>{manifest?.dataset.providerTimestamp ? when(manifest.dataset.providerTimestamp) : "Unavailable"}</b></span>{marketObservation ? <><span>Received by Tidelight <b>{marketObservation.receivedAt ? when(marketObservation.receivedAt) : "Unavailable"}</b></span><span>Candle response time <b>{marketObservation.candleProviderTimestamp ? when(marketObservation.candleProviderTimestamp) : "Unavailable"}</b></span><span>Candle timestamps <b>{marketObservation.timestampTimezone}</b></span><span>Candle finality <b>Interval ended by capture time</b></span><span>Quote currency <b>{marketObservation.quoteCurrency ?? "Unavailable"}</b></span><span>Provider contract status <b>{marketObservation.instrumentStatus ?? "Not supplied"}</b></span><span>Session metadata <b>{marketObservation.marketSessionStatus}</b></span><span>Trading sessions <b>{marketObservation.tradingSessions.length ? marketObservation.tradingSessions.join(", ") : "Not supplied"}</b></span><span>Weekend trading <b>{marketObservation.weekendTradable === null ? "Not supplied" : marketObservation.weekendTradable ? "Yes" : "No"}</b></span><span>Market session <b>{marketObservation.marketSession?.market ?? "Unavailable"}</b></span><span>Session schedule <b>{marketObservation.marketSession?.schedule.map(item => `${item.state} ${item.startTime}–${item.endTime} ${item.timeZone}`).join(" · ") || "Unavailable"}</b></span><span>Observation SHA-256 <b>{String(parameters.marketObservationDigest)}</b></span></> : null}{manifest ? <><span>Engine <b>{manifest.engine.version}</b></span><span>Dataset SHA-256 <b>{manifest.dataset.fingerprint.value}</b></span><span>Manifest SHA-256 <b>{manifest.integrity.manifestDigest}</b></span></> : <p>The stored candle archive did not verify against a supported experiment manifest. Treat these saved metrics as an unverified historical record.</p>}</div>
      {metricsReproduced === false ? <p className="saved-strategy-boundary">The archived candle set is intact, but the current calculation does not match the saved metrics. The stored result remains shown.</p> : metricsReproduced === null && manifest ? <p className="saved-strategy-boundary">The archived candle set is intact. This engine version cannot be rerun by the current evaluator; stored metrics remain shown.</p> : null}
      <p className="saved-strategy-boundary">Historical simulation only. {manifest?.schemaVersion === 4 ? "V4 applies the captured public instrument taker-fee reference, quantity step and market-order cap, adverse tick rounding, 1× isolated collateral, funding, and the captured position-tier maintenance rate. It checks liquidation using each 4H mark-candle low and models the exit at that low plus configured slippage and taker fee. The tier schedule is a current snapshot applied to the historical window. User fee discounts, intrabar price paths, partial liquidation, insurance-fund/ADL, liquidity and fill gaps, historical contract-term changes, and issuer actions are not modeled; this is not exchange account P&L." : manifest?.execution.funding === "historical_settlements_included" ? manifest.dataset.markPrices ? `Perpetual funding uses Bitget's captured ${manifest.dataset.funding?.settlementIntervalHours}-hour schedule and the preceding 4-hour historical mark-candle close at each settlement. It is a sampled mark, not the exact settlement tick. Contract fields are archived, but quantity rounding, exchange fee rates, margin, and liquidation are not applied.` : `This v2 run uses a 4-hour candle-close proxy for Bitget's captured ${manifest.dataset.funding?.settlementIntervalHours}-hour settlement schedule; margin and liquidation are excluded.` : "Only an intact versioned manifest certifies historical funding treatment; older perpetual replays exclude funding or have incomplete assumptions."} No orders were placed.</p>
    </section>
  </main>;
}
