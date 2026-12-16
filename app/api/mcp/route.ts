import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateTicMcpRequest } from "@/lib/tic/mcp-auth";
import { createTidelightMcpServer, type TicMcpInvoker, type TicMcpOperation } from "@/lib/tic/mcp-protocol";
import { createMcpInternalRequest } from "@/lib/tic/mcp-internal-request";
import { getTicMcpAllowedOrigins, ticMcpCorsHeaders } from "@/lib/tic/mcp-cors";
import { GET as listInstruments } from "@/app/api/v1/market/instruments/route";
import { POST as startResearch } from "@/app/api/v1/research/jobs/route";
import { POST as submitResearchAnswer } from "@/app/api/v1/research/answers/route";
import { POST as researchWithAgentKey } from "@/app/api/v1/research/agentkey/route";
import { DELETE as cancelResearch, GET as getResearch } from "@/app/api/v1/research/jobs/[jobId]/route";
import { GET as getPublicCapsule } from "@/app/api/decision-capsules/public/[token]/route";
import { mcpRateLimitClientHeaders } from "@/lib/tic/mcp-client-ip";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_HOSTS = new Set([
  "tidelight.app", "www.tidelight.app", "mcp.tidelight.app",
  "tidelight-tessera8.vercel.app", "tidelight-two.vercel.app", "tidelight-research.vercel.app",
]);
const ALLOWED_ORIGINS = getTicMcpAllowedOrigins(process.env.TIC_MCP_ALLOWED_ORIGINS, process.env.NODE_ENV);

function safeHost(host: string) {
  return ALLOWED_HOSTS.has(host) || /^tidelight-[a-z0-9-]+-tessera8\.vercel\.app$/.test(host);
}

function apiRequest(secret: string, path: string, method: string, body?: unknown, idempotencyKey?: string) {
  const headers = new Headers({ Authorization: `Bearer ${secret}`, Accept: "application/json" });
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);
  return createMcpInternalRequest(`https://tidelight.app${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

function makeInvoker(secret: string, incomingRequest: Request): TicMcpInvoker {
  return async (operation: TicMcpOperation): Promise<Response> => {
    switch (operation.operation) {
      case "market.list":
        {
          const params = new URLSearchParams({ kind: "rtoken", limit: String(operation.limit) });
          if (operation.underlyingTicker) params.set("underlying_ticker", operation.underlyingTicker);
          return listInstruments(apiRequest(secret, `/api/v1/market/instruments?${params}`, "GET"));
        }
      case "research.start":
        return startResearch(apiRequest(secret, "/api/v1/research/jobs", "POST", { ticker: operation.ticker }, operation.idempotencyKey));
      case "research.answer":
        return submitResearchAnswer(apiRequest(secret, "/api/v1/research/answers", "POST", { ticker: operation.ticker, question: operation.question, ...(operation.contextJobId ? { context_job_id: operation.contextJobId } : {}) }, operation.idempotencyKey));
      case "research.agentkey":
        return researchWithAgentKey(apiRequest(secret, "/api/v1/research/agentkey", "POST", { query: operation.query, ...(operation.ticker ? { ticker: operation.ticker } : {}) }));
      case "research.get":
        return (await getResearch(apiRequest(secret, `/api/v1/research/jobs/${encodeURIComponent(operation.jobId)}`, "GET"), { params: Promise.resolve({ jobId: operation.jobId }) })) ?? Response.json({ error: { code: "service_unavailable", message: "The research job could not be loaded." } }, { status: 503 });
      case "research.cancel":
        return (await cancelResearch(apiRequest(secret, `/api/v1/research/jobs/${encodeURIComponent(operation.jobId)}`, "DELETE"), { params: Promise.resolve({ jobId: operation.jobId }) })) ?? Response.json({ error: { code: "service_unavailable", message: "The research job could not be cancelled." } }, { status: 503 });
      case "capsule.public.get":
        {
          const headers = mcpRateLimitClientHeaders(incomingRequest.headers);
          return getPublicCapsule(new Request(`https://tidelight.app/api/decision-capsules/public/${operation.token}`, { headers }), { params: Promise.resolve({ token: operation.token }) });
        }
      default:
        return Response.json({ error: { code: "unsupported_operation", message: "This Tidelight operation is unavailable." } }, { status: 400 });
    }
  };
}

async function handle(request: Request) {
  let host: string;
  try { host = new URL(request.url).host.toLowerCase(); }
  catch { return Response.json({ error: "Invalid host." }, { status: 400 }); }
  if (!safeHost(host)) return Response.json({ error: "Host is not supported." }, { status: 421, headers: { "Cache-Control": "no-store" } });
  const origin = request.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return Response.json({ error: "Origin is not allowed." }, { status: 403, headers: { "Cache-Control": "no-store" } });

  let credential;
  try { credential = await authenticateTicMcpRequest(request); }
  catch { return Response.json({ error: "MCP authentication is temporarily unavailable." }, { status: 503, headers: { ...Object.fromEntries(ticMcpCorsHeaders(origin, ALLOWED_ORIGINS)), "Cache-Control": "no-store" } }); }
  if (!credential) {
    const headers = ticMcpCorsHeaders(origin, ALLOWED_ORIGINS);
    headers.set("Cache-Control", "no-store");
    headers.set("WWW-Authenticate", 'Bearer realm="Tidelight Intelligence Cloud", resource_metadata="https://mcp.tidelight.app/.well-known/oauth-protected-resource/mcp"');
    return Response.json({ error: "Provide an active, scoped Tidelight API key." }, {
      status: 401, headers,
    });
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    maxRequestBodySize: 16 * 1024,
    allowedHosts: [host],
    allowedOrigins: ALLOWED_ORIGINS,
    enableDnsRebindingProtection: true,
  });
  try {
    const server = createTidelightMcpServer(new Set(credential.scopes), makeInvoker(credential.secret, request), { answersEnabled: process.env.TIC_RESEARCH_ANSWERS_ENABLED === "1" });
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    const headers = new Headers(response.headers);
    for (const [name, value] of ticMcpCorsHeaders(origin, ALLOWED_ORIGINS)) headers.set(name, value);
    headers.set("Cache-Control", "no-store");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch {
    return Response.json({ error: "The MCP request could not be completed." }, { status: 500, headers: { ...Object.fromEntries(ticMcpCorsHeaders(origin, ALLOWED_ORIGINS)), "Cache-Control": "no-store" } });
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
export function OPTIONS(request: Request) {
  let host: string;
  try { host = new URL(request.url).host.toLowerCase(); }
  catch { return Response.json({ error: "Invalid host." }, { status: 400 }); }
  if (!safeHost(host)) return Response.json({ error: "Host is not supported." }, { status: 421, headers: { "Cache-Control": "no-store" } });
  const origin = request.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return Response.json({ error: "Origin is not allowed." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  return new Response(null, { status: 204, headers: { ...Object.fromEntries(ticMcpCorsHeaders(origin, ALLOWED_ORIGINS)), "Cache-Control": "no-store" } });
}
