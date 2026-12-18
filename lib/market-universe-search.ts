import type { MarketAsset } from "./bitget-market";

export type MarketUniverseFilter = "all" | "rtoken" | "rwa" | "crypto";

export function searchMarketUniverse<T extends Pick<MarketAsset, "kind" | "symbol" | "baseCoin" | "name" | "underlyingTicker">>(
  assets: readonly T[],
  query: string,
  filter: MarketUniverseFilter,
): T[] {
  const normalize = (value: string) => value.trim().replace(/\s+/gu, " ").toLowerCase();
  const term = normalize(query);
  const exactSymbol: T[] = [];
  const exactIdentity: T[] = [];
  const partial: T[] = [];
  for (const asset of assets) {
    if (filter !== "all" && asset.kind !== filter) continue;
    if (!term) {
      partial.push(asset);
      continue;
    }
    const symbol = asset.symbol.toLowerCase();
    const base = asset.baseCoin.toLowerCase();
    const underlying = asset.underlyingTicker?.toLowerCase() ?? "";
    if (symbol === term) exactSymbol.push(asset);
    else if (base === term || underlying === term) exactIdentity.push(asset);
    else if (`${symbol} ${base} ${normalize(asset.name)} ${underlying}`.includes(term)) partial.push(asset);
  }
  return [...exactSymbol, ...exactIdentity, ...partial];
}
