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

export function resolveResearchEntry(params: { symbol?: string; question?: string; q?: string }): ResearchEntry {
  const question = (params.question ?? params.q ?? "").trim().slice(0, 500);
  const rawSymbol = params.symbol?.trim();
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
