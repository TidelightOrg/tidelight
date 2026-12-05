import test from "node:test";
import assert from "node:assert/strict";
import { groupCronRunEvents } from "../lib/cron-run-history.ts";

test("cron run history joins a completion to its start and retains safe counts", () => {
  const runs = groupCronRunEvents([
    { job_name: "watchlist-earnings", run_id: "run-1", event_type: "completed", recorded_at: "2026-12-05T23:00:04Z", duration_ms: 4000, metrics: { companies_checked: 34, new_alerts: 1, email: "private@example.com" }, failure_code: null },
    { job_name: "watchlist-earnings", run_id: "run-1", event_type: "started", recorded_at: "2026-12-05T23:00:00Z", duration_ms: null, metrics: {}, failure_code: null },
  ]);

  assert.deepEqual(runs, [{
    jobName: "watchlist-earnings",
    runId: "run-1",
    startedAt: "2026-12-05T23:00:00Z",
    finishedAt: "2026-12-05T23:00:04Z",
    outcome: "completed",
    durationMs: 4000,
    metrics: { companies_checked: 34, new_alerts: 1 },
    failureCode: null,
  }]);
});

test("an unfinished start is visible without inventing a failure", () => {
  const [run] = groupCronRunEvents([
    { job_name: "strategy-terms-capture", run_id: "run-2", event_type: "started", recorded_at: "2026-12-05T12:45:00Z", duration_ms: null, metrics: {}, failure_code: null },
  ]);
  assert.equal(run.outcome, "running");
  assert.equal(run.finishedAt, null);
  assert.equal(run.failureCode, null);
});

test("community media cleanup retains the aggregate count and storage failure category", () => {
  const [run] = groupCronRunEvents([
    { job_name: "community-media-retention", run_id: "run-6", event_type: "started", recorded_at: "2026-12-06T10:00:00Z", duration_ms: null, metrics: {}, failure_code: null },
    { job_name: "community-media-retention", run_id: "run-6", event_type: "failed", recorded_at: "2026-12-06T10:00:04Z", duration_ms: 4000, metrics: { files_removed: 5, path: "private/name" }, failure_code: "storage_unavailable" },
  ]);
  assert.equal(run.jobName, "community-media-retention");
  assert.equal(run.outcome, "failed");
  assert.equal(run.failureCode, "storage_unavailable");
  assert.deepEqual(run.metrics, { files_removed: 5 });
});

test("cron history rejects malformed and unsupported event fields", () => {
  const [run] = groupCronRunEvents([
    { job_name: "watchlist-earnings", run_id: "run-3", event_type: "failed", recorded_at: "2026-12-05T23:00:04Z", duration_ms: -1, metrics: { verified_filings: 2, user_id: 7, unavailable_companies: -1 }, failure_code: "raw_database_error" },
    { job_name: "unknown-worker", run_id: "run-4", event_type: "completed", recorded_at: "2026-12-05T23:00:05Z", duration_ms: 1, metrics: {}, failure_code: null },
  ]);
  assert.equal(run.outcome, "failed");
  assert.equal(run.durationMs, null);
  assert.deepEqual(run.metrics, { verified_filings: 2 });
  assert.equal(run.failureCode, null);
  assert.equal(groupCronRunEvents([{ job_name: "watchlist-earnings", run_id: "run-5", event_type: "private_payload", recorded_at: "2026-12-05T23:00:00Z", duration_ms: null, metrics: {}, failure_code: null }]).length, 0);
});
