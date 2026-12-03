import type { RandomEntryPlacebo } from "@/lib/backtest";

type CostScenario = { label: string; feeBpsPerSide: number; slippageBpsPerSide: number; returnPct: number };
type MomentumBaseline = { strategyKey: "channel_breakout_v1"; returnPct: number; maxDrawdownPct: number; trades: number };
type Verification = { walkForward: boolean | null; costSensitivity: boolean | null; momentum: boolean | null; randomEntry: boolean | null };
type WalkForwardDisplay = {
  folds: Array<{ index: number; trainStart: number; testStart: number; testEnd: number; metrics: { totalReturnPct: number; buyAndHoldReturnPct: number; trades: number } }>;
  meanReturnPct: number;
  positiveFolds: number;
  totalFolds: number;
  evaluationStart: number;
  evaluationEnd: number;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseWalkForward(value: unknown): WalkForwardDisplay | null {
  const item = record(value);
  if (!item || !Array.isArray(item.folds) || item.folds.length !== 3
    || !Number.isSafeInteger(item.positiveFolds) || (item.positiveFolds as number) < 0 || (item.positiveFolds as number) > 3
    || item.totalFolds !== 3 || !Number.isSafeInteger(item.evaluationStart) || !Number.isSafeInteger(item.evaluationEnd)) return null;
  const folds: WalkForwardDisplay["folds"] = [];
  for (const value of item.folds) {
    const fold = record(value);
    const metrics = fold ? record(fold.metrics) : null;
    const totalReturnPct = metrics ? number(metrics.totalReturnPct) : null;
    const buyAndHoldReturnPct = metrics ? number(metrics.buyAndHoldReturnPct) : null;
    const trades = metrics?.trades;
    if (!fold || !metrics || !Number.isSafeInteger(fold.index) || fold.index !== folds.length + 1 || !Number.isSafeInteger(fold.trainStart)
      || !Number.isSafeInteger(fold.testStart) || !Number.isSafeInteger(fold.testEnd)
      || (fold.index as number) < 1 || (fold.index as number) > 3 || (fold.trainStart as number) <= 0
      || (fold.testStart as number) <= 0 || (fold.testEnd as number) < (fold.testStart as number)
      || totalReturnPct === null || buyAndHoldReturnPct === null || !Number.isSafeInteger(trades) || (trades as number) < 0) return null;
    folds.push({
      index: fold.index as number,
      trainStart: fold.trainStart as number,
      testStart: fold.testStart as number,
      testEnd: fold.testEnd as number,
      metrics: { totalReturnPct, buyAndHoldReturnPct, trades: trades as number },
    });
  }
  const meanReturnPct = number(item.meanReturnPct);
  if (meanReturnPct === null || (item.positiveFolds as number) !== folds.filter(fold => fold.metrics.totalReturnPct > 0).length
    || item.evaluationStart !== folds[0].testStart || item.evaluationEnd !== folds[folds.length - 1].testEnd
    || folds.some((fold, index) => index > 0 && fold.testStart <= folds[index - 1].testEnd)) return null;
  return { folds, positiveFolds: item.positiveFolds as number, totalFolds: item.totalFolds as number, evaluationStart: item.evaluationStart as number, evaluationEnd: item.evaluationEnd as number, meanReturnPct };
}

function parseCostSensitivity(value: unknown): CostScenario[] | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const scenarios: CostScenario[] = [];
  for (const rawScenario of value) {
    const item = record(rawScenario);
    const returnPct = item ? number(item.returnPct) : null;
    if (!item || typeof item.label !== "string" || !item.label || item.label.length > 32 || !Number.isSafeInteger(item.feeBpsPerSide)
      || (item.feeBpsPerSide as number) < 0 || !Number.isSafeInteger(item.slippageBpsPerSide) || (item.slippageBpsPerSide as number) < 0 || returnPct === null) return null;
    scenarios.push({ label: item.label, feeBpsPerSide: item.feeBpsPerSide as number, slippageBpsPerSide: item.slippageBpsPerSide as number, returnPct });
  }
  return scenarios;
}

function parseMomentum(value: unknown): MomentumBaseline | null {
  const item = record(value);
  const returnPct = item ? number(item.returnPct) : null;
  const maxDrawdownPct = item ? number(item.maxDrawdownPct) : null;
  if (!item || item.strategyKey !== "channel_breakout_v1" || returnPct === null || maxDrawdownPct === null || maxDrawdownPct < 0 || !Number.isSafeInteger(item.trades) || (item.trades as number) < 0) return null;
  return { strategyKey: "channel_breakout_v1", returnPct, maxDrawdownPct, trades: item.trades as number };
}

function parseRandomEntry(value: unknown): RandomEntryPlacebo | null {
  const item = record(value);
  const initialState = item?.initialState;
  if (!item || item.version !== 4 || !["training_long_occupancy", "training_cash_occupancy", "randomized_from_stationary_occupancy"].includes(String(initialState))
    || !Number.isSafeInteger(item.simulations) || (item.simulations as number) < 20 || (item.simulations as number) > 500
    || !Number.isSafeInteger(item.seed) || (item.seed as number) < 0 || (item.seed as number) > 0xffffffff) return null;
  const fields = ["trainingEntryRatePerBar", "trainingExitRatePerBar", "medianReturnPct", "p05ReturnPct", "p95ReturnPct", "beatsStrategyPct"] as const;
  if (!fields.every(field => number(item[field]) !== null)) return null;
  if ((item.trainingEntryRatePerBar as number) < 0 || (item.trainingEntryRatePerBar as number) > 1
    || (item.trainingExitRatePerBar as number) < 0 || (item.trainingExitRatePerBar as number) > 1
    || (item.beatsStrategyPct as number) < 0 || (item.beatsStrategyPct as number) > 100
    || (item.p05ReturnPct as number) > (item.medianReturnPct as number)
    || (item.medianReturnPct as number) > (item.p95ReturnPct as number)) return null;
  return item as unknown as RandomEntryPlacebo;
}

function pct(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function date(value: number) {
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function verificationMessage(state: boolean | null) {
  return state === true ? "Reproduced from the archived candles." : state === false ? "Stored values differ from the archived candles." : "Stored values cannot be reproduced by the current evaluator.";
}

export default function BacktestArchivedEvidence({ value, verification, className }: { value: unknown; verification: Verification; className: string }) {
  const item = record(value);
  if (!item) return null;
  const walkForward = parseWalkForward(item.walkForward);
  const costSensitivity = parseCostSensitivity(item.costSensitivity);
  const momentum = parseMomentum(item.momentum);
  const randomEntry = parseRandomEntry(item.randomEntry);
  const stored = [item.walkForward, item.costSensitivity, item.momentum, item.randomEntry].some(entry => entry != null);
  if (!stored) return null;
  const states: Array<boolean | null> = [];
  if (item.walkForward != null) states.push(verification.walkForward);
  if (item.costSensitivity != null) states.push(verification.costSensitivity);
  if (item.momentum != null) states.push(verification.momentum);
  if (item.randomEntry != null) states.push(verification.randomEntry);
  const overall = states.some(state => state === false) ? false : states.length > 0 && states.every(state => state === true) ? true : null;

  return <section className={className} aria-label="Archived validation evidence">
    <span>ROLLING WINDOWS · COST STRESS · PLACEBOS</span>
    <h2>Check the result across conditions.</h2>
    {overall === true ? <p className="saved-strategy-boundary" role="status">Every saved comparison shown here reproduces from the verified archive.</p> : overall === false ? <p className="saved-strategy-boundary" role="alert">At least one saved comparison does not match the verified archive.</p> : <p className="saved-strategy-boundary" role="status">Saved comparisons remain visible, but this evaluator cannot reproduce every summary.</p>}
    {walkForward ? <div className="strategy-walkforward" aria-label="Rolling out-of-sample windows">
      <div className="walkforward-heading"><div><span className="eyebrow small-eyebrow">THREE ROLLING WINDOWS</span></div><b className={walkForward.positiveFolds === walkForward.totalFolds ? "metric-positive" : "metric-negative"}>{walkForward.positiveFolds} / {walkForward.totalFolds} positive</b></div>
      <div className="walkforward-grid">{walkForward.folds.map(fold => <article key={fold.index}><span>WINDOW 0{fold.index}</span><b className={fold.metrics.totalReturnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(fold.metrics.totalReturnPct)}</b><small>{date(fold.testStart)} – {date(fold.testEnd)}</small><small>{fold.metrics.trades} trades · {pct(fold.metrics.buyAndHoldReturnPct)} buy and hold</small></article>)}</div>
      <p>Mean window return: <b>{pct(walkForward.meanReturnPct)}</b>. The rule stays fixed; previous candles supply indicator context only. {verificationMessage(verification.walkForward)}</p>
    </div> : item.walkForward == null ? <p className="saved-strategy-boundary">No rolling-window result is stored in this replay.</p> : <p className="saved-strategy-boundary" role="alert">The archived rolling-window result is incomplete or invalid.</p>}
    {costSensitivity ? <div className="strategy-cost-sensitivity" aria-label="Execution cost sensitivity">
      <div><span className="eyebrow small-eyebrow">COST SENSITIVITY</span><h4>Estimated return after higher friction</h4></div>
      <div className="cost-sensitivity-grid">{costSensitivity.map(scenario => <article key={scenario.label}><span>{scenario.label}</span><b className={scenario.returnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(scenario.returnPct)}</b><small>{(scenario.feeBpsPerSide / 100).toFixed(2)}% fee + {(scenario.slippageBpsPerSide / 100).toFixed(2)}% slippage per side</small></article>)}</div>
      <p>{verificationMessage(verification.costSensitivity)}</p>
    </div> : item.costSensitivity == null ? <p className="saved-strategy-boundary">No cost-sensitivity scenarios are stored in this replay.</p> : <p className="saved-strategy-boundary" role="alert">The archived cost-sensitivity scenarios are incomplete or invalid.</p>}
    {momentum || randomEntry ? <div className="strategy-benchmark-panel" aria-label="Additional strategy comparisons">
      <header><b>Additional comparisons</b></header>
      <div className="strategy-benchmark-grid">
        {momentum ? <article><span>20/10 channel momentum</span><b className={momentum.returnPct >= 0 ? "metric-positive" : "metric-negative"}>{pct(momentum.returnPct)}</b><small>{momentum.trades} closed trades · max drawdown {pct(-momentum.maxDrawdownPct)}</small><small>{verificationMessage(verification.momentum)}</small></article> : item.momentum == null ? null : <p role="alert">The archived momentum comparison is incomplete or invalid.</p>}
        {randomEntry ? <article><span>Random-entry long / cash placebo</span><b>{pct(randomEntry.medianReturnPct)}</b><small>5th–95th percentile {pct(randomEntry.p05ReturnPct)} to {pct(randomEntry.p95ReturnPct)}</small><small>{randomEntry.beatsStrategyPct.toFixed(0)}% of {randomEntry.simulations} placebo runs matched or exceeded the selected rule.</small><small>{verificationMessage(verification.randomEntry)}</small></article> : item.randomEntry == null ? null : <p role="alert">The archived placebo comparison is incomplete or invalid.</p>}
      </div>
      {randomEntry ? <p>Placebo transitions use training-window state rates. This comparison is descriptive, not a significance test or forecast.</p> : null}
    </div> : null}
  </section>;
}
