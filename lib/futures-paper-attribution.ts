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

const numeric = (value: number | string) => typeof value === "number" ? value
  : typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;

export function findPaperPositionOpeningFill<T extends PaperFillSource>(position: PaperPositionSource, fills: T[]): T | null {
  const quantity = numeric(position.quantity);
  const entry = numeric(position.entry_fill);
  const openedAt = Date.parse(position.opened_at);
  if (!position.id || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(entry) || entry <= 0 || !Number.isFinite(openedAt)) return null;
  const action = position.direction === "long" ? "open_long" : "open_short";
  if (position.direction !== "long" && position.direction !== "short") return null;
  const candidates = fills
    .filter(fill => fill.symbol === position.symbol && fill.action === action && fill.direction === position.direction
      && numeric(fill.quantity) === quantity && numeric(fill.fill_price) === entry
      && fill.id && fill.decision_id && Math.abs(Date.parse(fill.created_at) - openedAt) <= 2_000)
    .sort((left, right) => Math.abs(Date.parse(left.created_at) - openedAt) - Math.abs(Date.parse(right.created_at) - openedAt));
  const nearest = candidates[0];
  if (!nearest) return null;
  const distance = Math.abs(Date.parse(nearest.created_at) - openedAt);
  const ambiguous = candidates.some(fill => Math.abs(Date.parse(fill.created_at) - openedAt) === distance
    && (fill.id !== nearest.id || fill.decision_id !== nearest.decision_id));
  return ambiguous ? null : nearest;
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

export type PaperPriceChange = {
  status: "fresh" | "stale" | "unavailable" | "unverified" | "before_entry" | "missing_fee";
  entryPrice: number | null;
  entryFee: number | null;
  entryExposure: number | null;
  latestExposure: number | null;
  lastPrice: number | null;
  providerTimestamp: number | null;
  ageSeconds: number | null;
  gross: number | null;
  amount: number | null;
};

export function calculatePaperLastPriceToEntry(input: {
  position: PaperPositionSource;
  quote: { symbol: string; lastPrice: number | null; providerTimestamp: number | null } | null;
  evaluatedAt: number | null;
}): PaperPriceChange {
  const { position, quote, evaluatedAt } = input;
  const quantity = numeric(position.quantity);
  const entry = numeric(position.entry_fill);
  const fee = numeric(position.entry_fee);
  const openedAt = Date.parse(position.opened_at);
  const review: PaperPriceChange = {
    status: "unavailable",
    entryPrice: Number.isFinite(entry) && entry > 0 ? entry : null,
    entryFee: Number.isFinite(fee) && fee >= 0 ? fee : null,
    entryExposure: quantity > 0 && entry > 0 && Number.isFinite(quantity * entry) ? quantity * entry : null,
    latestExposure: null,
    lastPrice: null,
    providerTimestamp: null,
    ageSeconds: null,
    gross: null,
    amount: null,
  };

  if (!quote || quote.symbol !== position.symbol || evaluatedAt === null || !Number.isFinite(evaluatedAt)) return review;
  const freshness = describeMarketQuoteFreshness(quote.providerTimestamp, evaluatedAt, FUTURES_PAPER_QUOTE_MAX_AGE_MS);
  const timestamp = freshness.providerTimestampMs;
  if (freshness.status === "unverified" || timestamp === null || !Number.isFinite(new Date(timestamp).getTime())) {
    return { ...review, status: "unverified" };
  }
  review.providerTimestamp = timestamp;
  review.ageSeconds = Math.max(0, Math.floor((evaluatedAt - timestamp) / 1000));
  if (freshness.status === "stale") return { ...review, status: "stale" };
  if (!Number.isFinite(openedAt) || !Number.isFinite(quantity) || quantity <= 0 || review.entryPrice === null
    || (position.direction !== "long" && position.direction !== "short")
    || quote.lastPrice === null || !Number.isFinite(quote.lastPrice) || quote.lastPrice <= 0) {
    return { ...review, status: "unverified" };
  }
  if (timestamp < openedAt) return { ...review, status: "before_entry" };

  const gross = quantity * (quote.lastPrice - entry) * (position.direction === "long" ? 1 : -1);
  if (!Number.isFinite(gross)) return { ...review, status: "unverified" };
  review.lastPrice = quote.lastPrice;
  review.latestExposure = Number.isFinite(quantity * quote.lastPrice) ? quantity * quote.lastPrice : null;
  review.gross = gross;
  if (review.entryFee === null) return { ...review, status: "missing_fee" };
  const amount = gross - review.entryFee;
  return Number.isFinite(amount) ? { ...review, status: "fresh", amount } : { ...review, status: "unverified" };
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

type PaperLedgerFill = Pick<PaperFillSource, "id" | "decision_id" | "action" | "symbol" | "direction" | "created_at"> & {
  fee: number | string;
  realized_pnl: number | string;
};

const maxDisplayCents = 2 ** 45 * 100;

function ledgerCents(value: number | string): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const parts = /^(-?\d{1,14})(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!parts) return null;
  const cents = Number(parts[1] + (parts[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) && Math.abs(cents) < maxDisplayCents ? cents : null;
}

function paperFillUtc(value: string): string | null {
  if (typeof value !== "string") return null;
  const parts = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:[0-5]\d)$/.exec(value);
  if (!parts) return null;
  const day = Date.parse(parts[1]);
  const at = Date.parse(value);
  if (!Number.isFinite(day) || !Number.isFinite(at) || new Date(day).toISOString().slice(0, 10) !== parts[1]) return null;
  return new Date(at).toISOString().slice(0, 19) + "." + (parts[2] ?? "").padEnd(6, "0") + "Z";
}

export function summarizePaperFillWindow(fills: readonly PaperLedgerFill[]) {
  if (!fills.length) return { status: "empty" } as const;
  const invalid = { status: "invalid" } as const;
  if (fills.length > 30) return invalid;
  const ids = new Set<string>();
  const decisions = new Set<string>();
  const bySymbol = new Map<string, { count: number; net: number; fees: number }>();
  const rows = [];
  let net = 0;
  let entryFees = 0;
  let exitFees = 0;
  for (const fill of fills) {
    const fee = ledgerCents(fill.fee);
    const realized = ledgerCents(fill.realized_pnl);
    const closed = fill.action === "close";
    const timestamp = paperFillUtc(fill.created_at);
    if (typeof fill.id !== "string" || !fill.id.trim() || typeof fill.decision_id !== "string" || !fill.decision_id.trim()
      || ids.has(fill.id) || decisions.has(fill.decision_id)
      || !/^[A-Z]{2,10}USDT$/.test(fill.symbol) || !timestamp
      || (fill.direction !== "long" && fill.direction !== "short")
      || realized === null || fee === null || fee < 0
      || (!closed && (fill.action !== "open_" + fill.direction || realized !== -fee))) return invalid;
    ids.add(fill.id);
    decisions.add(fill.decision_id);
    net += realized;
    if (closed) exitFees += fee;
    else entryFees += fee;
    const group = bySymbol.get(fill.symbol) ?? { count: 0, net: 0, fees: 0 };
    group.count++;
    group.net += realized;
    group.fees += fee;
    bySymbol.set(fill.symbol, group);
    rows.push({ id: fill.id, decision: fill.decision_id, symbol: fill.symbol, closed, timestamp, net: realized, fee });
    if ([net, entryFees + exitFees, net + entryFees + exitFees, group.net, group.net + group.fees]
      .some(amount => !Number.isSafeInteger(amount) || Math.abs(amount) >= maxDisplayCents)) return invalid;
  }
  rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp) || a.id.localeCompare(b.id));
  const contracts = Array.from(bySymbol, ([symbol, group]) => ({ symbol, ...group }))
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.symbol.localeCompare(b.symbol));
  return {
    status: "ready" as const,
    rows,
    contracts,
    net,
    entryFees,
    exitFees,
    priceEffect: net + entryFees + exitFees,
  };
}
