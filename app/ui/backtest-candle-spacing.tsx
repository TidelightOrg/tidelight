import type { CandleInterval, MarketCandle } from "@/lib/bitget-market";
import { summarizeBacktestCandleSpacing } from "@/lib/backtest-candle-spacing";
import styles from "./backtest-candle-spacing.module.css";

function intervalLabel(interval: CandleInterval) {
  return interval === "15m" ? "15 minutes" : interval === "1H" ? "1 hour" : interval === "4H" ? "4 hours" : "1 day";
}

function durationLabel(milliseconds: number) {
  const totalMinutes = Math.round(milliseconds / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  return [days ? `${days}d` : "", hours ? `${hours}h` : "", minutes ? `${minutes}m` : ""].filter(Boolean).join(" ") || "0m";
}

function utcTimestamp(timestamp: number) {
  return `${new Date(timestamp).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export default function BacktestCandleSpacing({ candles, interval, className }: { candles: MarketCandle[]; interval: CandleInterval; className: string }) {
  const summary = summarizeBacktestCandleSpacing(candles, interval);
  const titleId = "backtest-candle-spacing-title";
  return <section className={className} aria-labelledby={titleId}>
    <span>ARCHIVED DATA · TIMESTAMP SPACING</span>
    <h2 id={titleId}>Candle timestamp spacing.</h2>
    <p className={styles.intro}>Measured from the UTC open timestamps in this verified archive.</p>
    <dl className={styles.grid} aria-label="Observed candle spacing">
      <div className={styles.card}><dt>Selected interval</dt><dd>{intervalLabel(interval)}</dd></div>
      <div className={styles.card}><dt>Pairs at that interval</dt><dd>{summary.onIntervalPairs} / {summary.adjacentPairs}</dd></div>
      <div className={styles.card}><dt>Longer spacings</dt><dd>{summary.longerSpacings}</dd></div>
      <div className={styles.card}><dt>Shorter spacings</dt><dd>{summary.shorterSpacings}</dd></div>
      <div className={styles.card}><dt>Largest longer spacing</dt><dd>{summary.largestLongerSpacing ? durationLabel(summary.largestLongerSpacing.elapsedMs) : "None observed"}</dd>{summary.largestLongerSpacing ? <small className={styles.detail}>{utcTimestamp(summary.largestLongerSpacing.fromTimestamp)} → {utcTimestamp(summary.largestLongerSpacing.toTimestamp)}</small> : null}</div>
    </dl>
    <p className={styles.note}>Longer spacing may reflect scheduled market closures, no trades, or provider omissions. Without an instrument-specific trading calendar, Tidelight reports the timestamp gap but does not classify it as a missing candle or claim the feed is complete.</p>
  </section>;
}
