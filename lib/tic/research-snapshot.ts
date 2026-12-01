import "server-only";
import { getBitgetMarketUniverse, getBitgetStockPerp, STOCK_PERP_UNIVERSE, type MarketAsset } from "@/lib/bitget-market";
import { gatherIssuerEvidenceWithCoverage, type FlowEvidence } from "@/lib/agent-flow-sources";
import { agentKeyIssuerEvidence } from "@/lib/agentkey-flow-sources";
import { canonicalKindForMarketAsset } from "@/lib/instrument-identity";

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

export function buildCompanySnapshot(input: {
  ticker: string;
  assets: MarketAsset[];
  perpetual: MarketAsset | null;
  feeds: Awaited<ReturnType<typeof gatherIssuerEvidenceWithCoverage>>;
  agentEvidence: FlowEvidence[];
  generatedAt?: number;
}) {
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
  const agentItems = [...new Map(input.agentEvidence.map(source => [source.url, source])).values()].slice(0, 20);
  const agentUrls = new Set(agentItems.map(source => source.url));
  const publicItems = [...new Map(input.feeds.items.map(source => [source.url, source])).values()]
    .filter(source => !agentUrls.has(source.url))
    .slice(0, maxSnapshotReferences - agentItems.length);
  const items = [...publicItems, ...agentItems].map(source => ({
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
    market: {
      tokenized_equity_spot: tokenizedSpot,
      stock_perpetual: perpetual,
    },
    evidence: {
      mode: "multi_query_headline_discovery" as const,
      note: "Recent public headline discovery across bounded public feeds and AgentKey when configured. Headlines and snippets are pointers, not verified article contents, complete coverage, or independent research conclusions.",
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

export async function runCompanySnapshot(ticker: string) {
  const marketPromise = getBitgetMarketUniverse();
  const [market, perpetual, feeds, agentEvidence] = await Promise.all([
    marketPromise,
    getBitgetStockPerp(`${ticker}USDT`),
    gatherIssuerEvidenceWithCoverage(ticker, ticker),
    agentKeyIssuerEvidence(ticker, ticker),
  ]);
  return buildCompanySnapshot({ ticker, assets: market.assets, perpetual, feeds, agentEvidence });
}
