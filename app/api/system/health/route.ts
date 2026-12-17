import { randomUUID } from "node:crypto";
import { getBitgetMarketUniverse, getBitgetStockPerpTickerSnapshot } from "@/lib/bitget-market";
import { MARKET_QUOTE_STALE_AFTER_MS, summarizeInstrumentFreshness } from "@/lib/instrument-identity";

export const dynamic = "force-dynamic";

function combineMarketStates(spotState: string, stockPerpetualState: string) {
  if (spotState === "stale") return "stale";
  if (spotState === "available" && stockPerpetualState === "available") return "available";
  if (spotState === "unavailable" && stockPerpetualState === "unavailable") return "unavailable";
  if (spotState === "unverified" && stockPerpetualState === "unavailable") return "unverified";
  return "degraded";
}

export async function GET() {
  const runId = randomUUID();
  const started = performance.now();
  const spotRefresh = { usedFallback: false };
  const stockPerpetualRefresh = { usedFallback: false };
  const [marketResult, stockPerpetualResult] = await Promise.allSettled([
    getBitgetMarketUniverse(spotRefresh),
    getBitgetStockPerpTickerSnapshot(stockPerpetualRefresh),
  ]);
  const evaluatedAtMs = Date.now();
  const market = marketResult.status === "fulfilled" ? marketResult.value : null;
  const stockPerpetuals = stockPerpetualResult.status === "fulfilled" ? stockPerpetualResult.value : null;

  const ageMs = market ? Math.max(0, evaluatedAtMs - market.generatedAt) : null;
  const quoteFreshness = market ? summarizeInstrumentFreshness(
    market.assets.map(asset => typeof asset.lastPrice === "number" && Number.isFinite(asset.lastPrice) && asset.lastPrice > 0 ? asset.providerTimestamp : null),
    evaluatedAtMs,
    market.staleAfterMs,
  ) : null;
  const spotState = !market || !quoteFreshness
    ? "unavailable"
    : (ageMs ?? 0) > market.staleAfterMs || quoteFreshness.state === "stale"
      ? "stale"
      : quoteFreshness.state === "unverified"
        ? "unverified"
        : quoteFreshness.state === "partial" || spotRefresh.usedFallback
          ? "degraded"
          : "available";

  const stockPerpetualQuoteFreshness = stockPerpetuals ? summarizeInstrumentFreshness(
    stockPerpetuals.assets.map(asset => typeof asset.lastPrice === "number" && Number.isFinite(asset.lastPrice) && asset.lastPrice > 0 ? asset.providerTimestamp : null),
    evaluatedAtMs,
    MARKET_QUOTE_STALE_AFTER_MS,
  ) : null;
  const availablePerpetuals = stockPerpetuals?.assets.filter(asset => typeof asset.lastPrice === "number" && Number.isFinite(asset.lastPrice) && asset.lastPrice > 0).length ?? 0;
  const stockPerpetualState = !stockPerpetuals || !stockPerpetualQuoteFreshness
    ? "unavailable"
    : stockPerpetualQuoteFreshness.state === "stale"
      ? "stale"
      : stockPerpetualQuoteFreshness.state === "unverified"
        ? "unverified"
        : stockPerpetualQuoteFreshness.state === "partial" || availablePerpetuals < stockPerpetuals.expected || stockPerpetualRefresh.usedFallback
          ? "degraded"
          : "available";

  const state = combineMarketStates(spotState, stockPerpetualState);

  return Response.json({
    runId,
    checkedAt: new Date().toISOString(),
    requestMs: Math.round(performance.now() - started),
    deployment: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? "local",
    providers: {
      bitget: {
        state,
        ageMs,
        staleAfterMs: market?.staleAfterMs ?? 120_000,
        assets: market?.coverage.total ?? 0,
        reality: market?.coverage.rTokens ?? 0,
        quoteFreshness,
        sessionMetadata: market?.marketSessionStatus ?? "unavailable",
        assetMetadata: market?.metadataStatus ?? "unavailable",
        spot: { state: spotState, ageMs, staleAfterMs: market?.staleAfterMs ?? 120_000, quoteFreshness },
        stockPerpetuals: {
          state: stockPerpetualState,
          available: availablePerpetuals,
          expected: stockPerpetuals?.expected ?? 0,
          ageMs: stockPerpetuals ? Math.max(0, evaluatedAtMs - stockPerpetuals.generatedAt) : null,
          staleAfterMs: MARKET_QUOTE_STALE_AFTER_MS,
          quoteFreshness: stockPerpetualQuoteFreshness,
        },
      },
      qwen: { state: process.env.BITGET_QWEN_API_KEY ? "configured" : "not_configured" },
      supabase: { state: process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ? "configured" : "not_configured" },
      nightwatchScheduler: { state: process.env.CRON_SECRET && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY) ? "configured" : "setup_required" },
    },
  }, { headers: { "Cache-Control": "private, no-store" } });
}
