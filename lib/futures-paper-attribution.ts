import { describeMarketQuoteFreshness, FUTURES_PAPER_QUOTE_MAX_AGE_MS } from "./market-quote-freshness.ts";

export type PaperPositionSource = {
  id: string;
  symbol: string;
  direction: "long" | "short";
  quantity: number | string;
  entry_fill: number | string;
  entry_fee: number | string;
  opened_at: string;
};

export type PaperFillSource = {
  id: string;
  decision_id: string;
  symbol: string;
  action: string;
  direction: string;
  quantity: number | string;
  fill_price: number | string;
  created_at: string;
};

const numeric = (value: number | string) => typeof value === "number" ? value : Number(value);

export function findPaperPositionOpeningFill<T extends PaperFillSource>(position: PaperPositionSource, fills: T[]): T | null {
  const quantity = numeric(position.quantity);
  const entry = numeric(position.entry_fill);
  const openedAt = Date.parse(position.opened_at);
  if (!position.id || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(entry) || entry <= 0 || !Number.isFinite(openedAt)) return null;
  const action = position.direction === "long" ? "open_long" : "open_short";
  return fills
    .filter(fill => fill.symbol === position.symbol && fill.action === action && fill.direction === position.direction
      && numeric(fill.quantity) === quantity && numeric(fill.fill_price) === entry
      && fill.id && fill.decision_id && Math.abs(Date.parse(fill.created_at) - openedAt) <= 2_000)
    .sort((left, right) => Math.abs(Date.parse(left.created_at) - openedAt) - Math.abs(Date.parse(right.created_at) - openedAt))[0] ?? null;
}

export function findPaperPositionDecision<T extends {
  id: string;
  symbol: string;
  action: string;
  outcome: string;
  as_of: string;
  created_at: string;
  snapshot?: unknown;
}>(position: PaperPositionSource, fill: PaperFillSource | null, decisions: T[]): T | null {
  if (!fill || fill.symbol !== position.symbol || fill.action !== (position.direction === "long" ? "open_long" : "open_short")) return null;
  const decision = decisions.find(item => item.id === fill.decision_id && item.symbol === position.symbol
    && item.action === fill.action && item.outcome === "filled"
    && Math.abs(Date.parse(item.created_at) - Date.parse(fill.created_at)) <= 2_000);
  return decision ?? null;
}

export function calculatePaperLastPriceToEntry(input: {
  position: PaperPositionSource;
  quote: { symbol: string; lastPrice: number | null; providerTimestamp: number | null } | null;
  evaluatedAt: number | null;
}) {
  const { position, quote, evaluatedAt } = input;
  const quantity = numeric(position.quantity);
  const entry = numeric(position.entry_fill);
  const entryFee = numeric(position.entry_fee);
  if (!quote || quote.symbol !== position.symbol || evaluatedAt === null || !Number.isFinite(evaluatedAt)) {
    return { status: "unavailable" as const, amount: null, providerTimestamp: quote?.providerTimestamp ?? null };
  }
  const freshness = describeMarketQuoteFreshness(quote.providerTimestamp, evaluatedAt, FUTURES_PAPER_QUOTE_MAX_AGE_MS);
  if (freshness.status !== "fresh") {
    return { status: freshness.status, amount: null, providerTimestamp: quote.providerTimestamp };
  }
  if (!Number.isFinite(quote.lastPrice) || quote.lastPrice === null || quote.lastPrice <= 0
    || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(entry) || entry <= 0 || !Number.isFinite(entryFee) || entryFee < 0) {
    return { status: "unverified" as const, amount: null, providerTimestamp: quote.providerTimestamp };
  }
  const amount = quantity * (quote.lastPrice - entry) * (position.direction === "long" ? 1 : -1) - entryFee;
  return Number.isFinite(amount)
    ? { status: "fresh" as const, amount, providerTimestamp: quote.providerTimestamp }
    : { status: "unverified" as const, amount: null, providerTimestamp: quote.providerTimestamp };
}

export function buildPaperPortfolioAttribution<TDecision extends {
  id: string;
  symbol: string;
  action: string;
  outcome: string;
  as_of: string;
  created_at: string;
  snapshot?: unknown;
}>(input: {
  position: PaperPositionSource;
  fills: PaperFillSource[];
  decisions: TDecision[];
  quote: { symbol: string; lastPrice: number | null; providerTimestamp: number | null } | null;
  evaluatedAt: number | null;
}) {
  const fill = findPaperPositionOpeningFill(input.position, input.fills);
  const decision = findPaperPositionDecision(input.position, fill, input.decisions);
  const priceChange = calculatePaperLastPriceToEntry({
    position: input.position,
    quote: input.quote,
    evaluatedAt: input.evaluatedAt,
  });

  return { fill, decision, ...priceChange };
}

export function paperLastPriceAttributionCopy(chinese: boolean) {
  return chinese
    ? {
      title: "扣除开仓手续费后的最新成交价变动",
      formula: "数量 × (最新成交价 − 开仓价) × 方向 − 开仓手续费。",
    }
    : {
      title: "LAST TRADED PRICE CHANGE AFTER ENTRY FEE",
      formula: "Quantity × (last traded price − entry price) × direction − entry fee.",
    };
}
