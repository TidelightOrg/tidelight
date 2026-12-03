"use client";

import type { BacktestTradeOutcomeDistribution } from "@/lib/backtest-outcomes";

function pct(value: number | null) {
  return value === null ? "—" : `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export default function BacktestOutcomeSummary({ distribution }: { distribution: BacktestTradeOutcomeDistribution | null }) {
  return <section className="backtest-outcome-summary" aria-label="Holdout trade outcome distribution">
    <header><div><span className="eyebrow small-eyebrow">CLOSED HOLDOUT TRADES · AFTER ESTIMATED COSTS</span><h4>Trade return distribution</h4></div>{distribution ? <span>{distribution.trades} trades</span> : null}</header>
    {distribution ? <>
      {distribution.trades === 0 ? <p>No closed trades in this holdout window.</p> : <div className="backtest-outcome-grid" role="group" aria-label="Observed holdout trade outcomes">
        <article><small>Wins / losses / flat</small><b>{distribution.wins} / {distribution.losses} / {distribution.flat}</b></article>
        <article><small>Median trade return</small><b>{pct(distribution.medianReturnPct)}</b></article>
        <article><small>Observed 5th–95th percentile</small><b>{pct(distribution.p05ReturnPct)} to {pct(distribution.p95ReturnPct)}</b></article>
        <article><small>Median win / loss</small><b>{pct(distribution.medianWinPct)} / {pct(distribution.medianLossPct)}</b></article>
      </div>}
    </> : <p role="status">Trade-return distribution is unavailable because this archive has no complete, valid trade ledger.</p>}
    <p className="backtest-outcome-boundary">These are descriptive statistics of completed holdout trades after modeled costs. Percentiles are not a confidence interval or forecast of future returns.</p>
  </section>;
}
