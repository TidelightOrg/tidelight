import { randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { STOCK_PERP_UNIVERSE, getBitgetStockPerpContractSpecification, getBitgetStockPerpPositionTiers } from "@/lib/bitget-market";
import { createAdminClient, safeSupabaseFailureCode } from "@/lib/supabase/admin";
import { BACKTEST_TERMS_OBSERVATION_VERSION, createBacktestTermsObservationRows } from "@/lib/backtest-terms-observation";
import { recordCronRunEvent, type CronRunFailureCode } from "@/lib/cron-run-events";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !provided) return false;
  const left = Buffer.from(expected), right = Buffer.from(provided);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function captureOne(symbol: string) {
  const [contract, positionTiers] = await Promise.all([
    getBitgetStockPerpContractSpecification(symbol),
    getBitgetStockPerpPositionTiers(symbol),
  ]);
  return { symbol, contract, positionTiers };
}

async function capture(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized scheduled terms observation." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)) {
    return NextResponse.json({ error: "The terms observation store is not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const runId = randomUUID();
  const startedAt = Date.now();
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
    await recordCronRunEvent(admin, { job_name: "strategy-terms-capture", run_id: runId, event_type: "started" });
  } catch (error) {
    console.error("Bitget terms observation receipt could not be started", safeSupabaseFailureCode(error));
    return NextResponse.json({ error: "The terms observation run could not be recorded.", runId }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  let failureCode: CronRunFailureCode = "internal_failure";
  let failureMessage = "The terms observation did not complete. No snapshots were saved.";
  let failureMetrics: Record<string, number> = { supported_symbols: STOCK_PERP_UNIVERSE.length };
  let failedSymbols: number | null = null;
  try {
    const captures = await Promise.allSettled(STOCK_PERP_UNIVERSE.map(captureOne));
    const failures = captures.filter(result => result.status === "rejected").length;
    if (failures) {
      failureCode = "provider_incomplete";
      failureMessage = "Bitget did not return a complete terms observation. No snapshots were saved.";
      failedSymbols = failures;
      failureMetrics = { supported_symbols: STOCK_PERP_UNIVERSE.length, failed_symbols: failures };
      console.error("Bitget terms observation incomplete", { failedSymbols: failures, supportedSymbols: STOCK_PERP_UNIVERSE.length });
      throw new Error("provider_incomplete");
    }

    const capturedAt = Date.now();
    const inputs: Awaited<ReturnType<typeof captureOne>>[] = [];
    for (const result of captures) {
      if (result.status !== "fulfilled") throw new Error("Terms capture completed without a full supported-symbol set.");
      inputs.push(result.value);
    }
    const rows = createBacktestTermsObservationRows(inputs, capturedAt);
    const { error } = await admin.from("strategy_contract_term_observations").upsert(rows, {
      onConflict: "symbol,capture_date,capture_version",
      ignoreDuplicates: true,
    });
    if (error) {
      failureCode = "database_unavailable";
      failureMessage = "The complete terms observation could not be saved.";
      failureMetrics = { supported_symbols: STOCK_PERP_UNIVERSE.length, symbols_observed: rows.length };
      console.error("Bitget terms observation persistence failed", safeSupabaseFailureCode(error));
      throw new Error("database_unavailable");
    }

    try {
      await recordCronRunEvent(admin, {
        job_name: "strategy-terms-capture",
        run_id: runId,
        event_type: "completed",
        duration_ms: Date.now() - startedAt,
        metrics: { symbols_observed: rows.length },
      });
    } catch (error) {
      failureCode = "database_unavailable";
      failureMessage = "The terms snapshot was saved, but its run receipt could not be recorded.";
      failureMetrics = { supported_symbols: STOCK_PERP_UNIVERSE.length, symbols_observed: rows.length };
      throw error;
    }

    return NextResponse.json({ ok: true, runId, captureVersion: BACKTEST_TERMS_OBSERVATION_VERSION, capturedAt: new Date(capturedAt).toISOString(), captureDate: new Date(capturedAt).toISOString().slice(0, 10), symbolsObserved: rows.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Bitget terms observation failed", safeSupabaseFailureCode(error));
    try {
      await recordCronRunEvent(admin, {
        job_name: "strategy-terms-capture",
        run_id: runId,
        event_type: "failed",
        duration_ms: Date.now() - startedAt,
        metrics: failureMetrics,
        failure_code: failureCode,
      });
    } catch {
      console.error("Bitget terms observation failure receipt could not be recorded", "DATABASE_ERROR");
    }
    return NextResponse.json({ error: failureMessage, ...(failedSymbols === null ? {} : { failedSymbols }), runId }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export const GET = capture;
export const POST = capture;
