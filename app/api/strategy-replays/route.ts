import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerAuthState } from "@/lib/supabase/auth-user";
import { verifyBacktestExperimentManifest } from "@/lib/backtest-manifest";
import type { BacktestFundingSettlement } from "@/lib/backtest-funding";
import type { BitgetHistoricalMarkCandle, MarketCandle } from "@/lib/bitget-market";

export const dynamic = "force-dynamic";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const auth = await getServerAuthState();
  if (auth.errorCode) return NextResponse.json({ error: "Tidelight could not verify your sign-in just now. Please retry shortly." }, { status: 503 });
  const { user } = auth;
  if (!user) return NextResponse.json({ error: "Sign in to publish a strategy replay." }, { status: 401 });
  const db = await createClient();
  let body: { runId?: unknown };
  try { body = await request.json() as typeof body; } catch { return NextResponse.json({ error: "Send a valid strategy run." }, { status: 400 }); }
  const runId = typeof body.runId === "string" && uuid.test(body.runId) ? body.runId : "";
  if (!runId) return NextResponse.json({ error: "A saved strategy run is required." }, { status: 400 });
  const { data: run, error: runError } = await db.from("strategy_backtest_runs").select("id,symbol,interval,strategy_key,parameters,train_metrics,test_metrics,data_start,data_end,candle_count,candles,created_at").eq("id", runId).eq("user_id", user.id).maybeSingle();
  if (runError || !run) return NextResponse.json({ error: "That saved strategy run is unavailable." }, { status: 404 });
  const params = run.parameters && typeof run.parameters === "object" && !Array.isArray(run.parameters) ? run.parameters as Record<string, unknown> : {};
  const publicParameters = { ...params };
  delete publicParameters.researchRunId;
  delete publicParameters.marketObservation;
  delete publicParameters.marketObservationDigest;
  const candles = Array.isArray(run.candles) ? run.candles : [];
  const fundingSettlements = Array.isArray(params.fundingSettlements) ? params.fundingSettlements as BacktestFundingSettlement[] : undefined;
  const riskMarkCandles = Array.isArray(params.riskMarkCandles) ? params.riskMarkCandles as BitgetHistoricalMarkCandle[] : undefined;
  if (!candles.length || candles.length > 1000 || typeof params.candleHash !== "string" || !/^[0-9a-f]{64}$/i.test(params.candleHash)) return NextResponse.json({ error: "This run does not contain a complete reproducible candle archive." }, { status: 422 });
  const experimentManifest = params.experimentManifest ?? null;
  if (experimentManifest !== null && !verifyBacktestExperimentManifest(experimentManifest, candles as MarketCandle[], fundingSettlements, riskMarkCandles)) return NextResponse.json({ error: "The archived candles or instrument evidence do not match this experiment manifest." }, { status: 422 });
  if (experimentManifest !== null) {
    const manifestIdentity = experimentManifest as { instrument?: { symbol?: unknown; marketCategory?: unknown; interval?: unknown; assetName?: unknown; assetKind?: unknown }; strategy?: { key?: unknown }; execution?: { initialEquity?: unknown; feeBpsPerSide?: unknown; slippageBpsPerSide?: unknown }; dataset?: { funding?: { receivedAt?: unknown; settlementIntervalHours?: unknown }; markPrices?: { receivedAt?: unknown }; contractSpecification?: { receivedAt?: unknown }; riskMarkCandles?: { receivedAt?: unknown }; positionTiers?: { receivedAt?: unknown } } };
    if (manifestIdentity.instrument?.symbol !== run.symbol
      || String(manifestIdentity.instrument?.interval).toUpperCase() !== String(run.interval).toUpperCase()
      || manifestIdentity.strategy?.key !== run.strategy_key
      || manifestIdentity.instrument?.marketCategory !== params.marketCategory
      || manifestIdentity.instrument?.assetName !== (typeof params.assetName === "string" ? params.assetName.slice(0, 160) : run.symbol)
      || manifestIdentity.instrument?.assetKind !== params.assetKind
      || manifestIdentity.execution?.initialEquity !== params.initialEquity
      || manifestIdentity.execution?.feeBpsPerSide !== params.feeBpsPerSide
      || manifestIdentity.execution?.slippageBpsPerSide !== params.slippageBpsPerSide
      || (manifestIdentity.dataset?.funding && manifestIdentity.dataset.funding.receivedAt !== params.fundingReceivedAt)
      || (manifestIdentity.dataset?.funding && manifestIdentity.dataset.funding.settlementIntervalHours !== params.fundingIntervalHours)
      || (manifestIdentity.dataset?.markPrices && manifestIdentity.dataset.markPrices.receivedAt !== params.fundingMarkReceivedAt)
      || (manifestIdentity.dataset?.contractSpecification && manifestIdentity.dataset.contractSpecification.receivedAt !== params.contractSpecificationReceivedAt)
      || (manifestIdentity.dataset?.riskMarkCandles && manifestIdentity.dataset.riskMarkCandles.receivedAt !== params.riskMarkReceivedAt)
      || (manifestIdentity.dataset?.positionTiers && manifestIdentity.dataset.positionTiers.receivedAt !== params.positionTierReceivedAt)
      || run.candle_count !== (experimentManifest as { dataset: { rowCount: number } }).dataset.rowCount
      || Date.parse(run.data_start) !== (experimentManifest as { dataset: { firstTimestamp: number } }).dataset.firstTimestamp
      || Date.parse(run.data_end) !== (experimentManifest as { dataset: { lastTimestamp: number } }).dataset.lastTimestamp) {
      return NextResponse.json({ error: "The saved strategy run identity does not match its experiment manifest." }, { status: 422 });
    }
  }
  const payload = {
    schemaVersion: 1,
    run: { id: run.id, symbol: run.symbol, interval: run.interval, strategyKey: run.strategy_key, parameters: publicParameters, dataStart: run.data_start, dataEnd: run.data_end, candleCount: run.candle_count, candleHash: params.candleHash, createdAt: run.created_at },
    experimentManifest,
    asset: { name: typeof params.assetName === "string" ? params.assetName.slice(0, 160) : run.symbol, kind: typeof params.assetKind === "string" ? params.assetKind.slice(0, 48) : "unknown" },
    train: run.train_metrics,
    holdout: run.test_metrics,
    candles,
    notice: "Public historical simulation. Candles and assumptions are archived for reproduction; this is not a forecast, investment recommendation, or live execution record.",
  };
  if (Buffer.byteLength(JSON.stringify(payload), "utf8") > 600_000) return NextResponse.json({ error: "This archived run is too large to publish safely." }, { status: 413 });
  const admin = createAdminClient();
  const now = new Date().toISOString();
  const { data: existing } = await admin.from("public_strategy_replays").select("public_id,expires_at").eq("user_id", user.id).eq("strategy_run_id", runId).is("revoked_at", null).gt("expires_at", now).maybeSingle();
  if (existing) return NextResponse.json({ url: `/strategy-replay/${existing.public_id}`, expiresAt: existing.expires_at }, { headers: { "Cache-Control": "no-store" } });
  await admin.from("public_strategy_replays").update({ revoked_at: now }).eq("user_id", user.id).eq("strategy_run_id", runId).is("revoked_at", null).lte("expires_at", now);
  const expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const { data: replay, error } = await admin.from("public_strategy_replays").insert({ user_id: user.id, strategy_run_id: runId, payload, expires_at: expiresAt }).select("public_id,expires_at").single();
  if (error || !replay) return NextResponse.json({ error: "The public strategy replay could not be created." }, { status: 503 });
  return NextResponse.json({ url: `/strategy-replay/${replay.public_id}`, expiresAt: replay.expires_at }, { headers: { "Cache-Control": "no-store" } });
}
