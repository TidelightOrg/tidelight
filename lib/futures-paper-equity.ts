import { FUTURES_PAPER_QUOTE_MAX_AGE_MS, isFreshMarketQuote } from "./market-quote-freshness.ts";

type PaperEquityPosition = {
  symbol: string;
  direction: "long" | "short";
  quantity: number;
  entry_fill: number;
  margin: number;
};

type PaperEquityQuote = {
  symbol: string;
  lastPrice: number;
  providerTimestamp: number | null;
};

export function parsePaperCashBalance(value: unknown): number | null {
  const balance = typeof value === "number" ? value
    : typeof value === "string" && /^\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : NaN;
  return Number.isFinite(balance) && balance >= 0 ? balance : null;
}

export function summarizePaperEquity(
  cash: number | null,
  position: PaperEquityPosition | null,
  quote: PaperEquityQuote | null,
  evaluatedAt: number | null,
) {
  const reservedMargin = position?.margin ?? 0;
  const subtotal = cash === null ? null : cash + reservedMargin;
  if (!position) return { reservedMargin, subtotal, unrealized: 0, equity: subtotal };

  const hasFreshMark = quote && quote.symbol === position.symbol && evaluatedAt !== null
    && isFreshMarketQuote(quote.lastPrice, quote.providerTimestamp, evaluatedAt, FUTURES_PAPER_QUOTE_MAX_AGE_MS);
  const unrealized = hasFreshMark
    ? position.quantity * (quote.lastPrice - position.entry_fill) * (position.direction === "long" ? 1 : -1)
    : null;

  if (unrealized === null || !Number.isFinite(unrealized)) {
    return { reservedMargin, subtotal, unrealized: null, equity: null };
  }

  return { reservedMargin, subtotal, unrealized, equity: subtotal === null ? null : subtotal + unrealized };
}
