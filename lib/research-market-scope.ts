import { extractResearchTickers, isTokenizedMarketQuestion } from "./agent-flow-policy.ts";
import type { FlowEvidence } from "./agent-flow-sources";
import type { getBitgetCatalogObservation } from "./bitget-instrument-catalog.ts";

type CatalogObservation = Awaited<ReturnType<typeof getBitgetCatalogObservation>>;

export type ResearchMarketScope = { kind: "issuer" | "tokenized" | "unresolved_context" } | { kind: "token_issuer_outlook"; ticker: string | null };

export const UNKNOWN_TOKEN_ISSUER = "I couldn’t verify which company this token tracks. Name the company directly to ask about its guidance.";

function tokenMentions(question: string, contracts: readonly string[]) {
  const issuers = contracts.map(contract => contract.slice(0, -4)).filter(ticker => /^[A-Z]{1,6}$/.test(ticker));
  const explicit = issuers.filter(ticker => isTokenizedMarketQuestion(question, [ticker]) && new RegExp(`\\br[\\s-]?${ticker}(?:usdt)?\\b`, "i").test(question));
  const unknown = [...question.matchAll(/\b(?:r[A-Z][A-Z0-9.-]{1,17}|R[A-Z0-9.-]{2,15}USDT)\b/g)].some(([literal]) => {
    const token = literal.toUpperCase();
    const underlying = token.slice(1).replace(/USDT$/, "");
    return !explicit.includes(underlying) && !contracts.includes(token);
  });
  return { explicit, unknown, tokenized: explicit.length > 0 || unknown || isTokenizedMarketQuestion(question, [])
    || /\btokens? (?:price|trades?|traded|market|quote|volume)\b|\b(?:price|performance|spread|volume|liquidity) (?:of|for) (?:the |its )?token\b/i.test(question) };
}

function unambiguousBitgetAlias(question: string, ticker: string) {
  if (!/^[A-Z]{1,6}$/.test(ticker)) return false;
  const token = new RegExp(`\\br[\\s-]?${ticker}(?:usdt)?\\b`, "gi");
  if ([...question.matchAll(token)].length !== 1) return false;
  const subject = "@token(?: token)?";
  const clean = question.trim().replace(/[’‘]/g, "'").replace(/[.!?]+$/, "")
    .replace(/\b(?:on|at|via|using) (?:the )?bitget(?: reality)?(?: exchange)?\b[,]?/gi, " ")
    .replace(/\bbitget's\s+|\(bitget(?: reality)?\)/gi, " ")
    .replace(token, "@token").replace(/\s+/g, " ").trim();
  const simpleSubject = "(?:what (?:is|was)|what's|what about|tell me about|explain) (?:the )?";
  const observations = "(?:price|outlook|performance|quote|market|trading|update)";
  const latest = "(?: (?:today|now|recently|after (?:its )?latest earnings))?";
  return new RegExp("^(?:" + subject + "(?: " + observations + ")?|" + simpleSubject
    + "(?:(?:" + observations + ") (?:for|of|on) )?" + subject
    + "|(?:how did " + subject + " (?:trade|perform|react)|what (?:changed|happened) (?:for|to) " + subject + ")" + latest + ")$", "i").test(clean);
}

export const UNRESOLVED_RESEARCH_CONTEXT = "I couldn’t verify the subject of that follow-up. Name the company or token directly to start fresh.";

export type ResearchThreadScope = {
  version: 1;
  kind: "issuer" | "token" | "unresolved";
  tickers: string[];
  tokenTicker: string | null;
  dated: boolean;
};

const threadField = "researchThreadScope";

function scopedTickers(tickers: readonly string[], contracts: readonly string[]) {
  return [...new Set(tickers.filter(ticker => /^[A-Z]{1,6}$/.test(ticker) && contracts.includes(`${ticker}USDT`)))].slice(0, 3);
}

function sameTickers(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every(ticker => b.includes(ticker));
}

function datedResearchQuestion(question: string) {
  return /\b(?:Q[1-4]|FY\s*\d{2,4}|20\d{2}|as of|historical|last year|prior year|years? ago|quarter ended|Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|May\s+\d{1,2}|(?:first|second|third|fourth)[-–—\s]+(?:fiscal[-–—\s]+)?quarter)\b/i.test(question)
    || /\b(?:in|during|since|before|after|from|through|last|by|until)\s+(?:(?:early|mid|late)[-\s]+)?May\b|\bMay['’]s\b/i.test(question);
}

function threadScope(kind: ResearchThreadScope["kind"], tickers: string[], tokenTicker: string | null, dated: boolean): ResearchThreadScope {
  return { version: 1, kind, tickers, tokenTicker, dated };
}

export function readResearchThreadScope(value: unknown, contracts: readonly string[]): ResearchThreadScope | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== 5 || row.version !== 1 || typeof row.dated !== "boolean" ||
      (row.kind !== "issuer" && row.kind !== "token" && row.kind !== "unresolved") || !Array.isArray(row.tickers) ||
      row.tickers.length < 1 || row.tickers.length > 3 || row.tickers.some(ticker => typeof ticker !== "string" || !/^[A-Z]{1,6}$/.test(ticker) || !contracts.includes(`${ticker}USDT`)) ||
      new Set(row.tickers).size !== row.tickers.length) return null;
  if (row.tokenTicker !== null && (row.kind !== "token" || row.tickers.length !== 1 || row.tickers[0] !== row.tokenTicker)) return null;
  return threadScope(row.kind, [...row.tickers], row.tokenTicker as string | null, row.dated);
}

function explicitThreadScope(question: string, tickers: string[], contracts: readonly string[]) {
  const mention = tokenMentions(question, contracts);
  const named = extractResearchTickers(question, contracts, contracts.length);
  const dated = datedResearchQuestion(question);
  if (mention.tokenized) {
    const tokenTicker = tickers.length === 1 && sameTickers(named, tickers) && mention.explicit.length === 1 &&
      mention.explicit[0] === tickers[0] && !mention.unknown && unambiguousBitgetAlias(question, tickers[0]) ? tickers[0] : null;
    return threadScope("token", tickers, tokenTicker, dated);
  }
  return named.length ? threadScope(sameTickers(named, tickers) ? "issuer" : "unresolved", tickers, null, dated) : null;
}

export function restoreResearchThreadScope(result: unknown, previousQuestion: string, tickers: readonly string[], contracts: readonly string[]) {
  const canonical = scopedTickers(tickers, contracts);
  const dated = datedResearchQuestion(previousQuestion);
  const explicit = explicitThreadScope(previousQuestion, canonical, contracts);
  if (result && typeof result === "object" && Object.hasOwn(result, threadField)) {
    const saved = readResearchThreadScope((result as Record<string, unknown>)[threadField], contracts);
    if (!saved || !sameTickers(saved.tickers, canonical)) return threadScope("unresolved", canonical, null, true);
    const tokenHint = tokenMentions(previousQuestion, contracts);
    const mentionsSubject = tokenHint.unknown || tokenHint.explicit.length > 0
      || extractResearchTickers(previousQuestion, contracts, contracts.length).length > 0;
    if (mentionsSubject && explicit) {
      if (explicit.kind !== saved.kind || explicit.kind === "unresolved") return threadScope("unresolved", canonical, null, true);
      if (saved.tokenTicker && explicit.tokenTicker !== saved.tokenTicker) return threadScope("token", canonical, null, saved.dated || dated);
    }
    return { ...saved, dated: saved.dated || dated };
  }
  return explicit ?? threadScope("unresolved", canonical, null, dated);
}

export function stripResearchThreadScope(result: unknown) {
  if (!result || typeof result !== "object" || Array.isArray(result) || !Object.hasOwn(result, threadField)) return result;
  const output = { ...result } as Record<string, unknown>;
  delete output[threadField];
  return output;
}

export function resolveResearchThread(input: { question: string; tickers: readonly string[]; contracts: readonly string[];
  prior?: ResearchThreadScope | null; issuerOutlook: boolean }): { market: ResearchMarketScope; thread: ResearchThreadScope; datedOutlook: boolean; fresh: boolean } {
  const { question, contracts, prior, issuerOutlook } = input;
  const tickers = scopedTickers(input.tickers, contracts);
  const inherited = prior && sameTickers(prior.tickers, tickers) ? prior : prior ? threadScope("unresolved", tickers, null, true) : null;
  const currentToken = tokenMentions(question, contracts);
  const named = extractResearchTickers(question, contracts, contracts.length);
  if (inherited && currentToken.tokenized && !currentToken.explicit.length && !currentToken.unknown && !named.length) {
    const thread = inherited.kind === "token" ? { ...inherited, dated: inherited.dated || datedResearchQuestion(question) }
      : threadScope("unresolved", tickers, null, inherited.dated || datedResearchQuestion(question));
    return { market: { kind: thread.kind === "token" ? "tokenized" : "unresolved_context" }, thread, datedOutlook: false, fresh: false };
  }
  const explicit = explicitThreadScope(question, tickers, contracts);
  const thread = explicit ?? (inherited ? { ...inherited, dated: inherited.dated || datedResearchQuestion(question) }
    : threadScope("issuer", tickers, null, datedResearchQuestion(question)));
  const datedOutlook = !explicit && thread.dated && issuerOutlook;
  if (thread.kind === "unresolved") return { market: { kind: "unresolved_context" }, thread, datedOutlook, fresh: false };
  if (thread.kind === "issuer") return { market: { kind: "issuer" }, thread, datedOutlook, fresh: !!explicit };
  if (explicit) return { market: { kind: "tokenized" }, thread, datedOutlook, fresh: true };
  if (issuerOutlook && !datedOutlook) return { market: { kind: "token_issuer_outlook", ticker: thread.tokenTicker }, thread, datedOutlook, fresh: false };
  if (thread.tokenTicker && /\b(?:company only|underlying company|common stock|stock price|share price|ordinary shares?|shares? only)\b/i.test(question)) {
    return { market: { kind: "issuer" }, thread, datedOutlook, fresh: false };
  }
  return { market: { kind: "tokenized" }, thread, datedOutlook, fresh: false };
}

export function scopeResearchMarket(input: { question: string; tickers: readonly string[]; contracts: readonly string[];
  previousQuestion?: string | null; issuerOutlook: boolean }): ResearchMarketScope {
  const prior = input.previousQuestion ? restoreResearchThreadScope(null, input.previousQuestion, input.tickers, input.contracts) : null;
  return resolveResearchThread({ ...input, prior }).market;
}

function evidenceClock(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19) ? ms : NaN;
}

export function bitgetTokenIssuerEvidence(catalog: CatalogObservation | null, ticker: string | null, checkedAt: number): FlowEvidence | null {
  if (!catalog || !ticker || !/^[A-Z]{1,6}$/.test(ticker) || !Number.isFinite(checkedAt) ||
      catalog.sourceStatus.spot !== "available" || catalog.sourceStatus.reality !== "available" || catalog.integrity.SPOT !== "clear") return null;
  const symbol = `R${ticker}USDT`;
  const rows = catalog.instruments.filter(({ instrument }) => instrument.venueProductId === "SPOT" && instrument.nativeInstrumentId === symbol);
  if (rows.length !== 1) return null;
  const { instrument, sourceRecord } = rows[0];
  if (instrument.providerId !== "bitget" || instrument.venueId !== "bitget" || instrument.instrumentType !== "reality_token" ||
      instrument.underlying?.assetClass !== "equity" || instrument.underlying.symbol !== ticker ||
      instrument.riskFlags.includes("underlying_unverified") || ![`r${ticker}`, `R${ticker}`].includes(instrument.baseUnit ?? "") || instrument.quoteCurrency !== "USDT" ||
      sourceRecord.category !== "SPOT" || sourceRecord.symbol !== symbol || sourceRecord.underlyingCode !== ticker ||
      sourceRecord.baseCoin !== instrument.baseUnit || sourceRecord.quoteCoin !== "USDT" || sourceRecord.isReality?.toLowerCase() !== "yes" ||
      sourceRecord.instrumentType?.toLowerCase() !== "stock" || !sourceRecord.isin || !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(sourceRecord.isin) || instrument.underlying.assetId !== `isin:${sourceRecord.isin}`) return null;

  const refs = instrument.evidence.filter(row => (row.kind === "catalog" && row.recordId === `SPOT:${symbol}`) ||
    (row.kind === "reference" && row.recordId === `reality-stock-info:${symbol}`));
  const listing = refs.find(row => row.kind === "catalog");
  const reference = refs.find(row => row.kind === "reference");
  const listingUrl = `https://api.bitget.com/api/v3/market/instruments?category=SPOT&symbol=${symbol}`;
  const referenceUrl = `https://api.bitget.com/api/v3/reality/market/stock-info?symbol=${symbol}`;
  if (refs.length !== 2 || listing?.sourceUrl !== listingUrl || reference?.sourceUrl !== referenceUrl ||
      !refs.every(row => {
        const observed = evidenceClock(row.observedAt);
        const provider = evidenceClock(row.providerTimestamp);
        const effective = row.effectiveAt == null ? observed : evidenceClock(row.effectiveAt);
        return row.publisher === "Bitget" && provider <= checkedAt && observed <= checkedAt && effective <= checkedAt &&
          checkedAt - provider <= 6 * 3_600_000 && checkedAt - observed <= 6 * 3_600_000 && provider <= observed + 60_000;
      })) return null;
  return { title: `Bitget reference: ${symbol} tracks ${ticker}`, url: referenceUrl, publisher: "Bitget", publishedAt: null,
    snippet: `Bitget’s product and stock reference agree for ${symbol} and ${ticker}. Reference observed at ${reference.observedAt}. This verifies identity, not the price or market performance.`,
    via: "Official source" };
}

export function explainLinkedIssuerOutlook<T extends { text: string; sourceUrls: string[] }>(answer: T, ticker: string, evidence: FlowEvidence): T {
  return { ...answer, text: answer.text + ` This is company guidance, not a forecast for r${ticker} on Bitget.`,
    sourceUrls: [...answer.sourceUrls, evidence.url] };
}
