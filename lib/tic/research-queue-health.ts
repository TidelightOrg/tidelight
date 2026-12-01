import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

function p95(values: number[]) {
  const ordered = values.filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  return ordered[Math.ceil(ordered.length * 0.95) - 1] ?? null;
}

export async function readResearchQueueHealth(now = Date.now()) {
  try {
    const admin = createAdminClient();
    const snapshot = new Date(now).toISOString();
    const dayAgo = new Date(now - 86_400_000).toISOString();
    const deadline = AbortSignal.timeout(5_000);
    const ready = `and(status.in.(queued,retry_wait),next_attempt_at.lte.${snapshot}),and(status.eq.running,lease_expires_at.lte.${snapshot})`;
    const queue = () => admin.from("tic_research_jobs");
    const [readyCount, oldest, running, delayed, recent] = await Promise.all([
      queue().select("created_at", { count: "exact", head: true }).or(ready).is("cancel_requested_at", null).lt("attempt_count", 3).abortSignal(deadline),
      queue().select("created_at").or(ready).is("cancel_requested_at", null).lt("attempt_count", 3).order("created_at").limit(1).abortSignal(deadline),
      queue().select("status", { count: "exact", head: true }).eq("status", "running").gt("lease_expires_at", snapshot).abortSignal(deadline),
      queue().select("status", { count: "exact", head: true }).eq("status", "retry_wait").gt("next_attempt_at", snapshot).abortSignal(deadline),
      queue().select("created_at,started_at,completed_at").eq("status", "complete")
        .gte("completed_at", dayAgo).lte("completed_at", snapshot).not("started_at", "is", null)
        .order("completed_at", { ascending: false }).limit(200).abortSignal(deadline),
    ]);
    if ([readyCount, oldest, running, delayed, recent].some(result => result.error) ||
      readyCount.count === null || running.count === null || delayed.count === null || !recent.data || !oldest.data) return null;
    return {
      ready: readyCount.count,
      oldestReadyAgeMs: oldest.data[0] ? Math.max(0, now - Date.parse(oldest.data[0].created_at)) : null,
      running: running.count,
      delayed: delayed.count,
      sample: recent.data.length,
      queueP95Ms: p95(recent.data.map(row => Date.parse(row.started_at) - Date.parse(row.created_at))),
      completionP95Ms: p95(recent.data.map(row => Date.parse(row.completed_at) - Date.parse(row.created_at))),
    };
  } catch {
    return null;
  }
}
