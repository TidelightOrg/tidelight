import type { FlowEvidence } from "./agent-flow-sources.ts";

const base = "https://api.bitget.com";
const maxBytes = 8_192;
const ttlMs = 300_000;
const maxEntries = 128;
const live = new Map<string, { value: FlowEvidence; expires: number }>();
const pending = new Map<string, Promise<FlowEvidence | null>>();
let nextRealityStart = 0;

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

async function exactRow(url: string, signal: AbortSignal, fetcher: typeof fetch) {
  const response = await fetcher(url, { method: "GET", redirect: "error", headers: { Accept: "application/json" }, cache: "no-store", signal });
  const contentLength = response.headers.get("content-length");
  if (!response.ok || !response.body || !/^application\/json\b/i.test(response.headers.get("content-type") ?? "")
    || (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > maxBytes))) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = response.body.getReader();
  try {
    const bytes = new Uint8Array(maxBytes);
    let received = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (signal.aborted || received + value.byteLength > maxBytes) return null;
      bytes.set(value, received);
      received += value.byteLength;
    }
    const payload = object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, received))));
    const observed = Date.now();
    const epoch = payload?.requestTime;
    if (typeof epoch !== "number" || !Number.isSafeInteger(epoch) || epoch > observed + 5_000 || epoch < observed - 30_000) return null;
    if (payload?.code !== "00000" || !Array.isArray(payload.data) || payload.data.length !== 1) return null;
    return object(payload.data[0]);
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function readTokenPulseBitgetReference(ticker: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<FlowEvidence | null> {
  if (!/^[A-Z]{1,6}$/.test(ticker) || signal.aborted) return null;
  const symbol = `R${ticker}USDT`;
  const spot = `${base}/api/v3/market/instruments?category=SPOT&symbol=${symbol}`;
  const reality = `${base}/api/v3/reality/market/stock-info?symbol=${symbol}`;
  try {
    const [instrument, underlying] = await Promise.all([exactRow(spot, signal, fetcher), exactRow(reality, signal, fetcher)]);
    if (signal.aborted || !instrument || !underlying
      || instrument.symbol !== symbol || instrument.category !== "SPOT"
      || instrument.baseCoin !== `r${ticker}` || instrument.quoteCoin !== "USDT"
      || instrument.isReality !== "yes" || instrument.instrumentType !== "stock"
      || typeof instrument.isin !== "string" || !/^US[A-Z0-9]{9}[0-9]$/.test(instrument.isin)
      || (instrument.underlyingCode != null && instrument.underlyingCode !== ticker)
      || underlying.symbol !== symbol || underlying.code !== ticker) return null;
    return { title: `Bitget Reality issuer reference for ${symbol}`, url: reality, publisher: "Bitget", via: "Official source",
      publishedAt: null, snippet: `Bitget reports ${symbol} as a Reality stock product and identifies ${ticker} as its underlying. Product reference only, not price, trade access, or availability.` };
  } catch { return null; }
}

export function getTokenPulseBitgetReference(ticker: string, signal: AbortSignal): Promise<FlowEvidence | null> {
  if (!/^[A-Z]{1,6}$/.test(ticker) || signal.aborted) return Promise.resolve(null);
  const now = Date.now();
  const cached = live.get(ticker);
  if (cached && now < cached.expires) return Promise.resolve(cached.value);
  if (cached) live.delete(ticker);
  const inFlight = pending.get(ticker);
  if (inFlight) return inFlight;
  // Shared by callers in this warm instance only; no cross-instance or persistent Next cache.
  if (now < nextRealityStart || pending.size >= 1) return Promise.resolve(null);
  nextRealityStart = now + 1_001;
  const shared = readTokenPulseBitgetReference(ticker, AbortSignal.timeout(2_500)).then(value => {
    if (value) {
      if (live.size >= maxEntries) {
        const first = live.keys().next().value;
        if (first !== undefined) live.delete(first);
      }
      live.set(ticker, { value, expires: Date.now() + ttlMs });
    }
    return value;
  }).finally(() => { pending.delete(ticker); });
  pending.set(ticker, shared);
  return shared;
}
