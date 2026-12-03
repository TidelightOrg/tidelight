"use client";

import { parseBacktestVariantLedger } from "@/lib/backtest";

function pct(value: number | null) {
  return value === null ? "—" : `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export default function BacktestVariantLedger({ value, verification }: { value: unknown; verification?: boolean | null }) {
  const ledger = parseBacktestVariantLedger(value);
  return <details className="backtest-variant-ledger">
    <summary>Compare the six fixed rules on the same captured data</summary>
    {ledger ? <>
      <p>Every listed rule uses these archived candles and modeled costs. The holdout comparison is descriptive; repeatedly choosing rules from holdout results can overfit.</p>
      {verification === true ? <p className="backtest-variant-verification" role="status">All six archived rule results reproduce from these candles.</p> : verification === false ? <p className="backtest-variant-verification mismatch" role="alert">The stored rule comparison does not match this archive under the current evaluator. Treat it as unverified.</p> : verification === null ? <p className="backtest-variant-verification" role="status">This rule comparison could not be verified against the archived assumptions. Stored values remain visible.</p> : null}
      <div className="backtest-variant-grid" aria-label="Fixed-rule training and holdout comparison">
        {ledger.variants.map(variant => <article className={variant.selected ? "selected" : ""} key={variant.strategyKey}>
          <header><b>{variant.label}</b>{variant.selected ? <span>SELECTED</span> : null}</header>
          {[ { label: "Training", metrics: variant.training }, { label: "Holdout", metrics: variant.holdout } ].map(({ label, metrics }) => <div className="backtest-variant-window" key={label}>
            <span>{label}</span>
            <div><span>Return</span><b className={metrics.totalReturnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(metrics.totalReturnPct)}</b></div>
            <div><span>Max drawdown</span><b>{pct(-metrics.maxDrawdownPct)}</b></div>
            <small>{metrics.trades} trades · {metrics.winRatePct === null ? "win rate unavailable" : `${metrics.winRatePct.toFixed(0)}% win rate`}</small>
          </div>)}
        </article>)}
      </div>
    </> : <p role="status">{value == null ? "This older run did not capture a fixed-rule comparison." : "The stored fixed-rule comparison is incomplete or invalid, so it is unavailable."}</p>}
  </details>;
}
