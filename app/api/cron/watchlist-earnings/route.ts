import { randomUUID, timingSafeEqual } from "node:crypto";
import { createAdminClient, safeSupabaseFailureCode } from "@/lib/supabase/admin";
import { EARNINGS_COMPANIES, fetchEarningsFilings } from "@/lib/earnings-filings";
import { recordCronRunEvent, type CronRunFailureCode } from "@/lib/cron-run-events";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "Worker not configured." }, { status: 503, headers });
  const expected = Buffer.from(`Bearer ${secret}`);
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return Response.json({ error: "Unauthorized." }, { status: 401, headers });

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)) {
    return Response.json({ error: "Worker not configured." }, { status: 503, headers });
  }

  const runId = randomUUID();
  const startedAt = Date.now();
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
    await recordCronRunEvent(admin, { job_name: "watchlist-earnings", run_id: runId, event_type: "started" });
  } catch (error) {
    console.error("Watchlist earnings receipt could not be started", safeSupabaseFailureCode(error));
    return Response.json({ error: "The earnings run could not be recorded.", runId }, { status: 503, headers });
  }

  let failureCode: CronRunFailureCode = "internal_failure";
  let failureMessage = "The earnings worker did not complete.";
  let metrics: Record<string, number> = { companies_checked: EARNINGS_COMPANIES.length, verified_filings: 0, new_alerts: 0, unavailable_companies: 0 };
  let responseBody: Record<string, unknown> = {};
  let hasProviderResults = false;

  try {
    const now = new Date();
    const results = await Promise.allSettled(EARNINGS_COMPANIES.map(company => fetchEarningsFilings(company, now)));
    const reports = results.flatMap(result => result.status === "fulfilled" ? result.value : []);
    const unavailable = EARNINGS_COMPANIES.filter((_, index) => results[index].status === "rejected").map(company => company.ticker);
    let alerts = 0;
    if (reports.length) {
      try {
        const { data, error } = await admin.rpc("record_earnings_filings", { p_reports: reports });
        if (error) throw new Error("database_unavailable");
        alerts = Number(data);
        if (!Number.isSafeInteger(alerts) || alerts < 0) throw new Error("database_unavailable");
      } catch {
        failureCode = "database_unavailable";
        failureMessage = "Filing storage unavailable.";
        metrics = { companies_checked: EARNINGS_COMPANIES.length, verified_filings: reports.length, new_alerts: 0, unavailable_companies: unavailable.length };
        throw new Error("database_unavailable");
      }
    }

    metrics = { companies_checked: EARNINGS_COMPANIES.length, verified_filings: reports.length, new_alerts: alerts, unavailable_companies: unavailable.length };
    responseBody = { verifiedFilings: reports.length, newAlerts: alerts, unavailable, runId };
    hasProviderResults = true;
    if (unavailable.length) {
      failureCode = "provider_incomplete";
      failureMessage = "Some filing providers were unavailable.";
      throw new Error("provider_incomplete");
    }

    try {
      await recordCronRunEvent(admin, {
        job_name: "watchlist-earnings",
        run_id: runId,
        event_type: "completed",
        duration_ms: Date.now() - startedAt,
        metrics,
      });
    } catch (error) {
      failureCode = "database_unavailable";
      failureMessage = "The earnings run completed, but its receipt could not be recorded.";
      throw error;
    }

    return Response.json(responseBody, { status: 200, headers });
  } catch (error) {
    console.error("Watchlist earnings run failed", safeSupabaseFailureCode(error));
    if (!hasProviderResults && failureCode === "internal_failure") {
      metrics = { companies_checked: EARNINGS_COMPANIES.length, verified_filings: 0, new_alerts: 0, unavailable_companies: 0 };
    }
    try {
      await recordCronRunEvent(admin, {
        job_name: "watchlist-earnings",
        run_id: runId,
        event_type: "failed",
        duration_ms: Date.now() - startedAt,
        metrics,
        failure_code: failureCode,
      });
    } catch {
      console.error("Watchlist earnings failure receipt could not be recorded", "DATABASE_ERROR");
    }
    const failureBody = hasProviderResults
      ? { ...responseBody, ...(failureCode === "provider_incomplete" ? {} : { error: failureMessage }) }
      : { error: failureMessage, runId };
    return Response.json(failureBody, { status: 503, headers });
  }
}
