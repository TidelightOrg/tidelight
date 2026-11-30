export function GET(request: Request) {
  const symbol = new URL(request.url).searchParams.get("symbol");
  const location = symbol ? `/flow?${new URLSearchParams({ q: symbol })}` : "/flow";
  return new Response(null, { status: 307, headers: { location } });
}
