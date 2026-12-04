export const researchCompanies = {
  AAPL: "Apple",
  AMZN: "Amazon",
  MSFT: "Microsoft",
  NVDA: "NVIDIA",
  TSLA: "Tesla",
} as const;

export type ResearchTicker = keyof typeof researchCompanies;

export type ResearchEntry =
  | { kind: "workspace"; ticker: ResearchTicker | null; question: string }
  | { kind: "redirect"; location: string };

type QueryValue = string | string[] | undefined;

const firstQueryValue = (value: QueryValue) => (Array.isArray(value) ? value[0] : value)?.trim();

export function resolveResearchEntry(params: { symbol?: QueryValue; question?: QueryValue; q?: QueryValue }): ResearchEntry {
  const question = (firstQueryValue(params.question) ?? firstQueryValue(params.q) ?? "").slice(0, 500);
  const rawSymbol = firstQueryValue(params.symbol);
  if (!rawSymbol) return { kind: "workspace", ticker: null, question };

  const ticker = rawSymbol.toUpperCase().replace(/^R/, "").replace(/USDT$/, "");
  if (!Object.hasOwn(researchCompanies, ticker)) {
    return { kind: "redirect", location: `/flow?${new URLSearchParams({ q: rawSymbol }).toString()}` };
  }

  const supportedTicker = ticker as ResearchTicker;
  return {
    kind: "workspace",
    ticker: supportedTicker,
    question: question || "What changed in the latest company news?",
  };
}

export function scopeResearchQuestion(question: string, ticker: ResearchTicker): string | null {
  const scoped = `${question} for ${ticker} (${researchCompanies[ticker]})`;
  return scoped.length <= 500 ? scoped : null;
}
