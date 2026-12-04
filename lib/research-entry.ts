export const researchCompanies = {
  AAPL: "Apple",
  AMZN: "Amazon",
  MSFT: "Microsoft",
  NVDA: "NVIDIA",
  TSLA: "Tesla",
} as const;

export type ResearchTicker = keyof typeof researchCompanies;

export function researchCompaniesMentioned(question: string): ResearchTicker[] {
  const normalized = question.toLocaleLowerCase("en");
  return (Object.keys(researchCompanies) as ResearchTicker[]).filter((ticker) => {
    const company = researchCompanies[ticker].toLocaleLowerCase("en");
    return new RegExp(`\\b${ticker.toLocaleLowerCase("en")}\\b`).test(normalized)
      || new RegExp(`\\b${company}\\b`).test(normalized);
  });
}

export function researchQuestionCompanyIssue(question: string, selected: ResearchTicker): { kind: "multiple"; tickers: ResearchTicker[] } | { kind: "mismatch"; ticker: ResearchTicker } | null {
  const mentions = researchCompaniesMentioned(question);
  if (mentions.length > 1) return { kind: "multiple", tickers: mentions };
  if (mentions[0] && mentions[0] !== selected) return { kind: "mismatch", ticker: mentions[0] };
  return null;
}

export function initialResearchCompany(question: string, selected?: ResearchTicker): ResearchTicker {
  if (selected) return selected;
  const mentions = researchCompaniesMentioned(question);
  return mentions.length === 1 ? mentions[0] : "NVDA";
}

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
