import type { BitgetInstrumentCatalog } from "./bitget-instrument-catalog.ts";
import { matchesFundFocus } from "./bitget-fund-focus.ts";

type CatalogRow = BitgetInstrumentCatalog["instruments"][number];
type CatalogOrder = "best_match" | "ascending" | "descending";

function matchTier(row: CatalogRow, needle: string) {
  const { instrument, sourceRecord } = row;
  const nativeId = instrument.nativeInstrumentId.toLowerCase();
  const ticker = instrument.underlying?.symbol.toLowerCase() ?? "";
  const base = sourceRecord.baseCoin.toLowerCase();
  const issuer = sourceRecord.fullName?.toLowerCase() ?? "";

  if (nativeId === needle) return 0;
  if (ticker === needle) return 1;
  if (base === needle || issuer === needle) return 2;
  const symbols = [nativeId, ticker, base];
  if (symbols.some(symbol => symbol.startsWith(needle))) return 3;
  if (symbols.some(symbol => symbol.includes(needle))) return 4;
  if (issuer.startsWith(needle)) return 5;
  if (issuer.includes(needle) || [nativeId, ticker, issuer, base].filter(Boolean).join(" ").includes(needle)) return 6;
  return matchesFundFocus(row, needle) ? 7 : -1;
}

export function searchBitgetCatalog(rows: readonly CatalogRow[], query: string, order: CatalogOrder = "best_match") {
  const needle = query.trim().toLowerCase();
  const tiers: CatalogRow[][] = Array.from({ length: 8 }, () => []);
  for (const row of rows) {
    const tier = needle ? matchTier(row, needle) : 0;
    if (tier !== -1) tiers[tier].push(row);
  }
  const matches = tiers.flat();
  if (order === "best_match") return matches;
  const direction = order === "ascending" ? 1 : -1;
  return matches.sort((a, b) => direction * a.instrument.nativeInstrumentId.localeCompare(b.instrument.nativeInstrumentId, "en"));
}
