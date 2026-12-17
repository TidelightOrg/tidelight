import { getBitgetMarketUniverse } from "@/lib/bitget-market";
import { landingMarkets } from "@/lib/landing-markets";

export async function GET(request: Request) {
  try {
    const market = await getBitgetMarketUniverse();
    const payload = new URL(request.url).searchParams.get("view") === "landing"
      ? { assets: landingMarkets(market.assets), count: market.coverage.listedRTokens }
      : { ...market, marketCategory: "SPOT" };
    return Response.json(payload, {
      headers: { "Cache-Control": "public, s-maxage=12, stale-while-revalidate=24" },
    });
  } catch (error) {
    console.error("Bitget market universe unavailable", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Bitget market data is temporarily unavailable. Try again shortly." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
