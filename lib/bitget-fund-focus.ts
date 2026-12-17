import type { BitgetInstrumentCatalog } from "./bitget-instrument-catalog.ts";

type CatalogRow = BitgetInstrumentCatalog["instruments"][number];

type Fund = Readonly<{
  base: string;
  isin: string;
  ticker: string;
  label: string;
  labelZh: string;
  issuer: string;
  issuerUrl: string;
  listingUrl: string;
  conflict?: "index" | "issuer" | "symbolType";
}>;

const december8 = "https://www.bitget.com/asia/support/articles/12560603902622";
const december9 = "https://www.bitget.com/support/articles/12560603902789";
const issuerFunds = new Map<string, Fund>([
  ["AVUVUSDT", {
    base: "AVUV", isin: "US0250728773", ticker: "AVUV",
    label: "US small-cap value", labelZh: "美国小盘价值股", issuer: "Avantis Investors",
    issuerUrl: "https://www.avantisinvestors.com/avantis-investments/en-us/avantis-us-small-cap-value-etf/AVUV/",
    listingUrl: december8,
  }],
  ["CIBRUSDT", {
    base: "CIBR", isin: "US33734X8469", ticker: "CIBR",
    label: "Cybersecurity", labelZh: "网络安全", issuer: "First Trust",
    issuerUrl: "https://www.ftportfolios.com/ETF/CIBR",
    listingUrl: december9, conflict: "symbolType",
  }],
  ["QTUMETFUSDT", {
    base: "QTUMETF", isin: "US26922A4206", ticker: "QTUM",
    label: "Quantum computing and machine learning", labelZh: "量子计算与机器学习", issuer: "Defiance",
    issuerUrl: "https://www.defianceetfs.com/qtum/",
    listingUrl: december9, conflict: "symbolType",
  }],
  ["SPMOUSDT", {
    base: "SPMO", isin: "US46138E3392", ticker: "SPMO",
    label: "US equity momentum", labelZh: "美股动量", issuer: "Invesco",
    issuerUrl: "https://www.invesco.com/us/en/financial-products/etfs/invesco-sp-500-momentum-etf.html",
    listingUrl: december8, conflict: "issuer",
  }],
  ["SPYMUSDT", {
    base: "SPYM", isin: "US78464A8541", ticker: "SPYM",
    label: "US large-cap equities", labelZh: "美国大盘股", issuer: "State Street",
    issuerUrl: "https://www.ssga.com/us/en/institutional/etfs/state-street-spdr-portfolio-sp-500-etf-spym",
    listingUrl: december8, conflict: "index",
  }],
  ["VXUSUSDT", {
    base: "VXUS", isin: "US9219097683", ticker: "VXUS",
    label: "International equities (ex-US)", labelZh: "美国以外的国际股票", issuer: "Vanguard",
    issuerUrl: "https://institutional.vanguard.com/assets/corp/fund_communications/pdf_publish/us-products/fact-sheet/F3369.pdf",
    listingUrl: december8,
  }],
]);

export function bitgetFundFocus({ instrument, sourceRecord: record }: CatalogRow) {
  const nativeId = instrument.nativeInstrumentId;
  const fund = issuerFunds.get(nativeId);
  if (!fund || instrument.providerId !== "bitget" || instrument.venueId !== "bitget"
    || instrument.venueProductId !== "USDT-FUTURES" || instrument.id !== "bitget:bitget:USDT-FUTURES:" + nativeId
    || instrument.instrumentType !== "us_etf_perpetual" || instrument.underlying?.assetClass !== "etf"
    || instrument.underlying.assetId !== "isin:" + fund.isin || instrument.underlying.symbol !== fund.base
    || instrument.baseUnit !== fund.base || instrument.priceUnit !== "USDT"
    || instrument.quoteCurrency !== "USDT" || instrument.settlementCurrency !== "USDT"
    || record.symbol !== nativeId || record.category !== "USDT-FUTURES" || record.baseCoin !== fund.base
    || record.quoteCoin !== "USDT" || record.marketRegion !== "US" || record.isRwa !== "YES"
    || record.isin !== fund.isin || record.type !== "perpetual" || record.instrumentType !== "etf") return null;

  const raw = record.rawProviderRecord;
  if (!raw || raw.duplicateProviderRecords !== undefined || raw.symbol !== nativeId
    || raw.category !== record.category || raw.baseCoin !== record.baseCoin || raw.quoteCoin !== record.quoteCoin
    || raw.isin !== record.isin || raw.type !== record.type || raw.instrumentType !== record.instrumentType
    || raw.marketRegion !== record.marketRegion || raw.isRwa !== record.isRwa || raw.symbolType !== record.symbolType) return null;

  const cryptoFlag = record.symbolType === "crypto" && fund.conflict === "symbolType";
  if (record.symbolType !== "stock" && !cryptoFlag) return null;
  return { ...fund, conflict: fund.conflict === "symbolType" && !cryptoFlag ? undefined : fund.conflict };
}

export function matchesFundFocus(row: CatalogRow, needle: string) {
  const fund = bitgetFundFocus(row);
  if (!fund) return false;
  const plain = (value: string) => value.toLowerCase().replace(/([a-z])[-‐‑–](?=[a-z])/g, "$1 ");
  const term = plain(needle);
  return [fund.issuer, fund.label, fund.labelZh, fund.ticker].some(value => plain(value).includes(term));
}
