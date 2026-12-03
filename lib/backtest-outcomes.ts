export type BacktestTradeOutcomeDistribution = {
  trades: number;
  wins: number;
  losses: number;
  flat: number;
  medianReturnPct: number | null;
  p05ReturnPct: number | null;
  p95ReturnPct: number | null;
  medianWinPct: number | null;
  medianLossPct: number | null;
};

function percentile(sorted: number[], probability: number): number | null {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * probability;
  const lowerIndex = Math.floor(position);
  const upperIndex = Math.ceil(position);
  const fraction = position - lowerIndex;
  return sorted[lowerIndex] * (1 - fraction) + sorted[upperIndex] * fraction;
}

export function summarizeBacktestTradeDistribution(value: unknown): BacktestTradeOutcomeDistribution | null {
  if (!Array.isArray(value) || value.length > 1_000) return null;
  const returns: number[] = [];
  for (const trade of value) {
    if (!trade || typeof trade !== "object" || Array.isArray(trade)) return null;
    const returnPct = (trade as Record<string, unknown>).returnPct;
    if (typeof returnPct !== "number" || !Number.isFinite(returnPct)) return null;
    returns.push(returnPct);
  }

  const sorted = [...returns].sort((a, b) => a - b);
  const wins = sorted.filter(value => value > 0);
  const losses = sorted.filter(value => value < 0);
  return {
    trades: sorted.length,
    wins: wins.length,
    losses: losses.length,
    flat: sorted.length - wins.length - losses.length,
    medianReturnPct: percentile(sorted, 0.5),
    p05ReturnPct: percentile(sorted, 0.05),
    p95ReturnPct: percentile(sorted, 0.95),
    medianWinPct: percentile(wins, 0.5),
    medianLossPct: percentile(losses, 0.5),
  };
}
