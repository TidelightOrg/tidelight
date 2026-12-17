export const BITGET_SPOT_LISTING_PATH = "/market/instruments?category=SPOT";
const BITGET_SPOT_LISTING_URL = "https://api.bitget.com/api/v3" + BITGET_SPOT_LISTING_PATH;
const SPOT_BULK_MAX_BYTES = 8 * 1024 * 1024;
const SPOT_LISTING_TTL_MS = 30 * 60 * 1000;
const FUTURE_SKEW_MS = 5 * 60 * 1000;

type SpotListing = Readonly<{
  category: "SPOT";
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  status?: string;
  isReality?: string;
  isRwa?: string;
  instrumentType?: string;
}>;

function plainObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export async function readBitgetSpotListingJson(response: Response, maxBytes = SPOT_BULK_MAX_BYTES): Promise<unknown> {
  const advertised = Number(response.headers.get("content-length"));
  if (!response.body || advertised > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error("Bitget SPOT listing response exceeds its byte budget or has no body.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks: string[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("Bitget SPOT listing response exceeds its byte budget.");
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join(""));
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function providerString(value: unknown): string | null {
  return typeof value === "string" && value !== "" && value.length <= 96 && value.trim() === value ? value : null;
}

export function isBitgetRealityEquitySpot(instrument: { category: unknown; quoteCoin: unknown; isReality?: unknown; instrumentType?: unknown }): boolean {
  const rawType = providerString(instrument.instrumentType)?.toLowerCase();
  return instrument.category === "SPOT" && instrument.quoteCoin === "USDT"
    && providerString(instrument.isReality)?.toLowerCase() === "yes" && (rawType === "stock" || rawType === "etf");
}

function listingRow(value: unknown): SpotListing | null {
  const row = plainObject(value);
  if (!row || row.category !== "SPOT") return null;
  const symbol = providerString(row.symbol);
  const baseCoin = providerString(row.baseCoin);
  const quoteCoin = providerString(row.quoteCoin);
  if (!symbol || !baseCoin || !quoteCoin) return null;
  const status = providerString(row.status);
  const isRwa = providerString(row.isRwa);
  const isReality = providerString(row.isReality);
  const rawType = providerString(row.instrumentType)?.toLowerCase();
  const instrumentType = rawType === "stock" || rawType === "etf" || rawType === "crypto" ? rawType : null;
  if ((row.status != null && row.status !== "" && !status) || (row.isReality != null && row.isReality !== "" && !isReality) || (row.isRwa != null && row.isRwa !== "" && !isRwa)) return null;
  return Object.freeze({
    category: "SPOT", symbol, baseCoin, quoteCoin,
    ...(status ? { status } : {}),
    ...(isReality ? { isReality } : {}),
    ...(isRwa ? { isRwa } : {}),
    ...(instrumentType ? { instrumentType } : {}),
  });
}

export function createBitgetSpotListingCache(
  { now = Date.now, fetcher = (...args) => fetch(...args) }: { now?: () => number; fetcher?: typeof fetch } = {},
) {
  let cached: { rows: readonly SpotListing[]; expiresAt: number; observedAt: number } | null = null;
  let pending: Promise<readonly SpotListing[]> | null = null;
  let lastProviderTime = 0;
  async function load() {
    const response = await fetcher(BITGET_SPOT_LISTING_URL, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    if (response.status !== 200) throw new Error(`Bitget SPOT listing returned HTTP ${response.status}.`);
    const body = plainObject(await readBitgetSpotListingJson(response));
    if (body?.code !== "00000" || !Array.isArray(body.data) || body.data.length > 16_000) {
      throw new Error("Bitget SPOT listing envelope is not a successful bounded data array.");
    }
    const reported = body.requestTime;
    const providerTime = typeof reported === "string" && /^\d+$/.test(reported) ? Number(reported) : reported;
    const observedAt = now();
    if (typeof providerTime !== "number" || !Number.isSafeInteger(providerTime) || providerTime <= 0 ||
        providerTime > observedAt + FUTURE_SKEW_MS || providerTime <= observedAt - SPOT_LISTING_TTL_MS || providerTime < lastProviderTime) {
      throw new Error("Bitget SPOT listing clock is missing, non-monotone or outside its freshness window.");
    }
    const rows = Object.freeze(body.data.map(listingRow).filter((row): row is SpotListing => row !== null));
    if (!rows.length) throw new Error("Bitget SPOT listing returned no valid SPOT listings.");
    lastProviderTime = providerTime;
    cached = { rows, observedAt, expiresAt: Math.min(providerTime, observedAt) + SPOT_LISTING_TTL_MS };
    return rows;
  }
  return () => {
    const currentTime = now();
    if (cached && currentTime >= cached.observedAt && currentTime < cached.expiresAt) return Promise.resolve(cached.rows);
    if (!pending) pending = load().finally(() => { pending = null; });
    return pending;
  };
}

export const getBitgetSpotListings = createBitgetSpotListingCache();
