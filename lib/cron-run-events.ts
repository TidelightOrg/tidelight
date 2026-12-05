import type { createAdminClient } from "@/lib/supabase/admin";

export type CronJobName = "strategy-terms-capture" | "watchlist-earnings" | "community-media-retention";
export type CronRunFailureCode = "provider_incomplete" | "database_unavailable" | "storage_unavailable" | "internal_failure";

type AdminClient = ReturnType<typeof createAdminClient>;

type CronRunEvent = {
  job_name: CronJobName;
  run_id: string;
  event_type: "started" | "completed" | "failed";
  duration_ms?: number;
  metrics?: Record<string, number>;
  failure_code?: CronRunFailureCode;
};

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

export async function recordCronRunEvent(admin: AdminClient, event: CronRunEvent) {
  const metrics = event.metrics ?? {};
  if (Object.entries(metrics).some(([key, value]) => !metricNames.has(key) || !Number.isSafeInteger(value) || value < 0)) {
    throw new Error("Cron execution receipt contains invalid metrics.");
  }
  const { error } = await admin.from("cron_run_events").insert({
    job_name: event.job_name,
    run_id: event.run_id,
    event_type: event.event_type,
    duration_ms: event.duration_ms ?? null,
    metrics,
    failure_code: event.failure_code ?? null,
  });
  if (error) throw new Error("Cron execution receipt write failed.");
}
