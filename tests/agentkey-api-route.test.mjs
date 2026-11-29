import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
  if (specifier === "@/lib/tic/credentials") return { url: new URL("./fixtures/agentkey-route-mocks.mjs", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/agentkey") return { url: new URL("./fixtures/agentkey-route-mocks.mjs", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/agent-flow-policy" || specifier === "@/lib/bitget-market") return { url: new URL("./fixtures/agentkey-route-mocks.mjs", import.meta.url).href, shortCircuit: true };
  if (specifier === "@/lib/tic/agentkey-request") return nextResolve(new URL("../lib/tic/agentkey-request.ts", import.meta.url).href, context);
  if (specifier === "@/lib/tic/organization-rbac") return nextResolve(new URL("../lib/tic/organization-rbac.ts", import.meta.url).href, context);
  if (["@/lib/tic/organizations", "@/lib/supabase/admin", "@/lib/supabase/auth-user"].includes(specifier)) {
    return { url: new URL("./fixtures/agentkey-route-mocks.mjs", import.meta.url).href, shortCircuit: true };
  }
  if (specifier === "@/lib/agentkey-research") return nextResolve(new URL("../lib/agentkey-research.ts", import.meta.url).href, context);
  return nextResolve(specifier, context);
} });
const { POST } = await import("../app/api/v1/research/agentkey/route.ts");
const { POST: exploreAgentKey } = await import("../app/api/developers/explore-agentkey/route.ts");
hooks.deregister();

const query = "Explain Tesla's earnings reaction using Yahoo Finance and Google News.";
function mockClient() {
  const calls = [];
  const article = { title: "Tesla earnings and guidance", url: "https://news.example/tesla", publisher: "News Desk", publishedAt: new Date().toISOString(), snippet: "Tesla earnings release." };
  const client = {
    calls,
    async findTools(text) { calls.push(["find", text]); return { content: [{ type: "text", text: JSON.stringify({ tools: [{ name: "GoogleNews/search", summary: "Search Google News" }, { name: "yfinance/getChart", summary: "Yahoo Finance price chart" }] }) }] }; },
    async describeTool(name) { calls.push(["describe", name]); return { content: [{ type: "text", text: JSON.stringify(name.startsWith("Google") ? { cost: 1, inputSchema: { properties: { query: { type: "string" }, num: { type: "integer" } }, required: ["query"] } } : { cost: 2, inputSchema: { properties: { symbol: { type: "string" }, range: { type: "string", enum: ["1y"] }, interval: { type: "string", enum: ["1d"] } }, required: ["symbol"] } }) }] }; },
    async executeTool(name, params) { calls.push(["execute", name, params]); return { content: [{ type: "text", text: JSON.stringify(name.startsWith("Google") ? { results: [article] } : { chart: [{ close: 100 }, { close: 110 }] }) }] }; },
  };
  return client;
}

test("developer endpoint uses project scope, described AgentKey tools, and returns attributed research", async () => {
  const client = mockClient();
  globalThis.agentKeyRouteClient = client;
  globalThis.agentKeyRouteAuthCalls = [];
  globalThis.agentKeyRouteUsage = [];
  const response = await POST(new Request("https://api.tidelight.app/v1/research/agentkey", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) }));
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.provider, "agentkey");
  assert.deepEqual(result.tools.map(tool => tool.name), ["GoogleNews/search", "yfinance/getChart"]);
  assert.equal(result.sources[0].via, "AgentKey");
  assert.equal(result.tools[1].data.chart[1].close, 110);
  assert.deepEqual(client.calls.find(call => call[0] === "execute" && call[1] === "yfinance/getChart")[2], { symbol: "TSLA", range: "1y", interval: "1d" });
  assert.deepEqual(globalThis.agentKeyRouteAuthCalls, [{ path: "/v1/research/agentkey", scope: "research:run" }]);
  assert.deepEqual(globalThis.agentKeyRouteUsage, [{ usageId: "usage-agentkey", status: 200 }]);
  assert.equal(client.calls.filter(call => call[0] === "execute").length, 2);
});

test("developer endpoint rejects oversized and malformed input before any AgentKey calls", async () => {
  const client = mockClient();
  globalThis.agentKeyRouteClient = client;
  globalThis.agentKeyRouteUsage = [];
  const invalid = await POST(new Request("https://api.tidelight.app/v1/research/agentkey", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "no" }) }));
  assert.equal(invalid.status, 400);
  assert.equal(client.calls.length, 0);
  const oversized = await POST(new Request("https://api.tidelight.app/v1/research/agentkey", { method: "POST", headers: { "content-type": "application/json" }, body: " ".repeat(9_000) }));
  assert.equal(oversized.status, 413);
  assert.deepEqual(globalThis.agentKeyRouteUsage.map(item => item.status), [400, 413]);
});

const sampleQuery = "Use AgentKey to explain NVIDIA's stock reaction to its latest earnings using Yahoo Finance and Google News.";
const keyId = "11111111-1111-4111-8111-111111111111";
const callerId = "22222222-2222-4222-8222-222222222222";
const projectId = "33333333-3333-4333-8333-333333333333";
function explorerRequest(body = { keyId, query: sampleQuery }, origin = "https://dev.tidelight.app") {
  return new Request("https://dev.tidelight.app/api/developers/explore-agentkey", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

function setupExplorer() {
  const provider = mockClient();
  const state = { user: { id: callerId }, role: "developer", projects: [{ id: projectId }], key: { id: keyId, key_hash: "hash", project_id: projectId }, reason: null, calls: [] };
  globalThis.agentKeyRouteClient = provider;
  globalThis.agentKeyConsoleState = state;
  globalThis.agentKeyRouteUsage = [];
  return { provider, state };
}

test("Explorer executes the NVIDIA example with the selected quota and exposes its request ID", async () => {
  const { provider, state } = setupExplorer();
  const response = await exploreAgentKey(explorerRequest());
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.request_id, response.headers.get("X-Request-Id"));
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(result.tools.map(tool => tool.name), ["GoogleNews/search", "yfinance/getChart"]);
  assert.equal(provider.calls.find(call => call[1] === "yfinance/getChart" && call[0] === "execute")[2].symbol, "NVDA");
  assert.deepEqual(state.calls, [{
    p_hash: "hash", p_scope: "research:run", p_endpoint: "/v1/research/agentkey",
  }]);
  assert.deepEqual(globalThis.agentKeyRouteUsage, [{ usageId: "explorer-usage", status: 200 }]);
});

test("Explorer checks origin, user, project, write role, and quota before reaching AgentKey", async () => {
  for (const [override, body, origin, expected] of [
    [{}, undefined, "https://unrelated.example", 403],
    [{ user: null }, undefined, undefined, 401],
    [{ key: { id: keyId, project_id: "different-project" } }, undefined, undefined, 404],
    [{ role: "reader" }, undefined, undefined, 403],
    [{ reason: "quota_exceeded" }, undefined, undefined, 429],
    [{ reason: "insufficient_scope" }, undefined, undefined, 403],
    [{ reason: "invalid_key" }, undefined, undefined, 401],
    [{}, { keyId, query: "bad" }, undefined, 400],
  ]) {
    const { provider, state } = setupExplorer();
    Object.assign(state, override);
    assert.equal((await exploreAgentKey(explorerRequest(body, origin))).status, expected);
    assert.equal(provider.calls.length, 0);
  }
});

test("Explorer records an upstream failure without exposing provider internals", async () => {
  const { provider } = setupExplorer();
  provider.findTools = async () => { throw new Error("private provider details"); };
  const response = await exploreAgentKey(explorerRequest());
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.error.code, "provider_unavailable");
  assert.doesNotMatch(JSON.stringify(result), /private provider details/);
  assert.deepEqual(globalThis.agentKeyRouteUsage, [{ usageId: "explorer-usage", status: 503 }]);
});
