export type CronRunEventRecord = {
  job_name: string;
  run_id: string;
  event_type: string;
  recorded_at: string;
  duration_ms: number | null;
  metrics: unknown;
  failure_code: string | null;
};

export type CronRunSummary = {
  jobName: "strategy-terms-capture" | "watchlist-earnings" | "community-media-retention";
  runId: string;
  startedAt: string | null;
  finishedAt: string | null;
  outcome: "running" | "completed" | "failed";
  durationMs: number | null;
  metrics: Record<string, number>;
  failureCode: "provider_incomplete" | "database_unavailable" | "storage_unavailable" | "internal_failure" | null;
};

const jobNames = new Set(["strategy-terms-capture", "watchlist-earnings", "community-media-retention"]);
const metricNames = new Set([
  "companies_checked",
  "failed_symbols",
  "files_removed",
  "new_alerts",
  "symbols_observed",
  "supported_symbols",
  "unavailable_companies",
  "verified_filings",
]);
const failureCodes = new Set(["provider_incomplete", "database_unavailable", "storage_unavailable", "internal_failure"]);

function safeMetrics(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, count]) =>
    metricNames.has(key) && typeof count === "number" && Number.isSafeInteger(count) && count >= 0,
  ));
}

export function groupCronRunEvents(events: CronRunEventRecord[]): CronRunSummary[] {
  const runs = new Map<string, CronRunSummary>();

  for (const event of events) {
    if (!jobNames.has(event.job_name) || !event.run_id) continue;
    if (event.event_type !== "started" && event.event_type !== "completed" && event.event_type !== "failed") continue;

    const key = `${event.job_name}:${event.run_id}`;
    const run = runs.get(key) ?? {
      jobName: event.job_name as CronRunSummary["jobName"],
      runId: event.run_id,
      startedAt: null,
      finishedAt: null,
      outcome: "running" as const,
      durationMs: null,
      metrics: {},
      failureCode: null,
    };

    if (event.event_type === "started") {
      run.startedAt = event.recorded_at;
    } else {
      const isLaterFinish = !run.finishedAt || Date.parse(event.recorded_at) >= Date.parse(run.finishedAt);
      if (isLaterFinish) {
        run.finishedAt = event.recorded_at;
        run.outcome = event.event_type;
        run.durationMs = Number.isSafeInteger(event.duration_ms) && Number(event.duration_ms) >= 0
          ? Number(event.duration_ms)
          : null;
        run.metrics = safeMetrics(event.metrics);
        run.failureCode = event.failure_code && failureCodes.has(event.failure_code)
          ? event.failure_code as CronRunSummary["failureCode"]
          : null;
      }
    }

    runs.set(key, run);
  }

  return [...runs.values()].sort((left, right) => {
    const leftTime = Date.parse(left.startedAt ?? left.finishedAt ?? "") || 0;
    const rightTime = Date.parse(right.startedAt ?? right.finishedAt ?? "") || 0;
    return rightTime - leftTime;
  });
}
