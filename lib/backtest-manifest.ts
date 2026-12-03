import { createHash } from "node:crypto";
import type { AlphaMarketCategory, BitgetHistoricalMarkCandle, BitgetStockPerpContractCapture, BitgetStockPerpPositionTierCapture, CandleInterval, MarketAsset, MarketCandle } from "@/lib/bitget-market";
import { fingerprintBacktestFunding, fingerprintBacktestFundingMarks, fingerprintBacktestFundedSettlements, validateBacktestFundingSettlements, type BacktestFundingIntervalHours, type BacktestFundingSettlement } from "./backtest-funding.ts";

export const BACKTEST_ENGINE_VERSION = "alpha-backtest-v1" as const;
export const BACKTEST_FUNDED_ENGINE_VERSION = "alpha-backtest-v2" as const;
export const BACKTEST_MARKED_ENGINE_VERSION = "alpha-backtest-v3" as const;
export const BACKTEST_EXCHANGE_ENGINE_VERSION = "alpha-backtest-v4" as const;

export type BacktestExperimentManifest = {
  schemaVersion: 1 | 2 | 3 | 4;
  engine: { name: "tidelight-alpha-backtest"; version: typeof BACKTEST_ENGINE_VERSION | typeof BACKTEST_FUNDED_ENGINE_VERSION | typeof BACKTEST_MARKED_ENGINE_VERSION | typeof BACKTEST_EXCHANGE_ENGINE_VERSION; sourceRevision: string | null };
  strategy: { key: string; version: string };
  instrument: { symbol: string; marketCategory: AlphaMarketCategory; interval: CandleInterval; assetName: string; assetKind: string };
  dataset: {
    provider: "Bitget";
    fingerprint: { algorithm: "SHA-256"; encoding: "ohlcv-v1"; value: string };
    rowCount: number;
    firstTimestamp: number;
    lastTimestamp: number;
    capturedAt: number;
    providerTimestamp: number | null;
    funding?: {
      provider: "Bitget";
      endpoint: "/api/v2/mix/market/history-fund-rate";
      fingerprint: { algorithm: "SHA-256"; encoding: "settlement-v1" | "settlement-mark-v1"; value: string };
      rowCount: number;
      coverageStart: number;
      coverageEnd: number;
      receivedAt: number;
      settlementIntervalHours: BacktestFundingIntervalHours;
      markPriceProxy?: "4H-candle-close";
      markPriceSource?: "historical-4h-mark-candle-close";
    };
    markPrices?: {
      provider: "Bitget";
      endpoint: "/api/v2/mix/market/history-mark-candles";
      fingerprint: { algorithm: "SHA-256"; encoding: "mark-settlement-v1"; value: string };
      rowCount: number;
      coverageStart: number;
      coverageEnd: number;
      providerTimestamp: number;
      receivedAt: number;
      granularity: "4H";
      priceField: "close";
      alignment: "preceding-candle-close-at-settlement";
    };
    contractSpecification?: {
      provider: "Bitget";
      endpoint: "/api/v2/mix/market/contracts";
      fingerprint: { algorithm: "SHA-256"; encoding: "stock-perpetual-contract-v1"; value: string };
      providerTimestamp: number;
      receivedAt: number;
      specification: BitgetStockPerpContractCapture["specification"];
    };
    riskMarkCandles?: {
      provider: "Bitget";
      endpoint: "/api/v2/mix/market/history-mark-candles";
      fingerprint: { algorithm: "SHA-256"; encoding: "mark-candles-ohlc-v1"; value: string };
      rowCount: number;
      coverageStart: number;
      coverageEnd: number;
      providerTimestamp: number;
      receivedAt: number;
      granularity: "4H";
      priceFields: "OHLC";
    };
    positionTiers?: {
      provider: "Bitget";
      endpoint: "/api/v2/mix/market/query-position-lever";
      fingerprint: { algorithm: "SHA-256"; encoding: "position-tiers-v1"; value: string };
      rowCount: number;
      providerTimestamp: number;
      receivedAt: number;
      tiers: BitgetStockPerpPositionTierCapture["tiers"];
    };
  };
  split: { trainStart: number; trainEnd: number; holdoutStart: number; holdoutEnd: number; splitIndex: number };
  execution: {
    initialEquity: number;
    feeBpsPerSide: number;
    slippageBpsPerSide: number;
    positionModel: "long_cash" | "long_perpetual";
    leverage: 1;
    funding: "excluded" | "not_applicable" | "historical_settlements_included";
    feeModel?: "captured_taker_fee_rate";
    quantityRounding?: "down_to_size_multiplier";
    priceRounding?: "adverse_tick_after_slippage";
    marginModel?: "isolated_one_way";
    liquidationModel?: "4h_mark_low_full_position";
  };
  integrity: { algorithm: "SHA-256"; manifestDigest: string };
};

export type BacktestMarketObservation = {
  capturedAt: number;
  quoteCurrency: string | null;
  instrumentStatus: string | null;
  providerTimestamp: number | null;
  receivedAt: number | null;
  candleProviderTimestamp: number | null;
  interval: CandleInterval;
  timestampTimezone: "UTC";
  candleFinality: "closed_by_interval_at_capture";
  marketSessionStatus: "available" | "unavailable";
  tradingSessions: string[];
  weekendTradable: boolean | null;
  marketSession: BacktestMarketSession | null;
};

type BacktestMarketSession = {
  market: string;
  daylightType: string | null;
  schedule: Array<{ state: string; timeZone: string; startTime: string; endTime: string }>;
};

type ManifestInput = {
  symbol: string;
  marketCategory: AlphaMarketCategory;
  interval: CandleInterval;
  assetName: string;
  assetKind: string;
  strategyKey: string;
  candles: MarketCandle[];
  splitIndex: number;
  trainStart: number;
  capturedAt: number;
  providerTimestamp: number | null;
  feeBpsPerSide: number;
  slippageBpsPerSide: number;
  initialEquity: number;
  sourceRevision: string | null;
  fundingSettlements?: BacktestFundingSettlement[];
  fundingIntervalHours?: BacktestFundingIntervalHours;
  fundingReceivedAt?: number;
  fundingMarkProviderTimestamp?: number;
  fundingMarkReceivedAt?: number;
  contractSpecification?: BitgetStockPerpContractCapture;
  riskMarkCandles?: BitgetHistoricalMarkCandle[];
  riskMarkProviderTimestamp?: number;
  riskMarkReceivedAt?: number;
  positionTierCapture?: BitgetStockPerpPositionTierCapture;
};

function canonicalRows(candles: MarketCandle[]) {
  return candles.map((candle) => [
    candle.timestamp,
    candle.open,
    candle.high,
    candle.low,
    candle.close,
    candle.volume ?? null,
    candle.turnover ?? null,
  ]);
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function fingerprintBacktestContractSpecification(capture: BitgetStockPerpContractCapture) {
  return createHash("sha256").update(stableJson(capture.specification)).digest("hex");
}

function fingerprintBacktestRiskMarkCandles(candles: BitgetHistoricalMarkCandle[]) {
  return createHash("sha256").update(JSON.stringify(candles.map(candle => [candle.timestamp, candle.open, candle.high, candle.low, candle.close]))).digest("hex");
}

function fingerprintBacktestPositionTiers(tiers: BitgetStockPerpPositionTierCapture["tiers"]) {
  return createHash("sha256").update(stableJson(tiers)).digest("hex");
}

function validProviderDecimal(value: unknown, { positive = false, max = Number.MAX_VALUE, optional = false } = {}) {
  if (optional && value === null) return true;
  if (typeof value !== "string" || !/^(?:\d+)(?:\.\d+)?$/.test(value)) return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= (positive ? Number.MIN_VALUE : 0) && number <= max;
}

function validContractSpecificationCapture(
  value: BitgetStockPerpContractCapture | undefined,
  symbol: string,
  capturedAt: number,
  fundingIntervalHours: BacktestFundingIntervalHours | undefined,
): value is BitgetStockPerpContractCapture {
  if (!value || !value.specification || !Number.isSafeInteger(value.providerTimestamp) || value.providerTimestamp <= 0 || !Number.isSafeInteger(value.receivedAt) || value.receivedAt < capturedAt) return false;
  const spec = value.specification;
  return spec.symbol === symbol
    && typeof spec.baseCoin === "string" && spec.baseCoin.length > 0 && spec.symbol === `${spec.baseCoin}${spec.quoteCoin}`
    && spec.quoteCoin === "USDT"
    && validProviderDecimal(spec.makerFeeRate, { max: 1 })
    && validProviderDecimal(spec.takerFeeRate, { max: 1 })
    && validProviderDecimal(spec.minTradeNum, { positive: true })
    && validProviderDecimal(spec.minTradeUSDT, { positive: true })
    && validProviderDecimal(spec.priceEndStep, { positive: true })
    && /^(?:0|[1-9]\d*)$/.test(spec.pricePlace) && Number(spec.pricePlace) <= 18
    && /^(?:0|[1-9]\d*)$/.test(spec.volumePlace) && Number(spec.volumePlace) <= 18
    && validProviderDecimal(spec.sizeMultiplier, { positive: true })
    && validProviderDecimal(spec.maxOrderQty, { optional: true })
    && validProviderDecimal(spec.maxMarketOrderQty, { optional: true })
    && validProviderDecimal(spec.minLever, { positive: true, max: 1000 })
    && validProviderDecimal(spec.maxLever, { positive: true, max: 1000 })
    && Number(spec.maxLever) >= Number(spec.minLever)
    && validProviderDecimal(spec.openCostUpRatio, { max: 1 })
    && validProviderDecimal(spec.posLimit, { max: 1 })
    && Array.isArray(spec.supportMarginCoins) && spec.supportMarginCoins.includes("USDT")
    && spec.symbolType === "perpetual" && spec.symbolStatus === "normal"
    && spec.fundInterval === String(fundingIntervalHours)
    && (spec.isRwa === null || typeof spec.isRwa === "string");
}

function validPositionTierCapture(value: BitgetStockPerpPositionTierCapture | undefined, symbol: string, capturedAt: number): value is BitgetStockPerpPositionTierCapture {
  if (!value || !Array.isArray(value.tiers) || !value.tiers.length || !Number.isSafeInteger(value.providerTimestamp) || value.providerTimestamp <= 0 || !Number.isSafeInteger(value.receivedAt) || value.receivedAt < capturedAt || value.providerTimestamp > value.receivedAt + 5_000) return false;
  return value.tiers.every((tier, index) => tier.symbol === symbol && tier.level === String(index + 1)
    && validProviderDecimal(tier.startUnit) && validProviderDecimal(tier.endUnit, { positive: true })
    && validProviderDecimal(tier.leverage, { positive: true, max: 1000 }) && Number(tier.leverage) >= 1
    && validProviderDecimal(tier.keepMarginRate, { positive: true, max: 1 }) && Number(tier.keepMarginRate) < 1
    && Number(tier.endUnit) > Number(tier.startUnit) && Number(tier.startUnit) === (index ? Number(value.tiers[index - 1].endUnit) : 0));
}

function validRiskMarkCandles(candles: BitgetHistoricalMarkCandle[] | undefined, ordered: MarketCandle[], providerTimestamp: number | undefined, receivedAt: number | undefined, capturedAt: number) {
  if (!Array.isArray(candles) || candles.length !== ordered.length - 50 || !Number.isSafeInteger(providerTimestamp) || providerTimestamp! <= 0 || !Number.isSafeInteger(receivedAt) || receivedAt! < capturedAt || providerTimestamp! > receivedAt! + 5_000) return false;
  return candles.every((mark, index) => {
    const candle = ordered[index + 50];
    return mark.timestamp === candle.timestamp && [mark.open, mark.high, mark.low, mark.close].every(price => Number.isFinite(price) && price > 0)
      && mark.high >= Math.max(mark.open, mark.close, mark.low) && mark.low <= Math.min(mark.open, mark.close, mark.high);
  });
}

export function fingerprintBacktestCandles(candles: MarketCandle[]) {
  return createHash("sha256").update(JSON.stringify(canonicalRows(candles))).digest("hex");
}

export function createBacktestMarketObservation(input: { asset: MarketAsset; candles: MarketCandle[]; interval: CandleInterval; capturedAt: number }) {
  const asset = input.asset;
  const intervalDuration = input.interval === "15m" ? 15 * 60_000 : input.interval === "1H" ? 60 * 60_000 : input.interval === "4H" ? 4 * 60 * 60_000 : 24 * 60 * 60_000;
  if (!Number.isSafeInteger(input.capturedAt) || input.capturedAt <= 0 || input.candles.some(candle => !Number.isSafeInteger(candle.timestamp) || candle.timestamp + intervalDuration > input.capturedAt)) throw new Error("The market observation can include only candles closed by its capture time.");
  const candleProviderTimestamp = input.candles.length > 0
    && input.candles.every(candle => Number.isSafeInteger(candle.providerTimestamp) && (candle.providerTimestamp ?? 0) > 0 && candle.providerTimestamp === input.candles[0].providerTimestamp)
    ? input.candles[0].providerTimestamp!
    : null;
  const marketSession = asset.marketSession ? {
    market: asset.marketSession.market.slice(0, 24),
    daylightType: typeof asset.marketSession.daylightType === "string" ? asset.marketSession.daylightType.slice(0, 24) : null,
    schedule: asset.marketSession.schedule.slice(0, 16).map(item => ({ state: item.state.slice(0, 40), timeZone: item.timeZone.slice(0, 48), startTime: item.startTime.slice(0, 24), endTime: item.endTime.slice(0, 24) })),
  } : null;
  const observation: BacktestMarketObservation = {
    capturedAt: input.capturedAt,
    quoteCurrency: typeof asset.quoteCoin === "string" ? asset.quoteCoin.slice(0, 16) : null,
    instrumentStatus: typeof asset.instrumentStatus === "string" ? asset.instrumentStatus.slice(0, 40) : null,
    providerTimestamp: Number.isSafeInteger(asset.providerTimestamp) && (asset.providerTimestamp ?? 0) > 0 ? asset.providerTimestamp! : null,
    receivedAt: Number.isSafeInteger(asset.receivedAt) && (asset.receivedAt ?? 0) > 0 ? asset.receivedAt! : null,
    candleProviderTimestamp,
    interval: input.interval,
    timestampTimezone: "UTC",
    candleFinality: "closed_by_interval_at_capture",
    marketSessionStatus: asset.marketSessionStatus === "available" ? "available" : "unavailable",
    tradingSessions: asset.tradingSessions.filter(value => typeof value === "string").slice(0, 16).map(value => value.slice(0, 48)),
    weekendTradable: typeof asset.weekendTradable === "boolean" ? asset.weekendTradable : null,
    marketSession,
  };
  return { observation, digest: createHash("sha256").update(stableJson(observation)).digest("hex") };
}

export function verifyBacktestMarketObservation(value: unknown, digest: unknown, candles?: MarketCandle[]): value is BacktestMarketObservation {
  const observation = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  if (!observation || typeof digest !== "string" || !/^[0-9a-f]{64}$/i.test(digest)) return false;
  const hasOnlyKeys = (record: Record<string, unknown>, keys: string[]) => Object.keys(record).length === keys.length && Object.keys(record).every(key => keys.includes(key));
  if (!hasOnlyKeys(observation, ["capturedAt", "quoteCurrency", "instrumentStatus", "providerTimestamp", "receivedAt", "candleProviderTimestamp", "interval", "timestampTimezone", "candleFinality", "marketSessionStatus", "tradingSessions", "weekendTradable", "marketSession"])) return false;
  const positiveTimestamp = (timestamp: unknown) => timestamp === null || (Number.isSafeInteger(timestamp) && (timestamp as number) > 0);
  if (!Number.isSafeInteger(observation.capturedAt) || (observation.capturedAt as number) <= 0
    || !["UTC"].includes(String(observation.timestampTimezone))
    || !["15m", "1H", "4H", "1D"].includes(String(observation.interval))
    || observation.candleFinality !== "closed_by_interval_at_capture"
    || !["available", "unavailable"].includes(String(observation.marketSessionStatus))
    || !positiveTimestamp(observation.providerTimestamp)
    || !positiveTimestamp(observation.receivedAt)
    || !positiveTimestamp(observation.candleProviderTimestamp)
    || (observation.quoteCurrency !== null && (typeof observation.quoteCurrency !== "string" || observation.quoteCurrency.length > 16))
    || (observation.instrumentStatus !== null && (typeof observation.instrumentStatus !== "string" || observation.instrumentStatus.length > 40))
    || !Array.isArray(observation.tradingSessions) || observation.tradingSessions.length > 16 || observation.tradingSessions.some(value => typeof value !== "string" || value.length > 48)
    || (observation.weekendTradable !== null && typeof observation.weekendTradable !== "boolean")) return false;
  const session = observation.marketSession;
  if (session !== null && (!session || typeof session !== "object" || Array.isArray(session))) return false;
  if (session) {
    const market = session as Record<string, unknown>;
    if (!hasOnlyKeys(market, ["market", "daylightType", "schedule"]) || typeof market.market !== "string" || market.market.length > 24 || (market.daylightType !== null && (typeof market.daylightType !== "string" || market.daylightType.length > 24))
      || !Array.isArray(market.schedule) || market.schedule.length > 16 || market.schedule.some(item => !item || typeof item !== "object" || Array.isArray(item) || Object.values(item as Record<string, unknown>).some(field => typeof field !== "string") || Object.entries(item as Record<string, string>).some(([key, field]) => !["state", "timeZone", "startTime", "endTime"].includes(key) || field.length > ({ state: 40, timeZone: 48, startTime: 24, endTime: 24 }[key as "state" | "timeZone" | "startTime" | "endTime"] ?? 0)) || !["state", "timeZone", "startTime", "endTime"].every(key => typeof (item as Record<string, unknown>)[key] === "string"))) return false;
  }
  if (candles) {
    const duration = observation.interval === "15m" ? 15 * 60_000 : observation.interval === "1H" ? 60 * 60_000 : observation.interval === "4H" ? 4 * 60 * 60_000 : 24 * 60 * 60_000;
    if (candles.some(candle => !Number.isSafeInteger(candle.timestamp) || candle.timestamp + duration > (observation.capturedAt as number))) return false;
    const timestamps = candles.map(candle => candle.providerTimestamp);
    const first = timestamps[0];
    const commonTimestamp = timestamps.length > 0 && Number.isSafeInteger(first) && (first ?? 0) > 0 && timestamps.every(timestamp => timestamp === first) ? first : null;
    if (commonTimestamp !== observation.candleProviderTimestamp) return false;
  }
  try { return createHash("sha256").update(stableJson(observation)).digest("hex") === digest; }
  catch { return false; }
}

function digestManifest(manifest: Omit<BacktestExperimentManifest, "integrity">) {
  return createHash("sha256").update(stableJson(manifest)).digest("hex");
}

export function createBacktestExperimentManifest(input: ManifestInput): BacktestExperimentManifest {
  if (input.candles.length < 2 || input.splitIndex < 1 || input.splitIndex >= input.candles.length) throw new Error("The experiment manifest needs a valid training and holdout split.");
  if (!Number.isSafeInteger(input.capturedAt) || input.capturedAt <= 0) throw new Error("The experiment capture time is invalid.");
  const ordered = input.candles;
  const first = ordered[0];
  const last = ordered.at(-1)!;
  const trainEnd = ordered[input.splitIndex - 1];
  const holdoutStart = ordered[input.splitIndex];
  const sourceRevision = typeof input.sourceRevision === "string" && /^[0-9a-f]{7,64}$/i.test(input.sourceRevision) ? input.sourceRevision : null;
  if (!Number.isSafeInteger(input.trainStart) || !ordered.slice(0, input.splitIndex).some(candle => candle.timestamp === input.trainStart)) throw new Error("The experiment manifest training start must be a training candle within the archive.");
  const funded = input.fundingSettlements !== undefined;
  const hasMarkPriceFields = input.fundingSettlements?.some(item => item.markPrice !== undefined || item.markCandleTimestamp !== undefined) ?? false;
  const usesHistoricalMarks = funded && hasMarkPriceFields && input.contractSpecification !== undefined;
  const hasExchangeModelInputs = input.riskMarkCandles !== undefined || input.riskMarkProviderTimestamp !== undefined || input.riskMarkReceivedAt !== undefined || input.positionTierCapture !== undefined;
  const usesExchangeModel = usesHistoricalMarks && hasExchangeModelInputs && validRiskMarkCandles(input.riskMarkCandles, ordered, input.riskMarkProviderTimestamp, input.riskMarkReceivedAt, input.capturedAt) && validPositionTierCapture(input.positionTierCapture, input.symbol, input.capturedAt);
  if (funded && (input.marketCategory !== "USDT-FUTURES" || !Number.isSafeInteger(input.fundingReceivedAt) || input.fundingReceivedAt! < input.capturedAt || hasMarkPriceFields !== (input.contractSpecification !== undefined) || !validateBacktestFundingSettlements(input.fundingSettlements, ordered, input.interval, input.capturedAt, input.fundingIntervalHours, usesHistoricalMarks))) throw new Error("The historical funding archive, mark prices, or settlement cadence is incomplete or unsupported for this experiment.");
  if (usesHistoricalMarks && (!Number.isSafeInteger(input.fundingMarkProviderTimestamp) || input.fundingMarkProviderTimestamp! <= 0 || !Number.isSafeInteger(input.fundingMarkReceivedAt) || input.fundingMarkReceivedAt! < input.capturedAt || input.fundingMarkProviderTimestamp! > input.fundingMarkReceivedAt! + 5_000 || !validContractSpecificationCapture(input.contractSpecification, input.symbol, input.capturedAt, input.fundingIntervalHours))) throw new Error("The archived Bitget mark-price or contract specification capture is incomplete or inconsistent.");
  if (hasExchangeModelInputs && !usesExchangeModel) throw new Error("The exchange-aware replay requires a complete Bitget mark OHLC archive and position-tier capture.");
  if (!funded && (input.contractSpecification || input.fundingMarkReceivedAt || input.fundingMarkProviderTimestamp)) throw new Error("Contract specifications and historical funding marks require a funded perpetual experiment.");
  const manifest = {
    schemaVersion: usesExchangeModel ? 4 as const : usesHistoricalMarks ? 3 as const : funded ? 2 as const : 1 as const,
    engine: { name: "tidelight-alpha-backtest" as const, version: usesExchangeModel ? BACKTEST_EXCHANGE_ENGINE_VERSION : usesHistoricalMarks ? BACKTEST_MARKED_ENGINE_VERSION : funded ? BACKTEST_FUNDED_ENGINE_VERSION : BACKTEST_ENGINE_VERSION, sourceRevision },
    strategy: { key: input.strategyKey, version: input.strategyKey },
    instrument: { symbol: input.symbol, marketCategory: input.marketCategory, interval: input.interval, assetName: input.assetName.slice(0, 160), assetKind: input.assetKind.slice(0, 48) },
    dataset: {
      provider: "Bitget" as const,
      fingerprint: { algorithm: "SHA-256" as const, encoding: "ohlcv-v1" as const, value: fingerprintBacktestCandles(ordered) },
      rowCount: ordered.length,
      firstTimestamp: first.timestamp,
      lastTimestamp: last.timestamp,
      capturedAt: input.capturedAt,
      providerTimestamp: Number.isSafeInteger(input.providerTimestamp) && input.providerTimestamp! > 0 ? input.providerTimestamp : null,
      ...(funded ? { funding: {
        provider: "Bitget" as const,
        endpoint: "/api/v2/mix/market/history-fund-rate" as const,
        fingerprint: { algorithm: "SHA-256" as const, encoding: usesHistoricalMarks ? "settlement-mark-v1" as const : "settlement-v1" as const, value: usesHistoricalMarks ? fingerprintBacktestFundedSettlements(input.fundingSettlements!) : fingerprintBacktestFunding(input.fundingSettlements!) },
        rowCount: input.fundingSettlements!.length,
        coverageStart: ordered[50].timestamp + 4 * 60 * 60 * 1000,
        coverageEnd: last.timestamp + 4 * 60 * 60 * 1000,
        receivedAt: input.fundingReceivedAt!,
        settlementIntervalHours: input.fundingIntervalHours!,
        ...(usesHistoricalMarks ? { markPriceSource: "historical-4h-mark-candle-close" as const } : { markPriceProxy: "4H-candle-close" as const }),
      } } : {}),
      ...(usesHistoricalMarks ? {
        markPrices: {
          provider: "Bitget" as const,
          endpoint: "/api/v2/mix/market/history-mark-candles" as const,
          fingerprint: { algorithm: "SHA-256" as const, encoding: "mark-settlement-v1" as const, value: fingerprintBacktestFundingMarks(input.fundingSettlements!) },
          rowCount: input.fundingSettlements!.length,
          coverageStart: input.fundingSettlements![0].timestamp,
          coverageEnd: input.fundingSettlements!.at(-1)!.timestamp,
          providerTimestamp: input.fundingMarkProviderTimestamp!,
          receivedAt: input.fundingMarkReceivedAt!,
          granularity: "4H" as const,
          priceField: "close" as const,
          alignment: "preceding-candle-close-at-settlement" as const,
        },
        contractSpecification: {
          provider: "Bitget" as const,
          endpoint: "/api/v2/mix/market/contracts" as const,
          fingerprint: { algorithm: "SHA-256" as const, encoding: "stock-perpetual-contract-v1" as const, value: fingerprintBacktestContractSpecification(input.contractSpecification!) },
          providerTimestamp: input.contractSpecification!.providerTimestamp,
          receivedAt: input.contractSpecification!.receivedAt,
          specification: input.contractSpecification!.specification,
        },
      } : {}),
      ...(usesExchangeModel ? {
        riskMarkCandles: {
          provider: "Bitget" as const,
          endpoint: "/api/v2/mix/market/history-mark-candles" as const,
          fingerprint: { algorithm: "SHA-256" as const, encoding: "mark-candles-ohlc-v1" as const, value: fingerprintBacktestRiskMarkCandles(input.riskMarkCandles!) },
          rowCount: input.riskMarkCandles!.length,
          coverageStart: input.riskMarkCandles![0].timestamp,
          coverageEnd: input.riskMarkCandles!.at(-1)!.timestamp,
          providerTimestamp: input.riskMarkProviderTimestamp!,
          receivedAt: input.riskMarkReceivedAt!,
          granularity: "4H" as const,
          priceFields: "OHLC" as const,
        },
        positionTiers: {
          provider: "Bitget" as const,
          endpoint: "/api/v2/mix/market/query-position-lever" as const,
          fingerprint: { algorithm: "SHA-256" as const, encoding: "position-tiers-v1" as const, value: fingerprintBacktestPositionTiers(input.positionTierCapture!.tiers) },
          rowCount: input.positionTierCapture!.tiers.length,
          providerTimestamp: input.positionTierCapture!.providerTimestamp,
          receivedAt: input.positionTierCapture!.receivedAt,
          tiers: input.positionTierCapture!.tiers,
        },
      } : {}),
    },
    split: { trainStart: input.trainStart, trainEnd: trainEnd.timestamp, holdoutStart: holdoutStart.timestamp, holdoutEnd: last.timestamp, splitIndex: input.splitIndex },
    execution: {
      initialEquity: input.initialEquity,
      feeBpsPerSide: input.feeBpsPerSide,
      slippageBpsPerSide: input.slippageBpsPerSide,
      positionModel: funded ? "long_perpetual" as const : "long_cash" as const,
      leverage: 1 as const,
      funding: funded ? "historical_settlements_included" as const : input.marketCategory === "USDT-FUTURES" ? "excluded" as const : "not_applicable" as const,
      ...(usesExchangeModel ? {
        feeModel: "captured_taker_fee_rate" as const,
        quantityRounding: "down_to_size_multiplier" as const,
        priceRounding: "adverse_tick_after_slippage" as const,
        marginModel: "isolated_one_way" as const,
        liquidationModel: "4h_mark_low_full_position" as const,
      } : {}),
    },
  };
  return { ...manifest, integrity: { algorithm: "SHA-256", manifestDigest: digestManifest(manifest) } };
}

export function verifyBacktestExperimentManifest(value: unknown, candles: MarketCandle[], fundingSettlements?: BacktestFundingSettlement[], riskMarkCandles?: BitgetHistoricalMarkCandle[]): value is BacktestExperimentManifest {
  if (!value || typeof value !== "object" || Array.isArray(value) || candles.length < 2 || candles.length > 1000) return false;
  for (let index = 0; index < candles.length; index += 1) {
    const candle = candles[index];
    if (!candle || !Number.isSafeInteger(candle.timestamp) || candle.timestamp <= 0 || [candle.open, candle.high, candle.low, candle.close].some(price => !Number.isFinite(price) || price <= 0)) return false;
    if (candle.high < Math.max(candle.open, candle.close, candle.low) || candle.low > Math.min(candle.open, candle.close, candle.high)) return false;
    if ((candle.volume !== null && (!Number.isFinite(candle.volume) || candle.volume < 0)) || (candle.turnover !== null && (!Number.isFinite(candle.turnover) || candle.turnover < 0))) return false;
    if (index > 0 && candle.timestamp <= candles[index - 1].timestamp) return false;
  }
  const manifest = value as Partial<BacktestExperimentManifest>;
  if (![1, 2, 3, 4].includes(manifest.schemaVersion as number) || manifest.engine?.name !== "tidelight-alpha-backtest" || !/^alpha-backtest-v\d+$/.test(manifest.engine.version) || !manifest.dataset || manifest.dataset.rowCount !== candles.length || manifest.dataset.provider !== "Bitget") return false;
  if (manifest.engine.sourceRevision !== null && (typeof manifest.engine.sourceRevision !== "string" || !/^[0-9a-f]{7,64}$/i.test(manifest.engine.sourceRevision))) return false;
  const dataset = manifest.dataset;
  if (dataset.fingerprint?.encoding !== "ohlcv-v1" || dataset.fingerprint.algorithm !== "SHA-256") return false;
  if (!manifest.strategy || typeof manifest.strategy.key !== "string" || manifest.strategy.version !== manifest.strategy.key) return false;
  if (!manifest.instrument || typeof manifest.instrument.symbol !== "string" || !["SPOT", "USDT-FUTURES"].includes(manifest.instrument.marketCategory) || !["1H", "4H", "1D"].includes(manifest.instrument.interval) || typeof manifest.instrument.assetName !== "string" || typeof manifest.instrument.assetKind !== "string") return false;
  if (!Number.isSafeInteger(dataset.capturedAt) || dataset.capturedAt <= 0) return false;
  if (dataset.providerTimestamp !== null && (!Number.isSafeInteger(dataset.providerTimestamp) || dataset.providerTimestamp <= 0)) return false;
  if (dataset.firstTimestamp !== candles[0].timestamp || dataset.lastTimestamp !== candles.at(-1)?.timestamp) return false;
  if (!manifest.split || !Number.isSafeInteger(manifest.split.splitIndex) || manifest.split.splitIndex < 1 || manifest.split.splitIndex >= candles.length) return false;
  const split = manifest.split;
  if (!candles.slice(0, split.splitIndex).some(candle => candle.timestamp === split.trainStart) || split.trainEnd !== candles[split.splitIndex - 1].timestamp || split.holdoutStart !== candles[split.splitIndex].timestamp || split.holdoutEnd !== candles.at(-1)?.timestamp) return false;
  if (!manifest.execution || ![manifest.execution.initialEquity, manifest.execution.feeBpsPerSide, manifest.execution.slippageBpsPerSide].every(Number.isFinite) || manifest.execution.initialEquity <= 0 || manifest.execution.feeBpsPerSide < 0 || manifest.execution.slippageBpsPerSide < 0 || manifest.execution.leverage !== 1) return false;
  const exchangeExecutionKeys = [manifest.execution.feeModel, manifest.execution.quantityRounding, manifest.execution.priceRounding, manifest.execution.marginModel, manifest.execution.liquidationModel];
  if (manifest.schemaVersion !== 4 && exchangeExecutionKeys.some(value => value !== undefined)) return false;
  if (manifest.schemaVersion === 1) {
    if (manifest.engine.version !== BACKTEST_ENGINE_VERSION || manifest.execution.positionModel !== "long_cash" || manifest.execution.funding !== (manifest.instrument.marketCategory === "USDT-FUTURES" ? "excluded" : "not_applicable") || manifest.dataset.funding !== undefined || manifest.dataset.markPrices !== undefined || manifest.dataset.contractSpecification !== undefined || manifest.dataset.riskMarkCandles !== undefined || manifest.dataset.positionTiers !== undefined || fundingSettlements !== undefined) return false;
  } else if (manifest.schemaVersion === 2) {
    const funding = manifest.dataset.funding;
    if (manifest.engine.version !== BACKTEST_FUNDED_ENGINE_VERSION || manifest.instrument.marketCategory !== "USDT-FUTURES" || manifest.instrument.interval !== "4H" || manifest.execution.positionModel !== "long_perpetual" || manifest.execution.funding !== "historical_settlements_included" || !funding || funding.provider !== "Bitget" || funding.endpoint !== "/api/v2/mix/market/history-fund-rate" || funding.fingerprint?.algorithm !== "SHA-256" || funding.fingerprint.encoding !== "settlement-v1" || !Number.isSafeInteger(funding.rowCount) || funding.rowCount < 1 || !Number.isSafeInteger(funding.coverageStart) || !Number.isSafeInteger(funding.coverageEnd) || !Number.isSafeInteger(funding.receivedAt) || funding.receivedAt < dataset.capturedAt || funding.coverageStart !== candles[50].timestamp + 4 * 60 * 60 * 1000 || funding.coverageEnd !== candles.at(-1)!.timestamp + 4 * 60 * 60 * 1000 || funding.markPriceProxy !== "4H-candle-close" || funding.markPriceSource !== undefined || dataset.markPrices !== undefined || dataset.contractSpecification !== undefined || dataset.riskMarkCandles !== undefined || dataset.positionTiers !== undefined || !fundingSettlements || fundingSettlements.some(item => item.markPrice !== undefined || item.markCandleTimestamp !== undefined) || !validateBacktestFundingSettlements(fundingSettlements, candles, manifest.instrument.interval, dataset.capturedAt, funding.settlementIntervalHours) || funding.rowCount !== fundingSettlements.length || funding.fingerprint.value !== fingerprintBacktestFunding(fundingSettlements)) return false;
  } else {
    const funding = manifest.dataset.funding;
    const marks = manifest.dataset.markPrices;
    const contract = manifest.dataset.contractSpecification;
    const contractCapture = contract ? { specification: contract.specification, providerTimestamp: contract.providerTimestamp, receivedAt: contract.receivedAt } : undefined;
    if (manifest.engine.version !== (manifest.schemaVersion === 4 ? BACKTEST_EXCHANGE_ENGINE_VERSION : BACKTEST_MARKED_ENGINE_VERSION) || manifest.instrument.marketCategory !== "USDT-FUTURES" || manifest.instrument.interval !== "4H" || manifest.execution.positionModel !== "long_perpetual" || manifest.execution.funding !== "historical_settlements_included"
      || !funding || funding.provider !== "Bitget" || funding.endpoint !== "/api/v2/mix/market/history-fund-rate" || funding.fingerprint?.algorithm !== "SHA-256" || funding.fingerprint.encoding !== "settlement-mark-v1" || !Number.isSafeInteger(funding.rowCount) || funding.rowCount < 1 || !Number.isSafeInteger(funding.coverageStart) || !Number.isSafeInteger(funding.coverageEnd) || !Number.isSafeInteger(funding.receivedAt) || funding.receivedAt < dataset.capturedAt || funding.coverageStart !== candles[50].timestamp + 4 * 60 * 60 * 1000 || funding.coverageEnd !== candles.at(-1)!.timestamp + 4 * 60 * 60 * 1000 || funding.markPriceSource !== "historical-4h-mark-candle-close" || funding.markPriceProxy !== undefined
      || !marks || marks.provider !== "Bitget" || marks.endpoint !== "/api/v2/mix/market/history-mark-candles" || marks.fingerprint?.algorithm !== "SHA-256" || marks.fingerprint.encoding !== "mark-settlement-v1" || !Number.isSafeInteger(marks.rowCount) || marks.rowCount !== funding.rowCount || !Number.isSafeInteger(marks.coverageStart) || !Number.isSafeInteger(marks.coverageEnd) || !Number.isSafeInteger(marks.providerTimestamp) || marks.providerTimestamp <= 0 || !Number.isSafeInteger(marks.receivedAt) || marks.receivedAt < dataset.capturedAt || marks.providerTimestamp > marks.receivedAt + 5_000 || marks.granularity !== "4H" || marks.priceField !== "close" || marks.alignment !== "preceding-candle-close-at-settlement"
      || !fundingSettlements || !validateBacktestFundingSettlements(fundingSettlements, candles, manifest.instrument.interval, dataset.capturedAt, funding.settlementIntervalHours, true) || funding.rowCount !== fundingSettlements.length || funding.fingerprint.value !== fingerprintBacktestFundedSettlements(fundingSettlements) || marks.fingerprint.value !== fingerprintBacktestFundingMarks(fundingSettlements) || marks.coverageStart !== fundingSettlements[0].timestamp || marks.coverageEnd !== fundingSettlements.at(-1)!.timestamp
      || !contract || contract.provider !== "Bitget" || contract.endpoint !== "/api/v2/mix/market/contracts" || contract.fingerprint?.algorithm !== "SHA-256" || contract.fingerprint.encoding !== "stock-perpetual-contract-v1" || !Number.isSafeInteger(contract.providerTimestamp) || contract.providerTimestamp <= 0 || !Number.isSafeInteger(contract.receivedAt) || contract.receivedAt < dataset.capturedAt || contract.providerTimestamp > contract.receivedAt + 5_000 || !validContractSpecificationCapture(contractCapture, manifest.instrument.symbol, dataset.capturedAt, funding.settlementIntervalHours) || contract.fingerprint.value !== fingerprintBacktestContractSpecification(contractCapture!)) return false;
    if (manifest.schemaVersion === 3 && (dataset.riskMarkCandles !== undefined || dataset.positionTiers !== undefined)) return false;
    if (manifest.schemaVersion === 4) {
      const riskMarks = dataset.riskMarkCandles;
      const positionTiers = dataset.positionTiers;
      const tierCapture = positionTiers ? { tiers: positionTiers.tiers, providerTimestamp: positionTiers.providerTimestamp, receivedAt: positionTiers.receivedAt } : undefined;
      if (exchangeExecutionKeys[0] !== "captured_taker_fee_rate" || exchangeExecutionKeys[1] !== "down_to_size_multiplier" || exchangeExecutionKeys[2] !== "adverse_tick_after_slippage" || exchangeExecutionKeys[3] !== "isolated_one_way" || exchangeExecutionKeys[4] !== "4h_mark_low_full_position"
        || !riskMarks || riskMarks.provider !== "Bitget" || riskMarks.endpoint !== "/api/v2/mix/market/history-mark-candles" || riskMarks.fingerprint?.algorithm !== "SHA-256" || riskMarks.fingerprint.encoding !== "mark-candles-ohlc-v1" || !Number.isSafeInteger(riskMarks.rowCount) || riskMarks.rowCount !== candles.length - 50 || !Number.isSafeInteger(riskMarks.coverageStart) || !Number.isSafeInteger(riskMarks.coverageEnd) || !Number.isSafeInteger(riskMarks.providerTimestamp) || riskMarks.providerTimestamp <= 0 || !Number.isSafeInteger(riskMarks.receivedAt) || riskMarks.receivedAt < dataset.capturedAt || riskMarks.providerTimestamp > riskMarks.receivedAt + 5_000 || riskMarks.granularity !== "4H" || riskMarks.priceFields !== "OHLC"
        || !validRiskMarkCandles(riskMarkCandles, candles, riskMarks.providerTimestamp, riskMarks.receivedAt, dataset.capturedAt) || riskMarks.coverageStart !== candles[50].timestamp || riskMarks.coverageEnd !== candles.at(-1)!.timestamp || riskMarks.fingerprint.value !== fingerprintBacktestRiskMarkCandles(riskMarkCandles!)
        || !positionTiers || positionTiers.provider !== "Bitget" || positionTiers.endpoint !== "/api/v2/mix/market/query-position-lever" || positionTiers.fingerprint?.algorithm !== "SHA-256" || positionTiers.fingerprint.encoding !== "position-tiers-v1" || !Number.isSafeInteger(positionTiers.rowCount) || positionTiers.rowCount !== positionTiers.tiers?.length || !Number.isSafeInteger(positionTiers.providerTimestamp) || !Number.isSafeInteger(positionTiers.receivedAt) || positionTiers.receivedAt < dataset.capturedAt || !validPositionTierCapture(tierCapture, manifest.instrument.symbol, dataset.capturedAt) || positionTiers.fingerprint.value !== fingerprintBacktestPositionTiers(positionTiers.tiers)) return false;
    }
  }
  try {
    if (dataset.fingerprint.value !== fingerprintBacktestCandles(candles)) return false;
  } catch { return false; }
  if (!manifest.integrity || manifest.integrity.algorithm !== "SHA-256" || !/^[0-9a-f]{64}$/i.test(manifest.integrity.manifestDigest)) return false;
  const { integrity, ...core } = manifest;
  try { return digestManifest(core as Omit<BacktestExperimentManifest, "integrity">) === integrity.manifestDigest; }
  catch { return false; }
}

export function backtestManifestMatchesRun(
  row: Record<string, unknown>,
  parameters: Record<string, unknown>,
  manifest: BacktestExperimentManifest,
): boolean {
  const firstTimestamp = typeof row.data_start === "string" ? Date.parse(row.data_start) : Number.NaN;
  const lastTimestamp = typeof row.data_end === "string" ? Date.parse(row.data_end) : Number.NaN;
  return manifest.instrument.symbol === row.symbol
    && manifest.instrument.interval === row.interval
    && manifest.strategy.key === row.strategy_key
    && manifest.instrument.marketCategory === parameters.marketCategory
    && manifest.instrument.assetName === parameters.assetName
    && manifest.instrument.assetKind === parameters.assetKind
    && manifest.execution.initialEquity === parameters.initialEquity
    && manifest.execution.feeBpsPerSide === parameters.feeBpsPerSide
    && manifest.execution.slippageBpsPerSide === parameters.slippageBpsPerSide
    && (manifest.schemaVersion < 2 || manifest.dataset.funding?.receivedAt === parameters.fundingReceivedAt)
    && (manifest.schemaVersion < 2 || manifest.dataset.funding?.settlementIntervalHours === parameters.fundingIntervalHours)
    && (manifest.schemaVersion < 3 || manifest.dataset.markPrices?.receivedAt === parameters.fundingMarkReceivedAt)
    && (manifest.schemaVersion < 3 || manifest.dataset.contractSpecification?.receivedAt === parameters.contractSpecificationReceivedAt)
    && (manifest.schemaVersion !== 4 || manifest.dataset.riskMarkCandles?.receivedAt === parameters.riskMarkReceivedAt)
    && (manifest.schemaVersion !== 4 || manifest.dataset.positionTiers?.receivedAt === parameters.positionTierReceivedAt)
    && manifest.dataset.rowCount === row.candle_count
    && manifest.dataset.firstTimestamp === firstTimestamp
    && manifest.dataset.lastTimestamp === lastTimestamp;
}
