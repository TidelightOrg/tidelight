import { randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient, safeSupabaseFailureCode } from "@/lib/supabase/admin";
import { recordCronRunEvent, type CronRunFailureCode } from "@/lib/cron-run-events";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const headers = { "Cache-Control": "no-store" };

function authorized(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !provided) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(provided);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized scheduled cleanup." }, { status: 401, headers });
  if (!process.env.SUPABASE_SECRET_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Storage cleanup is not configured." }, { status: 503, headers });
  }

  const runId = randomUUID();
  const startedAt = Date.now();
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
    await recordCronRunEvent(admin, { job_name: "community-media-retention", run_id: runId, event_type: "started" });
  } catch (error) {
    console.error("Community media retention receipt could not be started", safeSupabaseFailureCode(error));
    return NextResponse.json({ error: "The scheduled cleanup could not be recorded." }, { status: 503, headers });
  }

  let filesRemoved = 0;
  let failureCode: CronRunFailureCode = "internal_failure";
  let failureMessage = "The scheduled media cleanup did not complete.";

  try {
    const before = new Date(Date.now() - RETENTION_MS).toISOString();
    for (let batch = 0; batch < 5; batch++) {
      const { data, error } = await admin.rpc("list_expired_community_media", { p_before: before, p_limit: 1000 });
      if (error) {
        failureCode = "database_unavailable";
        throw new Error("database_unavailable");
      }

      const paths = (data ?? []).map((row: { name: string }) => row.name).filter(Boolean);
      if (!paths.length) break;

      const result = await admin.storage.from("community-media").remove(paths);
      if (result.error) {
        failureCode = "storage_unavailable";
        throw new Error("storage_unavailable");
      }

      filesRemoved += paths.length;
      if (paths.length < 1000) break;
    }

    try {
      await recordCronRunEvent(admin, {
        job_name: "community-media-retention",
        run_id: runId,
        event_type: "completed",
        duration_ms: Date.now() - startedAt,
        metrics: { files_removed: filesRemoved },
      });
    } catch (error) {
      failureCode = "database_unavailable";
      failureMessage = "Cleanup completed, but its run receipt could not be recorded.";
      throw error;
    }

    return NextResponse.json({ ok: true, deleted: filesRemoved, retentionDays: 7 }, { headers });
  } catch (error) {
    console.error("Community media retention cleanup failed", safeSupabaseFailureCode(error));
    try {
      await recordCronRunEvent(admin, {
        job_name: "community-media-retention",
        run_id: runId,
        event_type: "failed",
        duration_ms: Date.now() - startedAt,
        metrics: { files_removed: filesRemoved },
        failure_code: failureCode,
      });
    } catch {
      console.error("Community media retention failure receipt could not be recorded", "DATABASE_ERROR");
    }
    return NextResponse.json({ error: failureMessage }, { status: 503, headers });
  }
}
