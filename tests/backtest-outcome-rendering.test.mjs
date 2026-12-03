import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("live, private, and public replays use shared outcome summaries and selection context", async () => {
  const [live, saved, replay, component, archivedEvidence] = await Promise.all([
    readFile(new URL("../app/ui/strategy-lab.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/strategies/runs/[runId]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/strategy-replay/[token]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/backtest-outcome-summary.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/backtest-archived-evidence.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(live, /summarizeBacktestTradeDistribution\(display\.test\.tradeLog\)/);
  assert.match(live, /BacktestOutcomeSummary distribution=\{tradeOutcomeDistribution\}/);
  assert.match(saved, /summarizeBacktestTradeDistribution\(object\(row\.test_metrics\)\.tradeLog\)/);
  assert.match(saved, /BacktestOutcomeSummary distribution=\{tradeOutcomeDistribution\}/);
  assert.match(replay, /summarizeBacktestTradeDistribution\(replay\.holdout\.tradeLog\)/);
  assert.match(replay, /BacktestOutcomeSummary distribution=\{tradeOutcomeDistribution\}/);
  assert.match(component, /Observed 5th–95th percentile/);
  assert.match(component, /not a confidence interval or forecast/);
  assert.match(component, /no complete, valid trade ledger/);
  assert.match(live, /BacktestVariantLedger value=\{display\.parameters\.variantLedger\}/);
  assert.match(saved, /BacktestVariantLedger value=\{parameters\.variantLedger\}/);
  assert.match(replay, /BacktestVariantLedger value=\{replayParameters\.variantLedger\}/);
  assert.match(saved, /reproduceBacktestVariantLedger/);
  assert.match(replay, /reproduceBacktestVariantLedger/);
  assert.match(saved, /verification=\{variantLedgerReproduced\}/);
  assert.match(replay, /verification=\{variantLedgerReproduced\}/);
  assert.match(saved, /reproduceBacktestReferenceBaselines/);
  assert.match(replay, /reproduceBacktestReferenceBaselines/);
  assert.match(saved, /BacktestReferenceBaselineStatus value=\{parameters\.benchmarks\} verification=\{referenceBaselinesReproduced\}/);
  assert.match(replay, /BacktestReferenceBaselineStatus value=\{replayParameters\.benchmarks\} verification=\{referenceBaselinesReproduced\}/);
  assert.match(saved, /reproduceBacktestSupplementaryEvidence/);
  assert.match(replay, /reproduceBacktestSupplementaryEvidence/);
  assert.match(saved, /BacktestArchivedEvidence value=\{archivedEvidence\} verification=\{archivedEvidenceReproduced\}/);
  assert.match(replay, /BacktestArchivedEvidence value=\{archivedEvidence\} verification=\{archivedEvidenceReproduced\}/);
  assert.match(archivedEvidence, /THREE ROLLING WINDOWS/);
  assert.match(archivedEvidence, /COST SENSITIVITY/);
  assert.match(archivedEvidence, /Random-entry long \/ cash placebo/);
  assert.match(archivedEvidence, /not a significance test or forecast/);
});
