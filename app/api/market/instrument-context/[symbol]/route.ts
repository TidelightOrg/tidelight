import { getBitgetInstrumentCatalog } from "@/lib/bitget-instrument-catalog";
import { resolveDiscoveredPerpetualContext } from "@/lib/discovered-perpetual-context";
import { getSecCompanyIdentity, type SecCompanyIdentity } from "@/lib/sec-fundamentals";

export const dynamic = "force-dynamic";

function publicContext(context: ReturnType<typeof resolveDiscoveredPerpetualContext>) {
  const { issuerLookupTicker, ...safe } = context;
  void issuerLookupTicker;
  return safe;
}

export async function GET(_request: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol: raw } = await params;
  const symbol = raw.toUpperCase();
  if (!/^[A-Z0-9]{2,32}$/.test(symbol)) return Response.json({ error: "Invalid market symbol." }, { status: 400, headers: { "Cache-Control": "no-store" } });

  const catalog = await getBitgetInstrumentCatalog();
  let issuer: SecCompanyIdentity | null = null;
  let issuerAttempted = false;
  let context = resolveDiscoveredPerpetualContext({ catalog, symbol, evaluatedAt: new Date() });
  if (context.issuerLookupTicker) {
    issuerAttempted = true;
    try {
      issuer = await getSecCompanyIdentity(context.issuerLookupTicker);
    } catch {
      issuer = null;
    }
    context = resolveDiscoveredPerpetualContext({ catalog, symbol, issuer, issuerAttempted, evaluatedAt: new Date() });
  }

  return Response.json(publicContext(context), { headers: { "Cache-Control": "no-store" } });
}
