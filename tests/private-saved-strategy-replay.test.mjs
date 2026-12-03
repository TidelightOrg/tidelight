import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("private saved replay route is owner-scoped and verifies the archived experiment", async () => {
  const [page, history, recordView, stylesheet] = await Promise.all([
    readFile(new URL("../app/strategies/runs/[runId]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/strategy-lab.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/decision-record-view.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/strategies/runs/[runId]/saved-run.css", import.meta.url), "utf8"),
  ]);
  assert.match(page, /getServerAuthState\(\)/);
  assert.match(page, /\.eq\("id", runId\)\.eq\("user_id", auth\.user\.id\)/);
  assert.match(page, /verifyBacktestExperimentManifest/);
  assert.match(page, /verifyBacktestMarketObservation/);
  assert.match(page, /Session schedule/);
  assert.match(page, /backtestManifestMatchesRun/);
  assert.match(page, /reproduceBacktestMetrics/);
  assert.match(page, /grossTurnoverPct/);
  assert.match(page, /Holdout risk and trading activity/);
  assert.match(page, /Activity metrics were not saved with this older run/);
  assert.match(page, /parseBacktestReferenceBaselines/);
  assert.match(page, /Cash and fixed-allocation benchmarks/);
  assert.match(page, /Cash and fixed-allocation comparisons were not saved with this older run/);
  assert.match(page, /ARCHIVE AND METRICS REPRODUCED/);
  assert.match(page, /does not request new market data/);
  assert.match(page, /manifest \? <BacktestCandleSpacing candles=\{candles\} interval=\{manifest\.instrument\.interval\}/);
  assert.doesNotMatch(page, /\.insert\(|\.update\(|\.delete\(/);
  assert.match(history, /strategy-history-row-link/);
  assert.match(history, /strategies\/runs\/\$\{encodeURIComponent\(item\.id\)\}/);
  assert.match(recordView, /decisionRecordHref\.savedStrategyRun\(item\.id\)/);
  assert.match(stylesheet, /var\(--panel\)/);
  assert.match(stylesheet, /saved-strategy-risk-metrics/);
  assert.match(stylesheet, /saved-strategy-reference-grid/);
  assert.match(stylesheet, /@media\(max-width:680px\)/);
  const publicReplay = await readFile(new URL("../app/strategy-replay/[token]/page.tsx", import.meta.url), "utf8");
  assert.match(publicReplay, /Cash and fixed-allocation comparisons were not saved with this older public replay/);
  assert.match(publicReplay, /Cash and fixed-allocation benchmarks/);
  assert.match(publicReplay, /verifyBacktestExperimentManifest/);
  assert.match(publicReplay, /backtestManifestMatchesRun/);
  assert.match(publicReplay, /reproduceBacktestMetrics/);
  assert.match(publicReplay, /ARCHIVE AND METRICS REPRODUCED/);
  assert.match(publicReplay, /current calculation does not match the saved metrics/);
  assert.match(publicReplay, /manifest \? <BacktestCandleSpacing candles=\{replay\.candles\} interval=\{manifest\.instrument\.interval\}/);
  const verification = await readFile(new URL("../lib/backtest-replay-verification.ts", import.meta.url), "utf8");
  assert.match(verification, /backtestMetricsMatch\(input\.trainMetrics, reproduced\.train, requireFundingCost \|\| requireExchangeModel, requireExchangeModel\)/);
  assert.match(verification, /backtestMetricsMatch\(input\.holdoutMetrics, reproduced\.test, requireFundingCost \|\| requireExchangeModel, requireExchangeModel\)/);
});
