import { getBitgetInstrumentCatalog } from "@/lib/bitget-instrument-catalog";

export async function GET() {
  const catalog = await getBitgetInstrumentCatalog();
  return Response.json(catalog, {
    status: catalog.status === "unavailable" ? 503 : 200,
    headers: {
      "Cache-Control": catalog.status === "unavailable"
        ? "no-store"
        : "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
