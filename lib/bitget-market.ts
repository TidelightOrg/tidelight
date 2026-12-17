import { getBitgetSpotListings, isBitgetRealityEquitySpot } from "./bitget-spot-listing-cache.ts";

export type BitgetEnvelope<T> = { code: string; msg?: string; requestTime?: number; data: T };

export type BitgetInstrument = {
  symbol: string;
  category: string;
  baseCoin: string;
  quoteCoin: string;
  status?: string;
  isRwa?: string;
  isReality?: string;
  instrumentType?: string;
  symbolType?: string;
  type?: string;
  pricePrecision?: string;
  quantityPrecision?: string;
};

export type BitgetTicker = {
  symbol: string;
  category: string;
  lastPrice: string;
  openPrice24h?: string;
  highPrice24h?: string;
  lowPrice24h?: string;
  price24hPcnt?: string;
  volume24h?: string;
  turnover24h?: string;
  platformTurnover24h?: string;
  ts?: string;
};

export type BitgetPublicFill = {
  price: string;
  ts: string;
};

export type BitgetTradeQuote = { price: number; providerTimestamp: number };

export type RealityStockInfo = {
  symbol: string;
  code: string;
  name: string;
  tradingPeriod?: string[] | string;
  weekendTradable?: string;
};

export type MarketAsset = {
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  name: string;
  underlyingTicker: string | null;
  kind: "rtoken" | "rwa" | "crypto";
  isReality: boolean;
  isRwa: boolean;
  weekendTradable: boolean | null;
  tradingSessions: string[];
  marketSession: { market: string; daylightType: string | null; schedule: Array<{ state: string; timeZone: string; startTime: string; endTime: string }> } | null;
  marketSessionStatus: "available" | "unavailable";
  lastPrice: number;
  open24h: number | null;
  change24h: number | null;
  high24h: number | null;
  low24h: number | null;
  volume24h: number | null;
  turnover24h: number | null;
  providerTimestamp: number | null;
  receivedAt?: number;
  instrumentStatus?: string | null;
  logoUrl: string | null;
};

export type CandleInterval = "15m" | "1H" | "4H" | "1D";
export type AlphaMarketCategory = "SPOT" | "USDT-FUTURES";
export const STOCK_PERP_UNIVERSE = ["NVDAUSDT", "AMDUSDT", "MSFTUSDT", "AAPLUSDT", "METAUSDT", "AMZNUSDT", "GOOGLUSDT", "TSLAUSDT", "INTCUSDT", "ASMLUSDT", "QCOMUSDT", "MUUSDT", "MSTRUSDT", "CRCLUSDT", "QQQUSDT", "RDDTUSDT", "PLTRUSDT", "HOODUSDT", "UNHUSDT", "LLYUSDT", "FUTUUSDT", "APPUSDT", "ORCLUSDT", "BABAUSDT", "MRVLUSDT", "ARMUSDT", "PEPUSDT", "GMEUSDT", "MAUSDT", "JDUSDT", "IBMUSDT", "CSCOUSDT", "MCDUSDT", "GEUSDT"] as const;
export type MarketCandle = {
  timestamp: number;
  providerTimestamp?: number | null;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  turnover: number | null;
};
export type MarketFundingSettlement = { timestamp: number; rate: number };
export type BitgetStockPerpContractSpecification = {
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  makerFeeRate: string;
  takerFeeRate: string;
  minTradeNum: string;
  minTradeUSDT: string;
  priceEndStep: string;
  pricePlace: string;
  volumePlace: string;
  sizeMultiplier: string;
  maxOrderQty: string | null;
  maxMarketOrderQty: string | null;
  minLever: string;
  maxLever: string;
  openCostUpRatio: string;
  posLimit: string;
  supportMarginCoins: string[];
  symbolType: string;
  symbolStatus: string;
  fundInterval: "4" | "8";
  isRwa: string | null;
};
export type BitgetStockPerpContractCapture = {
  specification: BitgetStockPerpContractSpecification;
  providerTimestamp: number;
  receivedAt: number;
};
export type BitgetFundingMark = { fundingTimestamp: number; candleTimestamp: number; close: number };
export type BitgetHistoricalMarkCandle = { timestamp: number; open: number; high: number; low: number; close: number };
export type BitgetHistoricalFundingMarkCapture = { marks: BitgetFundingMark[]; candles: BitgetHistoricalMarkCandle[]; providerTimestamp: number; receivedAt: number };
export type BitgetStockPerpPositionTier = { symbol: string; level: string; startUnit: string; endUnit: string; leverage: string; keepMarginRate: string };
export type BitgetStockPerpPositionTierCapture = { tiers: BitgetStockPerpPositionTier[]; providerTimestamp: number; receivedAt: number };

type RealityMarketState = {
  market: string;
  daylightType?: string;
  stateList?: Array<{ state: string; timeZone: string; startTime: string; endTime: string }>;
};

let bitgetFundingPageQueue = Promise.resolve();
let lastBitgetFundingPageStartedAt = 0;

async function paceBitgetFundingPage() {
  let release!: () => void;
  const previous = bitgetFundingPageQueue;
  bitgetFundingPageQueue = new Promise(resolve => { release = resolve; });
  await previous;
  const waitMs = Math.max(0, 55 - (Date.now() - lastBitgetFundingPageStartedAt));
  if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
  lastBitgetFundingPageStartedAt = Date.now();
  release();
}

const API = "https://api.bitget.com/api/v3";
const companyDomains: Record<string, string> = {
  AAPL: "apple.com", MSFT: "microsoft.com", NVDA: "nvidia.com", AMZN: "amazon.com", GOOGL: "google.com", MRNA: "modernatx.com",
  GOOG: "google.com", META: "meta.com", TSLA: "tesla.com", AMD: "amd.com", NFLX: "netflix.com",
  AVGO: "broadcom.com", ORCL: "oracle.com", INTC: "intel.com", JPM: "jpmorganchase.com", WMT: "walmart.com",
  DIS: "thewaltdisneycompany.com", COIN: "coinbase.com", PLTR: "palantir.com", MSTR: "strategy.com", XOM: "exxonmobil.com",
  COST: "costco.com", CRM: "salesforce.com", QCOM: "qualcomm.com", BA: "boeing.com", UBER: "uber.com",
  ABBV: "abbvie.com", ABT: "abbott.com", ACN: "accenture.com", ADBE: "adobe.com", ADI: "analog.com",
  ADP: "adp.com", AMAT: "appliedmaterials.com", AMGN: "amgen.com", AMT: "americantower.com", ARM: "arm.com",
  ASML: "asml.com", BAC: "bankofamerica.com", BABA: "alibabagroup.com", BKNG: "bookingholdings.com", BMY: "bms.com",
  C: "citigroup.com", CAT: "caterpillar.com", CHTR: "charter.com", CL: "colgatepalmolive.com", CMCSA: "comcast.com",
  COP: "conocophillips.com", CVS: "cvshealth.com", CVX: "chevron.com", DE: "deere.com", DELL: "dell.com",
  GE: "ge.com", GILD: "gilead.com", GS: "goldmansachs.com", HD: "homedepot.com", HON: "honeywell.com",
  IBM: "ibm.com", JNJ: "jnj.com", KO: "coca-cola.com", LIN: "linde.com", LLY: "lilly.com",
  LMT: "lockheedmartin.com", LOW: "lowes.com", MA: "mastercard.com", MCD: "mcdonalds.com", MDT: "medtronic.com",
  MRK: "merck.com", MS: "morganstanley.com", MU: "micron.com", NKE: "nike.com", NOW: "servicenow.com",
  PEP: "pepsico.com", PFE: "pfizer.com", PG: "pg.com", PM: "pmi.com", RTX: "rtx.com",
  SBUX: "starbucks.com", SCHW: "schwab.com", SIEGY: "siemens.com", SO: "southerncompany.com", T: "att.com",
  TMO: "thermofisher.com", TMUS: "t-mobile.com", TSM: "tsmc.com", V: "visa.com", VZ: "verizon.com",
  UPS: "ups.com", UNH: "unitedhealthgroup.com", WFC: "wellsfargo.com", WBD: "wbd.com",
  AXP: "americanexpress.com", BX: "blackstone.com", CEG: "constellationenergy.com", CRWD: "crowdstrike.com",
  PANW: "paloaltonetworks.com", SHOP: "shopify.com", SPOT: "spotify.com", QRVO: "qorvo.com", SPY: "ssga.com",
  HYG: "ishares.com", LQD: "ishares.com", IVV: "ishares.com", MUB: "ishares.com", IDEV: "ishares.com",
  IEFA: "ishares.com", VTEB: "vanguard.com", EWZ: "ishares.com", SOXL: "direxion.com",
};

const issuerNames: Record<string, string> = {
  AAPL: "Apple Inc.", MSFT: "Microsoft Corporation", NVDA: "NVIDIA Corporation", AMZN: "Amazon.com, Inc.", MRNA: "Moderna, Inc.",
  GOOGL: "Alphabet Inc.", GOOG: "Alphabet Inc.", META: "Meta Platforms, Inc.", TSLA: "Tesla, Inc.",
  AMD: "Advanced Micro Devices, Inc.", NFLX: "Netflix, Inc.", AVGO: "Broadcom Inc.", ORCL: "Oracle Corporation",
  INTC: "Intel Corporation", JPM: "JPMorgan Chase & Co.", WMT: "Walmart Inc.", DIS: "The Walt Disney Company",
  COIN: "Coinbase Global, Inc.", PLTR: "Palantir Technologies Inc.", MSTR: "Strategy Inc.", XOM: "Exxon Mobil Corporation",
  COST: "Costco Wholesale Corporation", CRM: "Salesforce, Inc.", QCOM: "QUALCOMM Incorporated", BA: "The Boeing Company",
  UBER: "Uber Technologies, Inc.", ABBV: "AbbVie Inc.", ABT: "Abbott Laboratories", ACN: "Accenture plc",
  ADBE: "Adobe Inc.", ADI: "Analog Devices, Inc.", ADP: "Automatic Data Processing, Inc.", AMAT: "Applied Materials, Inc.",
  AMGN: "Amgen Inc.", AMT: "American Tower Corporation", ARM: "Arm Holdings plc", ASML: "ASML Holding N.V.",
  BAC: "Bank of America Corporation", BABA: "Alibaba Group Holding Limited", BKNG: "Booking Holdings Inc.", BMY: "Bristol Myers Squibb Company",
  C: "Citigroup Inc.", CAT: "Caterpillar Inc.", CL: "Colgate-Palmolive Company", CMCSA: "Comcast Corporation",
  COP: "ConocoPhillips", CVS: "CVS Health Corporation", CVX: "Chevron Corporation", DE: "Deere & Company",
  DELL: "Dell Technologies Inc.", GE: "GE Aerospace", GILD: "Gilead Sciences, Inc.", GS: "The Goldman Sachs Group, Inc.",
  HD: "The Home Depot, Inc.", HON: "Honeywell International Inc.", IBM: "International Business Machines Corporation",
  JNJ: "Johnson & Johnson", KO: "The Coca-Cola Company", LIN: "Linde plc", LLY: "Eli Lilly and Company",
  LMT: "Lockheed Martin Corporation", LOW: "Lowe's Companies, Inc.", MA: "Mastercard Incorporated", MCD: "McDonald's Corporation",
  MDT: "Medtronic plc", MRK: "Merck & Co., Inc.", MS: "Morgan Stanley", MU: "Micron Technology, Inc.",
  NKE: "NIKE, Inc.", NOW: "ServiceNow, Inc.", PEP: "PepsiCo, Inc.", PFE: "Pfizer Inc.", PG: "The Procter & Gamble Company",
  PM: "Philip Morris International Inc.", RTX: "RTX Corporation", SBUX: "Starbucks Corporation", SCHW: "The Charles Schwab Corporation",
  SO: "The Southern Company", T: "AT&T Inc.", TMO: "Thermo Fisher Scientific Inc.", TMUS: "T-Mobile US, Inc.",
  TSM: "Taiwan Semiconductor Manufacturing Company", V: "Visa Inc.", VZ: "Verizon Communications Inc.", UPS: "United Parcel Service, Inc.",
  UNH: "UnitedHealth Group Incorporated", WFC: "Wells Fargo & Company", WBD: "Warner Bros. Discovery, Inc.",
  AXP: "American Express Company", BX: "Blackstone Inc.", CEG: "Constellation Energy Corporation", CRWD: "CrowdStrike Holdings, Inc.",
  PANW: "Palo Alto Networks, Inc.", SHOP: "Shopify Inc.", SPOT: "Spotify Technology S.A.",
  QRVO: "Qorvo, Inc.", SPY: "SPDR S&P 500 ETF Trust",
  HYG: "iShares iBoxx $ High Yield Corporate Bond ETF", LQD: "iShares iBoxx $ Investment Grade Corporate Bond ETF",
  IVV: "iShares Core S&P 500 ETF", MUB: "iShares National Muni Bond ETF", IDEV: "iShares Core MSCI International Developed Markets ETF",
  VTEB: "Vanguard Tax-Exempt Bond ETF", IEFA: "iShares Core MSCI EAFE ETF", EWZ: "iShares MSCI Brazil ETF",
  SOXL: "Direxion Daily Semiconductor Bull 3X Shares",
};

export function getIssuerName(ticker: string): string {
  const symbol = ticker.trim().toUpperCase();
  return issuerNames[symbol] ?? symbol;
}

async function fetchBitget<T>(path: string, revalidate: number, timeoutMs = 9000): Promise<BitgetEnvelope<T>> {
  const response = await fetch(`${API}${path}`, {
    headers: { Accept: "application/json" },
    ...(revalidate > 0 ? { next: { revalidate } } : { cache: "no-store" as const }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Bitget returned HTTP ${response.status}`);
  const body = (await response.json()) as BitgetEnvelope<T>;
  if (body.code !== "00000" || body.data === undefined || body.data === null) throw new Error(`Bitget market response ${body.code ?? "invalid"}`);
  if (revalidate > 0 && typeof body.requestTime === "number" && Number.isSafeInteger(body.requestTime) && Date.now() - body.requestTime > revalidate * 2_000) {
    try {
      return await fetchBitget<T>(path, 0, timeoutMs);
    } catch {
      return body;
    }
  }
  return body;
}

function numberOrNull(value: string | undefined): number | null {
  if (value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function providerDecimal(value: unknown, label: string, { min = 0, max = Number.MAX_VALUE, optional = false } = {}): string | null {
  if (value == null || (typeof value === "string" && value.trim() === "")) {
    if (optional) return null;
    throw new Error(`Bitget contract specification is missing ${label}.`);
  }
  if (typeof value !== "string" && typeof value !== "number") throw new Error(`Bitget contract specification has an invalid ${label}.`);
  const raw = String(value);
  const numeric = Number(raw);
  if (!/^(?:\d+)(?:\.\d+)?$/.test(raw) || !Number.isFinite(numeric) || numeric < min || numeric > max) throw new Error(`Bitget contract specification has an invalid ${label}.`);
  return raw;
}

function providerInteger(value: unknown, label: string, max = 18): string {
  const raw = typeof value === "number" || typeof value === "string" ? String(value) : "";
  const numeric = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(numeric) || numeric > max) throw new Error(`Bitget contract specification has an invalid ${label}.`);
  return raw;
}

async function fetchBitgetClassic<T>(path: string): Promise<BitgetEnvelope<T>> {
  await paceBitgetFundingPage();
  const response = await fetch(`https://api.bitget.com/api/v2/mix/${path}`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(9_000),
  });
  if (!response.ok) throw new Error(`Bitget contract market returned HTTP ${response.status}`);
  const body = await response.json() as BitgetEnvelope<T>;
  if (body.code !== "00000" || body.data == null || !Number.isSafeInteger(body.requestTime) || body.requestTime! <= 0) throw new Error("Bitget returned an invalid contract market response.");
  return body;
}

export async function getBitgetStockPerpContractSpecification(symbol: string): Promise<BitgetStockPerpContractCapture> {
  if (!STOCK_PERP_UNIVERSE.includes(symbol as typeof STOCK_PERP_UNIVERSE[number])) throw new Error("Contract specifications are available only for supported Bitget stock perpetuals.");
  const query = new URLSearchParams({ productType: "USDT-FUTURES", symbol });
  const body = await fetchBitgetClassic<Array<Record<string, unknown>>>(`market/contracts?${query}`);
  const row = body.data.find(item => item?.symbol === symbol);
  if (!row) throw new Error("Bitget did not return the requested stock-perpetual contract specification.");
  const stringField = (value: unknown, label: string) => {
    if (typeof value !== "string" || !value.trim() || value.length > 48) throw new Error(`Bitget contract specification has an invalid ${label}.`);
    return value;
  };
  const makerFeeRate = providerDecimal(row.makerFeeRate, "maker fee", { max: 1 })!;
  const takerFeeRate = providerDecimal(row.takerFeeRate, "taker fee", { max: 1 })!;
  const minTradeNum = providerDecimal(row.minTradeNum, "minimum quantity", { min: Number.MIN_VALUE })!;
  const minTradeUSDT = providerDecimal(row.minTradeUSDT, "minimum order notional", { min: Number.MIN_VALUE })!;
  const sizeMultiplier = providerDecimal(row.sizeMultiplier, "quantity multiplier", { min: Number.MIN_VALUE })!;
  const maxOrderQty = providerDecimal(row.maxOrderQty, "maximum quantity", { optional: true });
  const maxMarketOrderQty = providerDecimal(row.maxMarketOrderQty, "maximum market quantity", { optional: true });
  const minLever = providerDecimal(row.minLever, "minimum leverage", { min: Number.MIN_VALUE, max: 1000 })!;
  const maxLever = providerDecimal(row.maxLever, "maximum leverage", { min: Number.MIN_VALUE, max: 1000 })!;
  if (Number(maxLever) < Number(minLever)) throw new Error("Bitget contract leverage bounds are inconsistent.");
  const fundInterval = String(row.fundInterval ?? "");
  if (fundInterval !== "4" && fundInterval !== "8") throw new Error("Bitget did not return a supported stock-perpetual funding interval.");
  const supportMarginCoins = Array.isArray(row.supportMarginCoins) ? row.supportMarginCoins.filter((coin): coin is string => typeof coin === "string" && coin.length <= 16) : [];
  if (!supportMarginCoins.includes("USDT")) throw new Error("The captured contract does not confirm USDT as a supported margin asset.");
  const specification: BitgetStockPerpContractSpecification = {
    symbol,
    baseCoin: stringField(row.baseCoin, "base currency"),
    quoteCoin: stringField(row.quoteCoin, "quote currency"),
    makerFeeRate,
    takerFeeRate,
    minTradeNum,
    minTradeUSDT,
    priceEndStep: providerDecimal(row.priceEndStep, "price increment", { min: Number.MIN_VALUE })!,
    pricePlace: providerInteger(row.pricePlace, "price precision"),
    volumePlace: providerInteger(row.volumePlace, "quantity precision"),
    sizeMultiplier,
    maxOrderQty,
    maxMarketOrderQty,
    minLever,
    maxLever,
    openCostUpRatio: providerDecimal(row.openCostUpRatio, "opening cost ratio", { max: 1 })!,
    posLimit: providerDecimal(row.posLimit, "position limit", { optional: true }) ?? "0",
    supportMarginCoins: [...new Set(supportMarginCoins)].sort(),
    symbolType: stringField(row.symbolType, "contract type"),
    symbolStatus: stringField(row.symbolStatus, "contract status"),
    fundInterval,
    isRwa: typeof row.isRwa === "string" ? row.isRwa.slice(0, 8) : null,
  };
  if (specification.symbolType !== "perpetual" || specification.symbolStatus !== "normal") throw new Error("The Bitget stock-perpetual contract is not currently in normal trading status.");
  const receivedAt = Date.now();
  if (body.requestTime! > receivedAt + 5_000 || receivedAt - body.requestTime! > 120_000) throw new Error("Bitget returned a stale contract specification.");
  return { specification, providerTimestamp: body.requestTime!, receivedAt };
}

export async function getBitgetHistoricalFundingMarkPrices(symbol: string, settlements: MarketFundingSettlement[], includeCandlesFrom?: number, includeCandlesThrough?: number): Promise<BitgetHistoricalFundingMarkCapture> {
  const fourHours = 4 * 60 * 60 * 1000;
  const maxAge = 90 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  if (!STOCK_PERP_UNIVERSE.includes(symbol as typeof STOCK_PERP_UNIVERSE[number]) || !settlements.length || settlements.length > 1000) throw new Error("Historical mark prices are available only for supported stock-perpetual funding settlements.");
  const ordered = [...settlements].sort((left, right) => left.timestamp - right.timestamp);
  if (ordered.some((item, index) => !Number.isSafeInteger(item.timestamp) || item.timestamp % fourHours !== 0 || (index > 0 && item.timestamp <= ordered[index - 1].timestamp))) throw new Error("The Bitget funding timestamps do not align with 4-hour mark candles.");
  const firstCandle = includeCandlesFrom ?? ordered[0].timestamp - fourHours;
  const latestSettlementMark = ordered.at(-1)!.timestamp - fourHours;
  const lastCandle = includeCandlesThrough ?? latestSettlementMark;
  if (!Number.isSafeInteger(firstCandle) || firstCandle % fourHours !== 0 || firstCandle > ordered[0].timestamp - fourHours || firstCandle < now - maxAge
    || !Number.isSafeInteger(lastCandle) || lastCandle % fourHours !== 0 || lastCandle < latestSettlementMark || lastCandle + fourHours > now || lastCandle < firstCandle
    || ordered.at(-1)!.timestamp > now) throw new Error("Historical mark prices are outside Bitget's supported 90-day archive window.");
  const candles = new Map<number, { open: number; high: number; low: number; close: number }>();
  let providerTimestamp = 0;
  const pageIntervals = 200;
  for (let pageStart = firstCandle; pageStart <= lastCandle; pageStart += pageIntervals * fourHours) {
    const pageEnd = Math.min(lastCandle, pageStart + (pageIntervals - 1) * fourHours);
    const query = new URLSearchParams({ symbol, productType: "USDT-FUTURES", granularity: "4H", startTime: String(pageStart), endTime: String(pageEnd + fourHours), limit: String(pageIntervals) });
    const body = await fetchBitgetClassic<string[][]>(`market/history-mark-candles?${query}`);
    const pageReceivedAt = Date.now();
    if (body.requestTime! > pageReceivedAt + 5_000 || pageReceivedAt - body.requestTime! > 120_000) throw new Error("Bitget returned a stale historical mark-price page.");
    providerTimestamp = Math.max(providerTimestamp, body.requestTime ?? 0);
    for (const row of body.data) {
      if (!Array.isArray(row) || row.length < 5) throw new Error("Bitget returned an invalid historical mark-price candle.");
      const timestamp = numberOrNull(row[0]);
      const [open, high, low, close] = row.slice(1, 5).map(value => numberOrNull(value));
      if (timestamp === null || !Number.isSafeInteger(timestamp) || timestamp < pageStart || timestamp > pageEnd || timestamp % fourHours !== 0 || open === null || high === null || low === null || close === null || Math.min(open, high, low, close) <= 0 || high < Math.max(open, close, low) || low > Math.min(open, close, high)) throw new Error("Bitget returned malformed historical mark-price values.");
      const prior = candles.get(timestamp);
      if (prior && (prior.open !== open || prior.high !== high || prior.low !== low || prior.close !== close)) throw new Error("Bitget returned conflicting historical mark-price candles.");
      candles.set(timestamp, { open, high, low, close });
    }
  }
  const marks = ordered.map(settlement => {
    const candleTimestamp = settlement.timestamp - fourHours;
    const candle = candles.get(candleTimestamp);
    if (!candle) throw new Error("Bitget historical mark-price coverage is incomplete at a funding settlement.");
    return { fundingTimestamp: settlement.timestamp, candleTimestamp, close: candle.close };
  });
  const receivedAt = Date.now();
  if (!providerTimestamp || providerTimestamp > receivedAt + 5_000 || receivedAt - providerTimestamp > 120_000) throw new Error("Bitget returned a stale historical mark-price capture.");
  const markCandles = [...candles.entries()].sort(([left], [right]) => left - right).map(([timestamp, candle]) => ({ timestamp, ...candle }));
  return { marks, candles: markCandles, providerTimestamp, receivedAt };
}

export async function getBitgetStockPerpPositionTiers(symbol: string): Promise<BitgetStockPerpPositionTierCapture> {
  if (!STOCK_PERP_UNIVERSE.includes(symbol as typeof STOCK_PERP_UNIVERSE[number])) throw new Error("Position tiers are available only for supported Bitget stock perpetuals.");
  const query = new URLSearchParams({ productType: "USDT-FUTURES", symbol });
  const body = await fetchBitgetClassic<Array<Record<string, unknown>>>(`market/query-position-lever?${query}`);
  const tiers = body.data.map((row): BitgetStockPerpPositionTier => {
    if (!row || row.symbol !== symbol) throw new Error("Bitget returned a position tier for a different contract.");
    const decimal = (value: unknown, label: string, { positive = false, max = Number.MAX_VALUE } = {}) => {
      const raw = typeof value === "string" || typeof value === "number" ? String(value) : "";
      const number = Number(raw);
      if (!/^(?:\d+)(?:\.\d+)?$/.test(raw) || !Number.isFinite(number) || number < (positive ? Number.MIN_VALUE : 0) || number > max) throw new Error(`Bitget returned an invalid ${label} in the position tier.`);
      return raw;
    };
    return {
      symbol,
      level: providerInteger(row.level, "position tier level", 100),
      startUnit: decimal(row.startUnit, "position tier lower notional"),
      endUnit: decimal(row.endUnit, "position tier upper notional", { positive: true }),
      leverage: decimal(row.leverage, "position tier maximum leverage", { positive: true, max: 1000 }),
      keepMarginRate: decimal(row.keepMarginRate, "maintenance margin rate", { positive: true, max: 1 }),
    };
  }).sort((left, right) => Number(left.level) - Number(right.level));
  if (!tiers.length || tiers.some((tier, index) => Number(tier.level) !== index + 1 || Number(tier.endUnit) <= Number(tier.startUnit) || Number(tier.keepMarginRate) >= 1 || Number(tier.leverage) < 1
    || (index === 0 ? Number(tier.startUnit) !== 0 : Number(tier.startUnit) !== Number(tiers[index - 1].endUnit)))) throw new Error("Bitget returned an incomplete or inconsistent position-tier schedule.");
  const receivedAt = Date.now();
  if (body.requestTime! > receivedAt + 5_000 || receivedAt - body.requestTime! > 120_000) throw new Error("Bitget returned stale position-tier data.");
  return { tiers, providerTimestamp: body.requestTime!, receivedAt };
}

function getLogo(baseCoin: string, underlyingTicker: string | null, isReality: boolean): string | null {
  if (underlyingTicker && companyDomains[underlyingTicker]) {
    return `https://www.google.com/s2/favicons?domain=${companyDomains[underlyingTicker]}&sz=128`;
  }
  if (isReality && underlyingTicker && /^[A-Z][A-Z0-9.\-]{0,9}$/.test(underlyingTicker)) {
    return `https://img.loadlogo.com/ticker/${encodeURIComponent(underlyingTicker)}?size=128&format=webp`;
  }
  if (isReality) return null;
  const coin = baseCoin.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (coin && coin.length <= 16) return `https://assets.coincap.io/assets/icons/${coin}@2x.png`;
  return null;
}

export function getIssuerWebsite(underlyingTicker: string | null): string | null {
  if (!underlyingTicker) return null;
  const domain = companyDomains[underlyingTicker.toUpperCase()];
  return domain ? `https://www.${domain}` : null;
}

function getAssetName(stock: RealityStockInfo | undefined, underlyingTicker: string | null, baseCoin: string): string {
  if (underlyingTicker && issuerNames[underlyingTicker]) return issuerNames[underlyingTicker];
  return stock?.name || baseCoin;
}

export async function getBitgetMarketUniverse() {
  const [instrumentsResult, tickersResult, stockInfoResult, sessionsResult] = await Promise.allSettled([
    getBitgetSpotListings(),
    fetchBitget<BitgetTicker[]>("/market/tickers?category=SPOT", 12),
    fetchBitget<RealityStockInfo[]>("/reality/market/stock-info", 3600, 4500),
    fetchBitget<RealityMarketState>("/reality/market/states", 60, 5000),
  ]);
  if (instrumentsResult.status === "rejected") throw instrumentsResult.reason;
  if (tickersResult.status === "rejected") throw tickersResult.reason;
  if (sessionsResult.status === "rejected") console.warn("bitget-market-session-fetch-failed", sessionsResult.reason instanceof Error ? sessionsResult.reason.message : "unknown");
  const receivedAt = Date.now();
  const instruments = instrumentsResult.value;
  const tickers = tickersResult.value.data;
  const stocks = stockInfoResult.status === "fulfilled" ? stockInfoResult.value.data : [];
  const session = sessionsResult.status === "fulfilled" && sessionsResult.value.data.market === "US" ? sessionsResult.value.data : null;
  const stockByPair = new Map(stocks.map((stock) => [stock.symbol.toUpperCase(), stock]));
  const tickerByPair = new Map(tickers.map((ticker) => [ticker.symbol.toUpperCase(), ticker]));
  const assets = instruments
    .filter((instrument) => instrument.category === "SPOT" && instrument.quoteCoin === "USDT" && (!instrument.status || instrument.status === "online"))
    .flatMap((instrument): MarketAsset[] => {
      const ticker = tickerByPair.get(instrument.symbol.toUpperCase());
      if (!ticker) return [];
      const reality = isBitgetRealityEquitySpot(instrument);
      const rwa = instrument.isRwa?.toLowerCase() === "yes";
      const stock = reality ? stockByPair.get(instrument.symbol.toUpperCase()) : undefined;
      const underlyingTicker = stock?.code?.toUpperCase() ?? null;
      const lastPrice = numberOrNull(ticker.lastPrice);
      if (lastPrice === null) return [];
      const sessions = Array.isArray(stock?.tradingPeriod) ? stock.tradingPeriod : stock?.tradingPeriod ? [stock.tradingPeriod] : [];
      return [{
        symbol: instrument.symbol,
        baseCoin: instrument.baseCoin,
        quoteCoin: instrument.quoteCoin,
        name: getAssetName(stock, underlyingTicker, instrument.baseCoin),
        underlyingTicker,
        kind: reality ? "rtoken" : rwa ? "rwa" : "crypto",
        isReality: reality,
        isRwa: rwa,
        weekendTradable: stock ? stock.weekendTradable?.toLowerCase() === "yes" : null,
        tradingSessions: sessions,
        marketSession: reality && session ? { market: session.market, daylightType: session.daylightType ?? null, schedule: session.stateList ?? [] } : null,
        marketSessionStatus: reality && session?.stateList?.length ? "available" : "unavailable",
        receivedAt,
        instrumentStatus: instrument.status ?? null,
        lastPrice,
        open24h: numberOrNull(ticker.openPrice24h),
        change24h: numberOrNull(ticker.price24hPcnt),
        high24h: numberOrNull(ticker.highPrice24h),
        low24h: numberOrNull(ticker.lowPrice24h),
        volume24h: numberOrNull(ticker.volume24h),
        turnover24h: numberOrNull(ticker.turnover24h),
        providerTimestamp: numberOrNull(ticker.ts),
        logoUrl: getLogo(instrument.baseCoin, underlyingTicker, reality),
      }];
    })
    .sort((left, right) => Number(right.isReality) - Number(left.isReality) || (right.turnover24h ?? 0) - (left.turnover24h ?? 0));
  const usdtSpotListings = instruments.filter((instrument) => instrument.category === "SPOT" && instrument.quoteCoin === "USDT");
  const listedRealityCount = new Set(usdtSpotListings.filter(isBitgetRealityEquitySpot).map(instrument => instrument.symbol)).size;
  const liveRealityCount = new Set(assets.filter(asset => asset.isReality).map(asset => asset.symbol)).size;

  return {
    provider: "Bitget",
    source: `${API}/market/tickers?category=SPOT`,
    generatedAt: receivedAt,
    receivedAt,
    timestampTimezone: "UTC",
    assets,
    session: session ? { market: session.market, daylightType: session.daylightType ?? null, schedule: session.stateList ?? [] } : null,
    marketSessionStatus: sessionsResult.status === "rejected" ? "unavailable" : session?.stateList?.length ? "available" : "empty",
    coverage: { total: assets.length, rTokens: liveRealityCount, listedRTokens: listedRealityCount, listedSpotPairs: usdtSpotListings.length, unavailableRTokens: Math.max(0, listedRealityCount - liveRealityCount), rwa: assets.filter((asset) => asset.isRwa).length, crypto: assets.filter((asset) => asset.kind === "crypto").length },
    staleAfterMs: 120_000,
    metadataStatus: stockInfoResult.status === "fulfilled" ? "available" : "partial",
  };
}

export async function getBitgetAsset(symbol: string): Promise<MarketAsset | null> {
  const marketQuery = new URLSearchParams({ category: "SPOT", symbol });
  const stockQuery = new URLSearchParams({ symbol });
  const instruments = await fetchBitget<BitgetInstrument[]>(`/market/instruments?${marketQuery}`, 1800);
  const instrument = instruments.data.find((item) => item.category === "SPOT" && item.symbol.toUpperCase() === symbol);
  if (!instrument) return null;
  const reality = isBitgetRealityEquitySpot(instrument);
  const [tickers, stockInfo, states] = await Promise.all([
    fetchBitget<BitgetTicker[]>(`/market/tickers?${marketQuery}`, 12),
    reality
      ? fetchBitget<RealityStockInfo[]>(`/reality/market/stock-info?${stockQuery}`, 3600, 4500).catch(() => null)
      : Promise.resolve(null),
    reality
      ? fetchBitget<RealityMarketState>("/reality/market/states", 60, 5000).catch(() => null)
      : Promise.resolve(null),
  ]);
  const ticker = tickers.data.find((item) => item.symbol.toUpperCase() === symbol);
  if (!ticker) return null;
  const rwa = instrument.isRwa?.toLowerCase() === "yes";
  const stock = stockInfo?.data.find((item) => item.symbol.toUpperCase() === symbol);
  const underlyingTicker = stock?.code?.toUpperCase() ?? null;
  const lastPrice = numberOrNull(ticker.lastPrice);
  if (lastPrice === null) return null;
  const sessions = Array.isArray(stock?.tradingPeriod) ? stock.tradingPeriod : stock?.tradingPeriod ? [stock.tradingPeriod] : [];
  const marketSession = states?.data.market === "US" ? states.data : null;
  return {
    symbol: instrument.symbol,
    baseCoin: instrument.baseCoin,
    quoteCoin: instrument.quoteCoin,
    name: getAssetName(stock, underlyingTicker, instrument.baseCoin),
    underlyingTicker,
    kind: reality ? "rtoken" : rwa ? "rwa" : "crypto",
    isReality: reality,
    isRwa: rwa,
    weekendTradable: stock ? stock.weekendTradable?.toLowerCase() === "yes" : null,
    tradingSessions: sessions,
    marketSession: marketSession ? { market: marketSession.market, daylightType: marketSession.daylightType ?? null, schedule: marketSession.stateList ?? [] } : null,
    marketSessionStatus: states && marketSession?.stateList?.length ? "available" : "unavailable",
    receivedAt: Date.now(),
    instrumentStatus: instrument.status ?? null,
    lastPrice,
    open24h: numberOrNull(ticker.openPrice24h),
    change24h: numberOrNull(ticker.price24hPcnt),
    high24h: numberOrNull(ticker.highPrice24h),
    low24h: numberOrNull(ticker.lowPrice24h),
    volume24h: numberOrNull(ticker.volume24h),
    turnover24h: numberOrNull(ticker.turnover24h),
    providerTimestamp: numberOrNull(ticker.ts),
    logoUrl: getLogo(instrument.baseCoin, underlyingTicker, reality),
  };
}

export async function getBitgetRealityTradeQuote(symbol: string): Promise<BitgetTradeQuote | null> {
  if (!/^[A-Z0-9]{2,24}USDT$/.test(symbol)) return null;
  const query = new URLSearchParams({ category: "SPOT", symbol, limit: "100" });
  const response = await fetchBitget<BitgetPublicFill[]>(`/market/fills?${query}`, 0, 5000);
  let latest: BitgetTradeQuote | null = null;
  for (const fill of response.data) {
    const price = numberOrNull(fill.price);
    const providerTimestamp = numberOrNull(fill.ts);
    if (price === null || price <= 0 || providerTimestamp === null || providerTimestamp <= 0) continue;
    if (!latest || providerTimestamp > latest.providerTimestamp) latest = { price, providerTimestamp };
  }
  return latest;
}

export async function getBitgetStockPerp(symbol: string): Promise<MarketAsset | null> {
  if (!(STOCK_PERP_UNIVERSE as readonly string[]).includes(symbol)) return null;
  const query = new URLSearchParams({ category: "USDT-FUTURES", symbol });
  const [instruments, tickers] = await Promise.all([
    fetchBitget<BitgetInstrument[]>(`/market/instruments?${query}`, 1800),
    fetchBitget<BitgetTicker[]>(`/market/tickers?${query}`, 12),
  ]);
  const instrument = instruments.data.find(item => item.symbol.toUpperCase() === symbol && item.category.toUpperCase() === "USDT-FUTURES" && item.status?.toLowerCase() === "online" && item.type?.toLowerCase() === "perpetual");
  const ticker = tickers.data.find(item => item.symbol.toUpperCase() === symbol);
  const price = ticker ? numberOrNull(ticker.lastPrice) : null;
  if (!instrument || !ticker || price === null || price <= 0 || instrument.quoteCoin !== "USDT") return null;
  const underlying = symbol.slice(0, -4);
  return {
    symbol, baseCoin: instrument.baseCoin, quoteCoin: "USDT", name: issuerNames[underlying] ?? underlying,
    underlyingTicker: underlying, kind: "rtoken", isReality: false, isRwa: false,
    weekendTradable: null, tradingSessions: [], lastPrice: price, open24h: numberOrNull(ticker.openPrice24h),
    marketSession: null, marketSessionStatus: "unavailable",
    receivedAt: Date.now(), instrumentStatus: instrument.status ?? null,
    change24h: numberOrNull(ticker.price24hPcnt), high24h: numberOrNull(ticker.highPrice24h),
    low24h: numberOrNull(ticker.lowPrice24h), volume24h: numberOrNull(ticker.volume24h),
    turnover24h: numberOrNull(ticker.turnover24h), providerTimestamp: numberOrNull(ticker.ts),
    logoUrl: getLogo(underlying, underlying, true),
  };
}

export async function getBitgetStockPerpTickerSnapshot() {
  const response = await fetchBitget<BitgetTicker[]>("/market/tickers?category=USDT-FUTURES", 12, 4_000);
  const tickerBySymbol = new Map<string, BitgetTicker>();
  for (const ticker of response.data) {
    if (typeof ticker?.symbol === "string") tickerBySymbol.set(ticker.symbol.toUpperCase(), ticker);
  }
  const receivedAt = Date.now();
  const generatedAt = typeof response.requestTime === "number" && Number.isSafeInteger(response.requestTime) && response.requestTime > 0
    ? response.requestTime
    : receivedAt;

  return {
    provider: "Bitget" as const,
    category: "USDT-FUTURES" as const,
    generatedAt,
    receivedAt,
    expected: STOCK_PERP_UNIVERSE.length,
    assets: STOCK_PERP_UNIVERSE.map(symbol => {
      const ticker = tickerBySymbol.get(symbol);
      return {
        symbol,
        lastPrice: ticker ? numberOrNull(ticker.lastPrice) : null,
        providerTimestamp: ticker ? numberOrNull(ticker.ts) : null,
      };
    }),
  };
}

export async function getBitgetCandles(symbol: string, interval: CandleInterval, limit = 240, category: AlphaMarketCategory = "SPOT"): Promise<MarketCandle[]> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
  const query = new URLSearchParams({ category, symbol, interval, type: "market", limit: String(safeLimit) });
  const response = await fetchBitget<string[][]>(`/market/candles?${query.toString()}`, interval === "15m" || interval === "1H" ? 15 : 120);
  const providerTimestamp = typeof response.requestTime === "number" && Number.isSafeInteger(response.requestTime) && response.requestTime > 0 ? response.requestTime : null;
  return response.data.flatMap((row): MarketCandle[] => {
    if (row.length < 5) return [];
    const [timestamp, open, high, low, close, volume, turnover] = row.map((value) => numberOrNull(value));
    if (timestamp === null || open === null || high === null || low === null || close === null) return [];
    return [{ timestamp, providerTimestamp, open, high, low, close, volume, turnover }];
  }).sort((left, right) => left.timestamp - right.timestamp);
}

function replayFundingRows(body: BitgetEnvelope<unknown>, symbol: string, maxRows: number, receivedAt: number) {
  const { requestTime, data } = body;
  if (typeof requestTime !== "number" || !Number.isSafeInteger(requestTime)
    || requestTime - receivedAt > 5_000 || receivedAt - requestTime > 120_000) {
    throw new Error("Bitget returned a stale funding capture.");
  }
  if (!Array.isArray(data) || data.length > maxRows) throw new Error("Bitget returned an invalid funding page.");
  for (const row of data) {
    if (row?.symbol !== symbol || ("category" in row && row.category !== "USDT-FUTURES")
      || ("productType" in row && row.productType !== "USDT-FUTURES")) {
      throw new Error("Bitget funding evidence does not match the requested stock perpetual.");
    }
  }
  return data as Array<Record<string, unknown>>;
}

export async function getBitgetHistoricalFunding(symbol: string, startTime: number, endTime: number): Promise<{ settlements: MarketFundingSettlement[]; settlementIntervalHours: 4 | 8; receivedAt: number }> {
  const historyCutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  if (!STOCK_PERP_UNIVERSE.includes(symbol as typeof STOCK_PERP_UNIVERSE[number]) || !Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime) || startTime < historyCutoff || endTime <= startTime || endTime > Date.now() || endTime - startTime > 90 * 24 * 60 * 60 * 1000) {
    throw new Error("Historical funding is available only for supported stock perpetuals within the documented 90-day history window.");
  }
  const pageSize = 100;
  const intervalQuery = new URLSearchParams({ category: "USDT-FUTURES", symbol });
  const currentFundingTask = (async () => {
    await paceBitgetFundingPage();
    return fetchBitget<unknown>(`/market/current-fund-rate?${intervalQuery}`, 0);
  })();
  const pageTasks = Array.from({ length: 6 }, async (_, index) => {
    const pageNo = index + 1;
    const query = new URLSearchParams({ symbol, productType: "USDT-FUTURES", pageNo: String(pageNo), pageSize: String(pageSize) });
    return fetchBitgetClassic<unknown>(`market/history-fund-rate?${query}`);
  });
  const [currentFunding, pages] = await Promise.all([currentFundingTask, Promise.all(pageTasks)]);
  const receivedAt = Date.now();
  const rawInterval = replayFundingRows(currentFunding, symbol, 1, receivedAt)[0]?.fundingRateInterval;
  const settlementIntervalHours = rawInterval === "4" ? 4 : rawInterval === "8" ? 8 : rawInterval;
  if (settlementIntervalHours !== 4 && settlementIntervalHours !== 8) throw new Error("Bitget did not return a supported current stock-perpetual funding interval.");
  const settlements = new Map<number, number>();
  for (const page of pages) {
    for (const row of replayFundingRows(page, symbol, pageSize, receivedAt)) {
      const rawTime = row.fundingTime;
      const timestamp = typeof rawTime === "number" ? rawTime : typeof rawTime === "string" && /^\d{13}$/.test(rawTime) ? Number(rawTime) : NaN;
      const rawRate = row.fundingRate;
      const rate = typeof rawRate === "number" ? rawRate
        : typeof rawRate === "string" && /^-?(?:0(?:\.\d{1,18})?|1(?:\.0{1,18})?)$/.test(rawRate.trim()) ? Number(rawRate) : NaN;
      if (!Number.isSafeInteger(timestamp) || timestamp < 1_000_000_000_000 || timestamp > page.requestTime!
        || !Number.isFinite(rate) || Math.abs(rate) > 1) throw new Error("Bitget returned an invalid historical funding settlement.");
      if (timestamp >= startTime && timestamp <= endTime) {
        const existingRate = settlements.get(timestamp);
        if (existingRate !== undefined && existingRate !== rate) throw new Error("Bitget returned conflicting rates for one funding settlement time.");
        settlements.set(timestamp, rate);
      }
    }
  }
  const ordered = [...settlements.entries()].map(([timestamp, rate]) => ({ timestamp, rate })).sort((left, right) => left.timestamp - right.timestamp);
  return { settlements: ordered, settlementIntervalHours, receivedAt };
}
