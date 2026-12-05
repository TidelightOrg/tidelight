import { createHash } from "node:crypto";
import { STOCK_PERP_UNIVERSE, type BitgetStockPerpContractCapture, type BitgetStockPerpPositionTierCapture } from "@/lib/bitget-market";

export const BACKTEST_TERMS_OBSERVATION_VERSION = "bitget-terms-observation-v1" as const;

export type BacktestTermsObservationInput = {
  symbol: string;
  contract: BitgetStockPerpContractCapture;
  positionTiers: BitgetStockPerpPositionTierCapture;
};

export type BacktestTermsObservationRow = {
  symbol: string;
  capture_date: string;
  capture_version: typeof BACKTEST_TERMS_OBSERVATION_VERSION;
  source_provider: "Bitget";
  contract_endpoint: "/api/v2/mix/market/contracts";
  position_tier_endpoint: "/api/v2/mix/market/query-position-lever";
  captured_at: string;
  contract_provider_at: string;
  contract_received_at: string;
  tier_provider_at: string;
  tier_received_at: string;
  contract_specification: BitgetStockPerpContractCapture["specification"];
  position_tiers: BitgetStockPerpPositionTierCapture["tiers"];
  contract_fingerprint: string;
  position_tier_fingerprint: string;
  observation_digest: string;
};

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter(key => record[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function fingerprint(value: unknown) {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

function validCaptureTime(providerTimestamp: number, receivedAt: number, capturedAt: number) {
  return Number.isSafeInteger(providerTimestamp) && providerTimestamp > 0
    && Number.isSafeInteger(receivedAt) && receivedAt >= providerTimestamp - 5_000
    && receivedAt <= capturedAt && receivedAt - providerTimestamp <= 120_000;
}

function validTierSchedule(symbol: string, tiers: BitgetStockPerpPositionTierCapture["tiers"]) {
  return Array.isArray(tiers) && tiers.length > 0 && tiers.every((tier, index) => {
    const start = Number(tier.startUnit), end = Number(tier.endUnit), leverage = Number(tier.leverage), maintenance = Number(tier.keepMarginRate);
    return tier.symbol === symbol && tier.level === String(index + 1)
      && Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start
      && start === (index ? Number(tiers[index - 1].endUnit) : 0)
      && Number.isFinite(leverage) && leverage >= 1
      && Number.isFinite(maintenance) && maintenance > 0 && maintenance < 1;
  });
}

export function createBacktestTermsObservationRows(inputs: BacktestTermsObservationInput[], capturedAt: number): BacktestTermsObservationRow[] {
  if (!Number.isSafeInteger(capturedAt) || capturedAt <= 0 || !Array.isArray(inputs) || inputs.length !== STOCK_PERP_UNIVERSE.length) {
    throw new Error("A terms observation must contain one complete capture for every supported stock perpetual.");
  }
  const bySymbol = new Map<string, BacktestTermsObservationInput>();
  for (const input of inputs) {
    if (!input || !STOCK_PERP_UNIVERSE.includes(input.symbol as typeof STOCK_PERP_UNIVERSE[number]) || bySymbol.has(input.symbol)) {
      throw new Error("A terms observation contains a duplicate or unsupported contract.");
    }
    if (!input.contract?.specification || input.contract.specification.symbol !== input.symbol
      || input.contract.specification.quoteCoin !== "USDT" || input.contract.specification.symbolType !== "perpetual"
      || input.contract.specification.symbolStatus !== "normal"
      || !validCaptureTime(input.contract.providerTimestamp, input.contract.receivedAt, capturedAt)) {
      throw new Error("A terms observation contains an invalid or stale contract specification.");
    }
    if (!input.positionTiers || !validCaptureTime(input.positionTiers.providerTimestamp, input.positionTiers.receivedAt, capturedAt)
      || !validTierSchedule(input.symbol, input.positionTiers.tiers)) {
      throw new Error("A terms observation contains an invalid or stale position-tier schedule.");
    }
    bySymbol.set(input.symbol, input);
  }
  if (STOCK_PERP_UNIVERSE.some(symbol => !bySymbol.has(symbol))) {
    throw new Error("A terms observation is missing one or more supported contracts.");
  }

  const capturedAtIso = new Date(capturedAt).toISOString();
  const captureDate = capturedAtIso.slice(0, 10);
  return STOCK_PERP_UNIVERSE.map(symbol => {
    const input = bySymbol.get(symbol)!;
    const contractFingerprint = fingerprint(input.contract.specification);
    const positionTierFingerprint = fingerprint(input.positionTiers.tiers);
    const observation = {
      symbol,
      capture_date: captureDate,
      capture_version: BACKTEST_TERMS_OBSERVATION_VERSION,
      source_provider: "Bitget" as const,
      contract_endpoint: "/api/v2/mix/market/contracts" as const,
      position_tier_endpoint: "/api/v2/mix/market/query-position-lever" as const,
      captured_at: capturedAtIso,
      contract_provider_at: new Date(input.contract.providerTimestamp).toISOString(),
      contract_received_at: new Date(input.contract.receivedAt).toISOString(),
      tier_provider_at: new Date(input.positionTiers.providerTimestamp).toISOString(),
      tier_received_at: new Date(input.positionTiers.receivedAt).toISOString(),
      contract_specification: input.contract.specification,
      position_tiers: input.positionTiers.tiers,
      contract_fingerprint: contractFingerprint,
      position_tier_fingerprint: positionTierFingerprint,
    };
    return { ...observation, observation_digest: fingerprint(observation) };
  });
}
