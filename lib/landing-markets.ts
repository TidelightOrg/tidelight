import type { MarketAsset } from "./bitget-market";

export type LandingMarket = { symbol: string; ticker: string; logoUrl: string | null };

export function landingMarkets(assets: readonly MarketAsset[]): LandingMarket[] {
  const markets: LandingMarket[] = [];
  const seen = new Set<string>();
  for (const asset of assets) {
    const ticker = asset.underlyingTicker;
    if (!asset.isReality || asset.kind !== "rtoken" || !ticker || seen.has(ticker)) continue;
    markets.push({ symbol: asset.symbol, ticker, logoUrl: asset.logoUrl });
    seen.add(ticker);
    if (markets.length === 5) break;
  }
  return markets;
}
