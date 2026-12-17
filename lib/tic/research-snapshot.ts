import "server-only";
import { getBitgetMarketUniverse, getBitgetStockPerp, getIssuerName, STOCK_PERP_UNIVERSE, type MarketAsset } from "@/lib/bitget-market";
import { gatherIssuerEvidenceWithCoverage, type FlowEvidence } from "@/lib/agent-flow-sources";
import { agentKeyIssuerEvidence } from "@/lib/agentkey-flow-sources";
import { canonicalKindForMarketAsset } from "@/lib/instrument-identity";
import { buildFlowInstrumentDefinitions } from "@/lib/agent-flow-policy";
import { makeResearchAnswer, restorePublicSynthesisEvidence, takeResearchEvidence, type ResearchAnswer } from "@/lib/research-answer";
import { synthesizeResearch } from "@/lib/research-answer-server";
import { filingAnswer, filingAnswerLimitation, isContextualManagementOutlook } from "@/lib/research-answer-filing";
import { getIssuerEarningsEvidence } from "@/lib/research-answer-sec";
import { getBitgetCatalogObservation } from "@/lib/bitget-instrument-catalog";
import { bitgetTokenIssuerEvidence, explainLinkedIssuerOutlook, resolveResearchThread, restoreResearchThreadScope, UNKNOWN_TOKEN_ISSUER, UNRESOLVED_RESEARCH_CONTEXT } from "@/lib/research-market-scope";
import { getSecCompanyIdentity, getSecCompanyResearch } from "@/lib/sec-fundamentals";

const supportedTickers = new Set<string>(STOCK_PERP_UNIVERSE.map(symbol => symbol.slice(0, -4)));
const maxSnapshotReferences = 40;

export function normalizeResearchTicker(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const ticker = value.trim().toUpperCase();
  return supportedTickers.has(ticker) ? ticker : null;
}

function projectInstrument(asset: MarketAsset) {
  return {
    symbol: asset.symbol,
    instrument_type: "tokenized_equity_spot" as const,
    underlying_ticker: asset.underlyingTicker!,
    issuer_name: asset.name,
    quote_currency: asset.quoteCoin,
    last_price: asset.lastPrice,
    change_24h: asset.change24h,
    provider_timestamp: asset.providerTimestamp,
    market_session_status: asset.marketSessionStatus,
    source: "Bitget Reality spot" as const,
  };
}

type CompanySnapshotInput = {
  ticker: string;
  assets: MarketAsset[];
  perpetual: MarketAsset | null;
  feeds: Awaited<ReturnType<typeof gatherIssuerEvidenceWithCoverage>>;
  agentEvidence: FlowEvidence[];
  generatedAt?: number;
  officialSources?: FlowEvidence[];
  answer?: ResearchAnswer;
};

function selectSnapshotEvidence(input: CompanySnapshotInput) {
  const seen = new Set<string>();
  const official = takeResearchEvidence(input.officialSources ?? [], seen, maxSnapshotReferences);
  const agents = takeResearchEvidence(input.agentEvidence, seen, Math.min(20, maxSnapshotReferences - official.length));
  const discovered = takeResearchEvidence(input.feeds.items, seen, maxSnapshotReferences - official.length - agents.length);
  return { official, published: [...official, ...discovered, ...agents] };
}

export function buildCompanySnapshot(input: CompanySnapshotInput) {
  return projectCompanySnapshot(input, selectSnapshotEvidence(input).published);
}

function projectCompanySnapshot(input: CompanySnapshotInput, sources: readonly FlowEvidence[]) {
  const tokenizedSpot = input.assets
    .filter(asset => asset.kind === "rtoken" && canonicalKindForMarketAsset(asset) === "reality_token" && asset.underlyingTicker === input.ticker)
    .sort((a, b) => a.symbol.localeCompare(b.symbol))
    .map(projectInstrument);
  const perpetual = input.perpetual?.kind === "rtoken" && canonicalKindForMarketAsset(input.perpetual) === "us_stock_perpetual" && input.perpetual.underlyingTicker === input.ticker
    ? {
        symbol: input.perpetual.symbol,
        instrument_type: "stock_perpetual" as const,
        underlying_ticker: input.perpetual.underlyingTicker,
        issuer_name: input.perpetual.name,
        quote_currency: input.perpetual.quoteCoin,
        last_price: input.perpetual.lastPrice,
        change_24h: input.perpetual.change24h,
        provider_timestamp: input.perpetual.providerTimestamp,
        source: "Bitget USDT perpetual" as const,
      }
    : null;
  const items = sources.map(source => ({
    title: source.title.slice(0, 300),
    url: source.url,
    publisher: source.publisher.slice(0, 120),
    published_at: source.publishedAt,
    snippet: source.snippet.slice(0, 400),
    discovered_via: (source.via ?? "unknown").slice(0, 40),
  }));
  const retrievedAt = new Date(input.generatedAt ?? Date.now()).toISOString();

  return {
    type: "company_snapshot" as const,
    ticker: input.ticker,
    generated_at: retrievedAt,
    ...(input.answer ? { answer: input.answer } : {}),
    market: {
      tokenized_equity_spot: tokenizedSpot,
      stock_perpetual: perpetual,
    },
    evidence: {
      mode: "multi_query_headline_discovery" as const,
      note: "Official filing references when available, plus bounded headline discovery. Retrieved excerpts and headlines are not independent verification or complete coverage.",
      coverage: {
        query_count: input.feeds.succeeded + input.feeds.failed,
        public_feed_requests_succeeded: input.feeds.succeeded,
        public_feed_requests_failed: input.feeds.failed,
        lookback_days: 30,
        retrieved_at: retrievedAt,
        returned_items: items.length,
        publishers: new Set(items.map(source => source.publisher)).size,
        source_domains: new Set(items.map(source => new URL(source.url).hostname)).size,
      },
      items,
    },
    limitations: [
      "Tokenized equity spot instruments and stock perpetuals are different products from direct US stock shares.",
      "This snapshot does not provide a valuation, forecast, recommendation, or order instruction.",
    ],
  };
}

async function latestFilingEvidence(ticker: string, asOf: string, question: string, displayQuestion: string, allowGuidance: boolean | Promise<boolean>) {
  const company = await getSecCompanyResearch(ticker, null, { asOf, includeAnalystTargets: false }).catch(() => null);
  const identity = company ?? await within(getSecCompanyIdentity(ticker), 2_500, null);
  if (!identity) return { facts: [], officialSources: [], earningsEvidence: null, filingIssuer: null };
  const sourceUrl = `https://data.sec.gov/api/xbrl/companyfacts/CIK${identity.cik}.json`;
  const facts = (company?.financials.quarterly ?? []).slice(0, 3).flatMap(period => period.revenue !== null && period.filedByMetric.revenue ? [{
    id: `${period.form}:${period.periodEnd}:revenue`, label: "Revenue", value: period.revenue, unit: "USD",
    periodEnd: period.periodEnd, fiscalPeriod: period.period, filedAt: period.filedByMetric.revenue, form: period.form, sourceUrl,
  }] : []);
  const officialSources: FlowEvidence[] = facts.length ? [{
    title: "SEC EDGAR reported quarterly revenue", url: sourceUrl, publisher: "SEC EDGAR", publishedAt: facts[0].filedAt, via: "Official source",
    snippet: facts.map(fact => `Quarter ended ${fact.periodEnd}: ${fact.value} USD in reported revenue; filed ${fact.filedAt}.`).join(" "),
  }] : [];
  const filingIssuer = { cik: identity.cik, ticker, companyName: identity.companyName };
  const earningsEvidence = await getIssuerEarningsEvidence(identity.cik, asOf, question, { question: displayQuestion, issuer: filingIssuer, facts, allowGuidance });
  officialSources.unshift(...earningsEvidence.sources);
  return { facts, officialSources, earningsEvidence, filingIssuer };
}

async function within<T>(task: Promise<T>, ms: number, fallback: T) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([task.catch(() => fallback), new Promise<T>(resolve => { timer = setTimeout(() => resolve(fallback), ms); })]); }
  finally { clearTimeout(timer); }
}

export type SnapshotResearchContext = { question: string; answer: string[]; researchThreadScope?: unknown };

export async function runCompanySnapshot(ticker: string, request?: { question: string; priorContext?: SnapshotResearchContext }) {
  const generatedAt = Date.now();
  const asOf = new Date(generatedAt).toISOString();
  const issuer = getIssuerName(ticker);
  const question = request?.question ?? `What changed for ${ticker} after its latest earnings, and which risks could change that view?`;
  const previous = request?.priorContext;
  const prior = previous ? restoreResearchThreadScope(previous, previous.question, [ticker], STOCK_PERP_UNIVERSE) : null;
  const threadDecision = resolveResearchThread({ question, tickers: [ticker], contracts: STOCK_PERP_UNIVERSE,
    prior, issuerOutlook: isContextualManagementOutlook(question) });
  const marketScope = threadDecision.market;
  const unsafeContext = marketScope.kind === "unresolved_context";
  const allowAnalysis = !unsafeContext && !threadDecision.datedOutlook;
  const sourceQuestion = previous && !threadDecision.fresh && allowAnalysis ? `${question} (following: ${previous.question.slice(0, 500)})` : question;
  const tokenized = marketScope.kind === "tokenized";
  const linkedOutlook = marketScope.kind === "token_issuer_outlook" ? marketScope : null;
  const tokenEvidence = linkedOutlook?.ticker ? within(getBitgetCatalogObservation(), 6_000, null)
    .then(catalog => bitgetTokenIssuerEvidence(catalog, linkedOutlook.ticker, Date.now())) : Promise.resolve(null);
  const allowGuidance = allowAnalysis && !tokenized ? linkedOutlook ? tokenEvidence.then(Boolean) : true : false;
  const [market, perpetualRead, feeds, agentEvidence, { facts, officialSources, earningsEvidence, filingIssuer }, tokenIssuer] = await Promise.all([
    within(getBitgetMarketUniverse(), 18_000, null),
    within(getBitgetStockPerp(`${ticker}USDT`).then(asset => ({ asset })), 18_000, null),
    gatherIssuerEvidenceWithCoverage(ticker, issuer, sourceQuestion),
    request ? Promise.resolve([]) : agentKeyIssuerEvidence(ticker, issuer),
    within(latestFilingEvidence(ticker, asOf, sourceQuestion, question, allowGuidance), 18_000, { facts: [], officialSources: [], earningsEvidence: null, filingIssuer: null }),
    tokenEvidence,
  ]);
  const assets = market?.assets ?? [];
  const perpetual = perpetualRead?.asset ?? null;
  const snapshotInput = { ticker, assets, perpetual, feeds, agentEvidence, generatedAt, officialSources: [...officialSources, ...(tokenIssuer ? [tokenIssuer] : [])] };
  const { official, published: sources } = selectSnapshotEvidence(snapshotInput);
  const base = projectCompanySnapshot(snapshotInput, sources);
  const spot = assets.find(asset => asset.underlyingTicker === ticker && canonicalKindForMarketAsset(asset) === "reality_token") ?? null;
  const verifiedPerpetual = perpetual && perpetual.underlyingTicker === ticker && canonicalKindForMarketAsset(perpetual) === "us_stock_perpetual" ? perpetual : null;
  const model = allowAnalysis && !linkedOutlook && process.env.TIC_RESEARCH_ANSWER_SYNTHESIS === "1"
    ? await synthesizeResearch({
      question, marketScope: tokenized ? "tokenized" : "issuer", priorContext: !threadDecision.fresh && previous ? { question: previous.question, answer: previous.answer } : undefined,
      instrumentDefinitions: tokenized ? buildFlowInstrumentDefinitions([{ ticker, issuer, perp: verifiedPerpetual, spot }], tokenized) : undefined,
      assets: [{ ticker, issuer, sources: restorePublicSynthesisEvidence(sources, feeds.items) }],
    }, { budgetMs: 10_000, deadlineAt: generatedAt + 32_000 }).catch(() => null)
    : null;
  const fallback = allowAnalysis && !model && !tokenized && (!linkedOutlook || tokenIssuer) ? filingAnswer(question, facts, generatedAt, official, earningsEvidence ?? undefined, filingIssuer) : null;
  const answer = makeResearchAnswer(model?.rows ?? (fallback ? [{ ticker,
    ...(tokenIssuer ? explainLinkedIssuerOutlook(fallback, ticker, tokenIssuer) : fallback), status: fallback.status ?? "partial" as const }] : []), 1,
    unsafeContext ? UNRESOLVED_RESEARCH_CONTEXT : linkedOutlook && !tokenIssuer ? UNKNOWN_TOKEN_ISSUER :
      !tokenized || threadDecision.datedOutlook ? filingAnswerLimitation(question) : undefined);
  const researchThreadScope = threadDecision.thread;
  const limitations = [
    ...base.limitations,
    ...(market === null ? ["Bitget spot data was unavailable for this research snapshot."] : []),
    ...(perpetualRead === null ? ["Bitget stock-perpetual data was unavailable for this research snapshot."] : []),
  ];
  return { ...base, answer, limitations, ...(request ? { question, researchThreadScope } : {}) };
}
