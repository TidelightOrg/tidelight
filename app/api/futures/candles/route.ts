import { getBitgetCandles, getBitgetStockPerp, STOCK_PERP_UNIVERSE } from "@/lib/bitget-market";

export const dynamic = "force-dynamic";

const allowed = new Set(["15m","1H","4H","1D"]);
async function publicData(path: string) {
  const response = await fetch("https://api.bitget.com/api/v3" + path, { cache: "no-store", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Bitget public market feed unavailable");
  const body = await response.json() as { code?: string; data?: unknown; requestTime?: number };
  if (body.code && body.code !== "00000") throw new Error("Bitget public market feed unavailable");
  return body;
}

function currentFunding(body: Awaited<ReturnType<typeof publicData>> | null, symbol: string, now: number) {
  if (body?.code !== "00000" || !Array.isArray(body.data) || body.data.length !== 1) return null;
  const asOf = body.requestTime;
  if (typeof asOf !== "number" || !Number.isSafeInteger(asOf) || now - asOf > 15_000 || asOf - now > 5_000) return null;

  const row = body.data[0] as Record<string, unknown> | null;
  if (row?.symbol !== symbol || ("category" in row && row.category !== "USDT-FUTURES")) return null;
  const rawRate = row.fundingRate;
  const rate = typeof rawRate === "number" ? rawRate
    : typeof rawRate === "string" && /^-?(?:0(?:\.\d{1,18})?|1(?:\.0{1,18})?)$/.test(rawRate.trim()) ? Number(rawRate) : NaN;
  if (!Number.isFinite(rate) || Math.abs(rate) > 1) return null;

  const rawUpdate = row.nextUpdate;
  const nextUpdate = typeof rawUpdate === "number" ? rawUpdate
    : typeof rawUpdate === "string" && /^\d{13}$/.test(rawUpdate) ? Number(rawUpdate) : NaN;
  if (!Number.isSafeInteger(nextUpdate) || nextUpdate <= Math.max(now, asOf) || nextUpdate - asOf > 86_400_000) return null;

  const rawHours = row.fundingRateInterval;
  const hours = typeof rawHours === "number" ? rawHours
    : typeof rawHours === "string" && /^[1-9]\d?$/.test(rawHours) ? Number(rawHours) : NaN;
  const intervalHours = Number.isInteger(hours) && hours > 0 && hours <= 24 ? hours : null;
  return { rate, nextUpdate, intervalHours, providerTimestamp: asOf, receivedAt: now };
}

export async function GET(request: Request) {
  const startedAt = performance.now();
  const query = new URL(request.url).searchParams;
  const symbol = query.get("symbol")?.toUpperCase() ?? "";
  const interval = query.get("interval") ?? "15m";
  if (!STOCK_PERP_UNIVERSE.some((item) => item === symbol)) return Response.json({ error: "Choose a supported stock perpetual." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  if (!allowed.has(interval)) return Response.json({ error: "Choose a supported chart interval." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const params = new URLSearchParams({ category: "USDT-FUTURES", symbol });
    const [asset, candles, depthResult, tradesResult, fundingResult] = await Promise.all([
      getBitgetStockPerp(symbol),
      getBitgetCandles(symbol, interval as "15m"|"1H"|"4H"|"1D", 120, "USDT-FUTURES"),
      publicData("/market/orderbook?" + new URLSearchParams({ ...Object.fromEntries(params), limit: "20" })),
      publicData("/market/fills?" + new URLSearchParams({ ...Object.fromEntries(params), limit: "30" })).catch(() => ({ data: [] as unknown })),
      publicData("/market/current-fund-rate?" + params).catch(() => null),
    ]);
    if (!asset) return Response.json({ error: "This stock perpetual is not currently available from Bitget." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    const depth = depthResult.data as { a?: string[][]; b?: string[][]; ts?: string } | undefined;
    const fills = tradesResult.data as Array<{ tradeId?: string; execId?: string; price?: string; size?: string; side?: string; ts?: string }> | undefined;
    return Response.json({
      provider: "Bitget", category: "USDT-FUTURES", interval,
      market: { symbol, lastPrice: asset.lastPrice, change24h: asset.change24h, high24h: asset.high24h, low24h: asset.low24h, open24h: asset.open24h, volume24h: asset.volume24h, turnover24h: asset.turnover24h, providerTimestamp: asset.providerTimestamp },
      funding: currentFunding(fundingResult, symbol, Date.now()),
      candles: candles.slice(-120).map(({ timestamp, open, high, low, close, volume }) => ({ timestamp, open, high, low, close, volume })),
      orderbook: { asks: (depth?.a ?? []).slice(0,12).map(([price,size])=>({price:Number(price),size:Number(size)})).filter(row=>Number.isFinite(row.price)&&Number.isFinite(row.size)), bids: (depth?.b ?? []).slice(0,12).map(([price,size])=>({price:Number(price),size:Number(size)})).filter(row=>Number.isFinite(row.price)&&Number.isFinite(row.size)), timestamp: Number(depth?.ts) || null, receivedAt: Date.now(), processingMs: performance.now() - startedAt },
      trades: (fills ?? []).map((trade,index)=>({id:trade.tradeId??trade.execId??String(index),price:Number(trade.price),size:Number(trade.size),side:String(trade.side).toLowerCase()==="buy"?"buy" as const:"sell" as const,timestamp:Number(trade.ts)})).filter(trade=>Number.isFinite(trade.price)&&Number.isFinite(trade.size)&&Number.isFinite(trade.timestamp)).slice(0,30),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Bitget stock perpetual market data is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
