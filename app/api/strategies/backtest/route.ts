import { createHash } from "node:crypto";
import { getBitgetAsset, getBitgetCandles, getBitgetHistoricalFunding, getBitgetHistoricalFundingMarkPrices, getBitgetStockPerp, getBitgetStockPerpContractSpecification, getBitgetStockPerpPositionTiers, type AlphaMarketCategory, type CandleInterval } from "@/lib/bitget-market";
import { ALPHA_STRATEGIES, BACKTEST_VARIANT_KEYS, createBacktestVariantLedger, InsufficientBacktestHistoryError, prepareBacktestCandles, runBacktest, runBacktestReferenceBaselines, runCostSensitivity, runRandomEntryPlacebo, runWalkForward, type BacktestExchangeExecution, type StrategyKey, type WalkForwardResult } from "@/lib/backtest";
import { BACKTEST_FUNDING_MAX_AGE_MS, BacktestFundingUnavailableError, BacktestInstrumentEvidenceUnavailableError, validateBacktestFundingSettlements, type BacktestFundingIntervalHours } from "@/lib/backtest-funding";
import { createBacktestExperimentManifest, createBacktestMarketObservation } from "@/lib/backtest-manifest";
import { createClient } from "@/lib/supabase/server";
import { getServerAuthState } from "@/lib/supabase/auth-user";

const intervals = new Set<CandleInterval>(["1H", "4H", "1D"]);
const symbolPattern = /^[A-Z0-9]{2,32}$/;

export async function POST(request: Request) {
  let body: { symbol?: unknown; interval?: unknown; marketCategory?: unknown; researchRunId?: unknown; strategyKey?: unknown; hypothesis?: unknown };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: "Send a valid JSON request." }, { status: 400 }); }
  if (!body || typeof body !== "object") return Response.json({ error: "Send a valid JSON request." }, { status: 400 });
  const symbol = typeof body.symbol === "string" ? body.symbol.trim().toUpperCase() : "";
  const interval = typeof body.interval === "string" ? body.interval.toUpperCase() as CandleInterval : null;
  const marketCategory: AlphaMarketCategory = body.marketCategory === "USDT-FUTURES" ? "USDT-FUTURES" : "SPOT";
  if (body.marketCategory != null && body.marketCategory !== "SPOT" && body.marketCategory !== "USDT-FUTURES") return Response.json({ error: "Choose Reality spot or a US stock perpetual market." }, { status: 400 });
  const researchRunId = typeof body.researchRunId === "string" ? body.researchRunId : null;
  const strategyKey = typeof body.strategyKey === "string" && Object.hasOwn(ALPHA_STRATEGIES, body.strategyKey) ? body.strategyKey as StrategyKey : "sma_trend_v1";
  let hypothesis: { strategyKey: StrategyKey; thesis: string; entryConditions: string[]; exitConditions: string[]; risks: string[]; validationFocus: string } | null = null;
  if (body.hypothesis != null) {
    if (typeof body.hypothesis !== "object" || Array.isArray(body.hypothesis)) return Response.json({ error: "The Alpha hypothesis is invalid." }, { status: 400 });
    const value = body.hypothesis as Record<string, unknown>;
    const cleanText = (item: unknown, max: number) => typeof item === "string" ? item.trim().slice(0, max) : "";
    const cleanList = (item: unknown) => Array.isArray(item) ? item.filter((entry): entry is string => typeof entry === "string").slice(0, 4).map((entry) => entry.trim().slice(0, 180)).filter(Boolean) : [];
    const key = typeof value.strategyKey === "string" ? value.strategyKey as StrategyKey : null;
    const thesis = cleanText(value.thesis, 420);
    const validationFocus = cleanText(value.validationFocus, 300);
    const entryConditions = cleanList(value.entryConditions);
    const exitConditions = cleanList(value.exitConditions);
    if (!key || key !== strategyKey || !Object.hasOwn(ALPHA_STRATEGIES, key) || thesis.length < 20 || !validationFocus || !entryConditions.length || !exitConditions.length) return Response.json({ error: "The Alpha hypothesis does not match the selected implemented rule." }, { status: 400 });
    hypothesis = { strategyKey: key, thesis, validationFocus, entryConditions, exitConditions, risks: cleanList(value.risks) };
  }
  if (researchRunId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(researchRunId)) return Response.json({ error: "The linked research run ID is invalid." }, { status: 400 });
  if (!symbolPattern.test(symbol) || !interval || !intervals.has(interval)) return Response.json({ error: "Choose a valid Bitget market and candle interval." }, { status: 400 });

  const auth = await getServerAuthState();
  if (auth.errorCode) return Response.json({ error: "Tidelight could not verify your sign-in just now. Please retry shortly." }, { status: 503 });
  const { user } = auth;
  if (!user) return Response.json({ error: "Sign in to save and compare backtest runs." }, { status: 401 });
  const supabase = await createClient();
  if (researchRunId) {
    const { data: linkedRun, error: linkedRunError } = await supabase.from("research_runs").select("id").eq("id", researchRunId).maybeSingle();
    if (linkedRunError || !linkedRun) return Response.json({ error: "The linked research note is unavailable in this account." }, { status: 403 });
  }

  try {
    const asset = marketCategory === "SPOT" ? await getBitgetAsset(symbol) : await getBitgetStockPerp(symbol);
    if (!asset) return Response.json({ error: marketCategory === "SPOT" ? "That Reality rToken is not an active Bitget spot market." : "This US stock perpetual is not in the supported, currently active Bitget contract set." }, { status: 404 });
    if (marketCategory === "SPOT" && !asset.isReality) return Response.json({ error: "Choose a verified Reality rToken, for example RNVDAUSDT." }, { status: 422 });
    const evaluatedAt = Date.now();
    if (marketCategory === "USDT-FUTURES" && interval !== "4H") throw new BacktestFundingUnavailableError("Funding-aware stock-perpetual replay currently requires 4-hour candles with complete Bitget settlement history.");
    const fetchedCandles = await getBitgetCandles(symbol, interval, 1000, marketCategory);
    const eligibleCandles = marketCategory === "USDT-FUTURES"
      ? fetchedCandles.filter(candle => candle.timestamp >= evaluatedAt - BACKTEST_FUNDING_MAX_AGE_MS)
      : fetchedCandles;
    const candles = prepareBacktestCandles(eligibleCandles, interval, evaluatedAt);
    let fundingSettlements: Awaited<ReturnType<typeof getBitgetHistoricalFunding>>["settlements"] | undefined;
    let fundingIntervalHours: BacktestFundingIntervalHours | undefined;
    let fundingReceivedAt: number | undefined;
    let fundingMarkProviderTimestamp: number | undefined;
    let fundingMarkReceivedAt: number | undefined;
    let contractSpecification: Awaited<ReturnType<typeof getBitgetStockPerpContractSpecification>> | undefined;
    let riskMarkCandles: Awaited<ReturnType<typeof getBitgetHistoricalFundingMarkPrices>>["candles"] | undefined;
    let riskMarkProviderTimestamp: number | undefined;
    let riskMarkReceivedAt: number | undefined;
    let positionTierCapture: Awaited<ReturnType<typeof getBitgetStockPerpPositionTiers>> | undefined;
    let exchangeExecution: BacktestExchangeExecution | undefined;
    if (marketCategory === "USDT-FUTURES") {
      const coverageStart = candles[50]?.timestamp + 4 * 60 * 60 * 1000;
      const coverageEnd = candles.at(-1)!.timestamp + 4 * 60 * 60 * 1000;
      const archive = await getBitgetHistoricalFunding(symbol, coverageStart, coverageEnd);
      fundingSettlements = archive.settlements;
      fundingIntervalHours = archive.settlementIntervalHours;
      fundingReceivedAt = archive.receivedAt;
      if (!validateBacktestFundingSettlements(fundingSettlements, candles, interval, evaluatedAt, fundingIntervalHours)) throw new BacktestFundingUnavailableError("Bitget funding history does not completely cover the captured settlement schedule for this 4-hour replay. No price-only fallback was saved.");
      let markArchive: Awaited<ReturnType<typeof getBitgetHistoricalFundingMarkPrices>>;
      let contractCapture: Awaited<ReturnType<typeof getBitgetStockPerpContractSpecification>>;
      let tierCapture: Awaited<ReturnType<typeof getBitgetStockPerpPositionTiers>>;
      try {
        [markArchive, contractCapture, tierCapture] = await Promise.all([
          getBitgetHistoricalFundingMarkPrices(symbol, fundingSettlements, candles[50].timestamp, candles.at(-1)!.timestamp),
          getBitgetStockPerpContractSpecification(symbol),
          getBitgetStockPerpPositionTiers(symbol),
        ]);
      } catch {
        throw new BacktestInstrumentEvidenceUnavailableError("Bitget did not return a complete historical mark archive, contract specification, and maintenance-margin tier schedule. No perpetual result was saved; retry when all captures are available.");
      }
      if (contractCapture.specification.fundInterval !== String(fundingIntervalHours)) throw new BacktestInstrumentEvidenceUnavailableError("Bitget's contract specification and funding-history schedule changed during capture. Retry to obtain one consistent instrument snapshot.");
      if (markArchive.marks.length !== fundingSettlements.length || markArchive.marks.some((mark, index) => mark.fundingTimestamp !== fundingSettlements![index].timestamp)) throw new BacktestInstrumentEvidenceUnavailableError("Bitget historical mark-price coverage does not align with every captured funding settlement.");
      fundingSettlements = fundingSettlements.map((settlement, index) => ({ ...settlement, markPrice: markArchive.marks[index].close, markCandleTimestamp: markArchive.marks[index].candleTimestamp }));
      fundingMarkProviderTimestamp = markArchive.providerTimestamp;
      fundingMarkReceivedAt = markArchive.receivedAt;
      contractSpecification = contractCapture;
      riskMarkCandles = markArchive.candles;
      riskMarkProviderTimestamp = markArchive.providerTimestamp;
      riskMarkReceivedAt = markArchive.receivedAt;
      positionTierCapture = tierCapture;
      if (riskMarkCandles.length !== candles.length - 50 || riskMarkCandles.some((mark, index) => mark.timestamp !== candles[index + 50].timestamp)) throw new BacktestInstrumentEvidenceUnavailableError("Bitget historical mark OHLC coverage does not align with every candle used by the 1× margin replay.");
      exchangeExecution = { contractSpecification: contractCapture.specification, positionTiers: tierCapture.tiers, markCandles: riskMarkCandles, leverage: 1 };
      if (!validateBacktestFundingSettlements(fundingSettlements, candles, interval, evaluatedAt, fundingIntervalHours, true)) throw new BacktestInstrumentEvidenceUnavailableError("The archived mark prices do not fully match the captured funding schedule. No price-only fallback was saved.");
    }
    const result = runBacktest(symbol, interval, candles, evaluatedAt, strategyKey, fundingSettlements, fundingIntervalHours, exchangeExecution);
    const variantLedger = createBacktestVariantLedger(BACKTEST_VARIANT_KEYS.map(key => ({ strategyKey: key, result: key === strategyKey ? result : runBacktest(symbol, interval, candles, evaluatedAt, key, fundingSettlements, fundingIntervalHours, exchangeExecution) })), strategyKey);
    let walkForward: WalkForwardResult | null = null;
    let walkForwardStatus = "";
    try { walkForward = runWalkForward(symbol, interval, candles, evaluatedAt, strategyKey, fundingSettlements, fundingIntervalHours, exchangeExecution); }
    catch (error) { walkForwardStatus = error instanceof Error ? error.message : "More completed history is required for rolling windows."; }
    const costSensitivity = runCostSensitivity(symbol, interval, candles, evaluatedAt, strategyKey, fundingSettlements, fundingIntervalHours, exchangeExecution);
    const momentumResult = strategyKey === "channel_breakout_v1" ? result : runBacktest(symbol, interval, candles, evaluatedAt, "channel_breakout_v1", fundingSettlements, fundingIntervalHours, exchangeExecution);
    const benchmarks = {
      ...runBacktestReferenceBaselines(candles, result.splitIndex, candles.length, fundingSettlements, fundingIntervalHours, evaluatedAt, exchangeExecution),
      momentum: { strategyKey: "channel_breakout_v1" as const, returnPct: momentumResult.test.totalReturnPct, maxDrawdownPct: momentumResult.test.maxDrawdownPct, trades: momentumResult.test.trades },
      randomEntry: runRandomEntryPlacebo(candles, interval, evaluatedAt, strategyKey, result.test.totalReturnPct, 100, fundingSettlements, fundingIntervalHours, exchangeExecution),
    };
    const candleHash = createHash("sha256").update(JSON.stringify(candles)).digest("hex");
    const assetKind = marketCategory === "SPOT" ? asset.kind : "stock-perpetual";
    const experimentManifest = createBacktestExperimentManifest({
      symbol,
      marketCategory,
      interval,
      assetName: asset.name,
      assetKind,
      strategyKey: result.strategyKey,
      candles,
      splitIndex: result.splitIndex,
      trainStart: result.trainStart,
      capturedAt: evaluatedAt,
      providerTimestamp: asset.providerTimestamp,
      feeBpsPerSide: result.parameters.feeBpsPerSide,
      slippageBpsPerSide: result.parameters.slippageBpsPerSide,
      initialEquity: result.parameters.initialEquity,
      sourceRevision: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      ...(fundingSettlements ? { fundingSettlements, fundingIntervalHours, fundingReceivedAt, fundingMarkProviderTimestamp, fundingMarkReceivedAt, contractSpecification } : {}),
      ...(exchangeExecution ? { riskMarkCandles, riskMarkProviderTimestamp, riskMarkReceivedAt, positionTierCapture } : {}),
    });
    const marketObservation = createBacktestMarketObservation({ asset, candles, interval, capturedAt: evaluatedAt });
    const replayParameters = { ...result.parameters, marketCategory, experimentManifest, variantLedger, ...(fundingSettlements ? { fundingSettlements, fundingIntervalHours, fundingReceivedAt, fundingMarkReceivedAt, contractSpecificationReceivedAt: contractSpecification?.receivedAt } : {}), ...(exchangeExecution ? { riskMarkCandles, riskMarkReceivedAt, positionTierReceivedAt: positionTierCapture?.receivedAt } : {}), ...(hypothesis ? { hypothesis } : {}) };
    const { data, error } = await supabase.from("strategy_backtest_runs").insert({
      user_id: user.id,
      symbol,
      interval,
      strategy_key: result.strategyKey,
      parameters: { ...replayParameters, marketObservation: marketObservation.observation, marketObservationDigest: marketObservation.digest, candleHash, assetName: asset.name, assetKind, walkForward, walkForwardStatus, costSensitivity, benchmarks, researchRunId },
      train_metrics: result.train,
      test_metrics: result.test,
      data_start: new Date(result.dataStart).toISOString(),
      data_end: new Date(result.dataEnd).toISOString(),
      candle_count: result.candleCount,
      candles,
    }).select("id, created_at").single();
    if (error) {
      console.error("Backtest persistence failed", error.code);
      return Response.json({ error: "The run completed, but could not be saved. Please try again." }, { status: 503 });
    }
    return Response.json({ run: { ...result, parameters: replayParameters, id: data.id, runId: data.id, createdAt: data.created_at, assetName: asset.name, assetKind, candleHash, candles, ...(fundingSettlements ? { fundingSettlements, fundingIntervalHours } : {}), walkForward, walkForwardStatus, costSensitivity, benchmarks, researchRunId, providerTimestamp: asset.providerTimestamp, experimentManifest, marketObservation: marketObservation.observation, marketObservationDigest: marketObservation.digest, sessionHours: asset.tradingSessions, weekendTradable: asset.weekendTradable } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backtest unavailable.";
    if (error instanceof BacktestFundingUnavailableError) return Response.json({ error: message, code: error.code }, { status: 422, headers: { "Cache-Control": "no-store" } });
    if (error instanceof BacktestInstrumentEvidenceUnavailableError) return Response.json({ error: message, code: error.code }, { status: 422, headers: { "Cache-Control": "no-store" } });
    if (error instanceof InsufficientBacktestHistoryError) {
      console.info("Strategy backtest history insufficient", { symbol, interval, marketCategory, message: message.slice(0, 180) });
      return Response.json({ error: message, code: error.code }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
    console.error("Strategy backtest failed", { symbol, interval, marketCategory, message: message.slice(0, 180) });
    return Response.json({ error: "Bitget could not return enough usable candles for this market. Retry shortly; no result was stored." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
