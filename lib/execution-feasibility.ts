export type ExecutionBookLevel = { price: number; size: number };
export type ExecutionSide = "buy" | "sell";
export type ExecutionAction = "open_long" | "open_short" | "close";
export type PositionDirection = "long" | "short" | null;

export function bestExecutableBookPrices(asks: ExecutionBookLevel[], bids: ExecutionBookLevel[]) {
  const askPrices = asks.filter(level => Number.isFinite(level.price) && level.price > 0 && Number.isFinite(level.size) && level.size > 0).map(level => level.price);
  const bidPrices = bids.filter(level => Number.isFinite(level.price) && level.price > 0 && Number.isFinite(level.size) && level.size > 0).map(level => level.price);
  return { bestAsk: askPrices.length ? Math.min(...askPrices) : null, bestBid: bidPrices.length ? Math.max(...bidPrices) : null };
}

export function serverAnchoredSnapshotNow(serverReceivedAt: number | null | undefined, clientRequestStartedAt: number | null | undefined, clientNow: number, processingMs = 0) {
  if (!Number.isFinite(serverReceivedAt) || !Number.isFinite(clientRequestStartedAt) || !Number.isFinite(clientNow)) return clientNow;
  return (serverReceivedAt as number) + Math.max(0, clientNow - (clientRequestStartedAt as number) - (Number.isFinite(processingMs) && processingMs >= 0 ? processingMs : 0));
}

export function isFreshBookTimestamp(timestamp: number | null | undefined, receivedAt: number | undefined, now: number, maxAgeMs = 15_000) {
  return timestamp != null && Number.isFinite(timestamp) && !(timestamp - (receivedAt ?? now) > 5_000) && !(now - timestamp > maxAgeMs);
}

export function executionSidesForAction(action: ExecutionAction, direction: PositionDirection) {
  const primarySide: ExecutionSide | null = action === "open_long" ? "buy" : action === "open_short" ? "sell" : direction === "long" ? "sell" : direction === "short" ? "buy" : null;
  return { primarySide, secondarySide: action === "close" ? null : primarySide === "buy" ? "sell" : primarySide === "sell" ? "buy" : null } as const;
}

export type BookSweep = {
  status: "estimated" | "insufficient_depth" | "unavailable";
  side: ExecutionSide;
  requestedQuantity: number;
  filledQuantity: number;
  visibleCapacity: number;
  coveragePct: number;
  referencePrice: number | null;
  averagePrice: number | null;
  slippageBps: number | null;
  bookAgeMs: number | null;
};

export function estimateBookSweep(input: {
  levels: ExecutionBookLevel[];
  side: ExecutionSide;
  quantity: number;
  referencePrice: number | null;
  oppositeBestPrice?: number | null;
  bookTimestamp: number | null;
  now?: number;
  maxAgeMs?: number;
  receivedAt?: number;
}): BookSweep {
  const now = input.now ?? Date.now();
  const maxAgeMs = input.maxAgeMs ?? 15_000;
  const bookAgeMs = input.bookTimestamp !== null && Number.isFinite(input.bookTimestamp) ? now - input.bookTimestamp : null;
  const validLevels = input.levels.filter(level => Number.isFinite(level.price) && level.price > 0 && Number.isFinite(level.size) && level.size > 0);
  const bestPrice = validLevels.length ? (input.side === "buy" ? Math.min(...validLevels.map(level => level.price)) : Math.max(...validLevels.map(level => level.price))) : null;
  const oppositeBestPrice = input.oppositeBestPrice;
  const crossedBook = bestPrice !== null && Number.isFinite(oppositeBestPrice) && (input.side === "buy" ? bestPrice < (oppositeBestPrice as number) : bestPrice > (oppositeBestPrice as number));
  const visibleCapacity = validLevels.reduce((sum, level) => sum + level.size, 0);
  const base = {
    side: input.side,
    requestedQuantity: input.quantity,
    filledQuantity: 0,
    visibleCapacity,
    coveragePct: 0,
    referencePrice: Number.isFinite(input.referencePrice) && (input.referencePrice ?? 0) > 0 ? input.referencePrice : null,
    averagePrice: null,
    slippageBps: null,
    bookAgeMs,
  } as const;
  if (!Number.isFinite(input.quantity) || input.quantity <= 0 || !base.referencePrice || !isFreshBookTimestamp(input.bookTimestamp, input.receivedAt, now, maxAgeMs) || validLevels.length === 0 || crossedBook) {
    return { ...base, status: "unavailable" };
  }

  const sorted = [...validLevels].sort((a, b) => input.side === "buy" ? a.price - b.price : b.price - a.price);
  let remaining = input.quantity;
  let filledQuantity = 0;
  let notional = 0;
  for (const level of sorted) {
    const take = Math.min(remaining, level.size);
    filledQuantity += take;
    notional += take * level.price;
    remaining -= take;
    if (remaining <= 1e-12) break;
  }
  const averagePrice = filledQuantity > 0 ? notional / filledQuantity : null;
  const signedMove = averagePrice === null ? null : input.side === "buy" ? averagePrice - base.referencePrice : base.referencePrice - averagePrice;
  return {
    ...base,
    status: remaining > Math.max(1e-12, input.quantity * 1e-9) ? "insufficient_depth" : "estimated",
    filledQuantity,
    coveragePct: Math.min(100, filledQuantity / input.quantity * 100),
    averagePrice,
    slippageBps: signedMove === null ? null : signedMove / base.referencePrice * 10_000,
  };
}

export function estimateSizeSensitivity(input: Parameters<typeof estimateBookSweep>[0]) {
  return [0.5, 2].map(multiplier => ({ multiplier, sweep: estimateBookSweep({ ...input, quantity: input.quantity * multiplier }) }));
}

export type FundingEstimate = { status: "estimated" | "unavailable"; rate: number | null; notional: number | null; cost: number | null; settlementAt: number | null };

type FundingRateInput = {
  notional: number;
  direction: "long" | "short";
  rate: number | null;
  rateReceivedAt: number | null;
  now: number;
  maxAgeMs?: number;
};

export function estimateFundingAtRate(input: FundingRateInput): Omit<FundingEstimate, "settlementAt"> {
  const base = {
    rate: Number.isFinite(input.rate) ? input.rate : null,
    notional: Number.isFinite(input.notional) && input.notional > 0 ? input.notional : null,
    cost: null,
  } as const;
  const maxAgeMs = input.maxAgeMs ?? 15_000;
  const age = input.rateReceivedAt !== null && Number.isFinite(input.rateReceivedAt) ? input.now - input.rateReceivedAt : Infinity;
  if (base.rate === null || base.notional === null || !Number.isFinite(input.now) || !Number.isFinite(input.rateReceivedAt)
    || age < 0 || age > maxAgeMs || !["long", "short"].includes(input.direction)) {
    return { ...base, status: "unavailable" };
  }
  const cost = base.notional * base.rate * (input.direction === "long" ? 1 : -1);
  return Number.isFinite(cost) ? { ...base, status: "estimated", cost } : { ...base, status: "unavailable" };
}

export function estimateNextFundingCost(input: FundingRateInput & {
  settlementAt: number | null;
  settlementNow?: number;
}): FundingEstimate {
  const estimate = estimateFundingAtRate(input);
  const settlementAt = Number.isFinite(input.settlementAt) ? input.settlementAt : null;
  const settlementNow = input.settlementNow ?? input.now;
  if (settlementAt === null || !Number.isFinite(settlementNow) || settlementAt <= settlementNow) {
    return { ...estimate, settlementAt, status: "unavailable", cost: null };
  }
  return { ...estimate, settlementAt };
}
