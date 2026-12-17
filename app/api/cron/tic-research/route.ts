import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { withStatusWorkerHeartbeat } from "@/lib/tic/worker-health";
import { createAdminClient, safeSupabaseFailureCode } from "@/lib/supabase/admin";
import { runCompanySnapshot, type SnapshotResearchContext } from "@/lib/tic/research-snapshot";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

function authorize(request: Request) {
  const expected = process.env.TIC_RESEARCH_CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !provided) return false;
  const left = Buffer.from(expected), right = Buffer.from(provided);
  return left.length === right.length && timingSafeEqual(left, right);
}

function continuationFrom(value: unknown, ticker: string, question: string | null): SnapshotResearchContext | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const result = value as Record<string, unknown>;
  const raw = result.answer;
  const sections = raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).sections)
    ? (raw as { sections: unknown[] }).sections : [];
  const answer = sections.flatMap(section => {
    if (!section || typeof section !== "object" || Array.isArray(section)) return [];
    const item = section as Record<string, unknown>;
    return item.ticker === ticker && typeof item.text === "string" ? [item.text.slice(0, 650)] : [];
  }).slice(0, 2);
  return { question: question?.slice(0, 500) || `What changed after ${ticker}’s latest earnings?`, answer,
    ...(Object.hasOwn(result, "researchThreadScope") ? { researchThreadScope: result.researchThreadScope } : {}) };
}

async function processResearchJob(admin: ReturnType<typeof createAdminClient>) {
  let claim: Awaited<ReturnType<typeof admin.rpc>>;
  try {
    claim = await admin.rpc("claim_tic_research_job_v2");
    if (claim.error && ["PGRST202", "42883"].includes(claim.error.code)) claim = await admin.rpc("claim_tic_research_job");
  }
  catch {
    return NextResponse.json({ error: "The research queue could not be claimed." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const { data, error, status } = claim;
  if (error) {
    const errorStatusValue = status;
    const errorStatus = typeof errorStatusValue === "number" && Number.isInteger(errorStatusValue) && errorStatusValue >= 0 && errorStatusValue <= 999 ? errorStatusValue : "unknown";
    const errorCode = safeSupabaseFailureCode(error);
    console.error("tic-research-claim-failed", errorCode, errorStatus);
    return NextResponse.json({ error: "The research queue could not be claimed." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const job = Array.isArray(data) ? data[0] : null;
  if (!job) return NextResponse.json({ claimed: false }, { headers: { "Cache-Control": "no-store" } });
  try {
    let request: { question: string; priorContext?: SnapshotResearchContext } | undefined;
    if (job.question != null) {
      if (typeof job.question !== "string" || Array.from(job.question).length < 5 || Array.from(job.question).length > 500) throw new Error("context-invalid");
      let priorContext: SnapshotResearchContext | undefined;
      if (job.context_job_id) {
        const { data: prior, error: priorError } = await admin.from("tic_research_jobs")
          .select("question,result").eq("id", job.context_job_id).eq("project_id", job.project_id).eq("ticker", job.ticker).eq("status", "complete").maybeSingle();
        if (priorError || !prior) throw new Error("context-invalid");
        priorContext = continuationFrom(prior.result, job.ticker, prior.question);
        if (!priorContext) throw new Error("context-invalid");
      }
      request = { question: job.question, ...(priorContext ? { priorContext } : {}) };
    }
    const result = request ? await runCompanySnapshot(job.ticker, request) : await runCompanySnapshot(job.ticker);
    const { data: status, error: completeError } = await admin.rpc("complete_tic_research_job", {
      p_id: job.id,
      p_lease_token: job.lease_token,
      p_result: result,
    });
    if (completeError) throw new Error(`complete:${completeError.code}`);
    if (!status) return NextResponse.json({ claimed: true, completed: false, reason: "lease_lost" }, { status: 409, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ claimed: true, completed: status === "complete", status }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    const code = cause instanceof Error && cause.message.startsWith("complete:") ? "result_store_failed"
      : cause instanceof Error && cause.message === "context-invalid" ? "research_context_unavailable" : "provider_unavailable";
    console.warn("tic-research-job-failed", code, job.id);
    try {
      const { data: status, error: failError } = await admin.rpc("fail_tic_research_job", { p_id: job.id, p_lease_token: job.lease_token, p_error_code: code });
      if (failError) {
        console.error("tic-research-failure-record-failed", failError.code);
        return NextResponse.json({ claimed: true, completed: false, error: "failure_state_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json({ claimed: true, completed: false, status }, { status: 503, headers: { "Cache-Control": "no-store" } });
    } catch {
      console.error("tic-research-failure-record-failed", "network_error");
      return NextResponse.json({ claimed: true, completed: false, error: "failure_state_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  }
}

async function handleStatusCheck(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!authorize(request)) return NextResponse.json({ error: "Unauthorized research worker." }, { status: 401, headers });
  let admin: ReturnType<typeof createAdminClient>;
  try { admin = createAdminClient(); }
  catch { return NextResponse.json({ error: "The research worker is not configured." }, { status: 503, headers }); }
  if (process.env.TIC_RESEARCH_CLAIMS_PER_TICK !== "2") return processResearchJob(admin);

  const outcomes = await Promise.allSettled([1, 2].map(async () => {
    const response = await processResearchJob(admin);
    const result = await response.json() as { claimed?: boolean; completed?: boolean };
    return { status: response.status, claimed: result.claimed === true, completed: result.completed === true };
  }));
  const results = outcomes.flatMap(outcome => outcome.status === "fulfilled" ? [outcome.value] : []);
  const rejected = outcomes.length - results.length;
  const failures = rejected + results.filter(result => result.status >= 400).length;
  const unavailable = rejected > 0 || results.some(result => result.status >= 500);
  return NextResponse.json({
    claimed: results.filter(result => result.claimed).length,
    completed: results.filter(result => result.completed).length,
    failures,
  }, { status: unavailable ? 503 : failures ? 409 : 200, headers });
}

export const GET = (request: Request) => withStatusWorkerHeartbeat("research_job_processing", () => handleStatusCheck(request));
export const POST = GET;
