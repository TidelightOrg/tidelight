import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { AgentKeyClient, configuredAgentKey } = await import("../lib/agentkey.ts");
hooks.deregister();

test("missing key leaves AgentKey disabled", t => {
  const previous = process.env.AGENTKEY_API_KEY;
  delete process.env.AGENTKEY_API_KEY;
  t.after(() => previous === undefined ? delete process.env.AGENTKEY_API_KEY : process.env.AGENTKEY_API_KEY = previous);
  assert.equal(configuredAgentKey(), null);
});

test("MCP handshake and discovery/description/execution preserve session and secret server-side", async () => {
  const calls = [];
  const transport = async (url, init) => {
    assert.equal(url, "https://api.agentkey.app/v1/mcp");
    assert.equal(init.headers.Authorization, "Bearer test-secret");
    assert.equal(init.headers.Accept, "application/json, text/event-stream");
    const body = JSON.parse(init.body);
    calls.push({ body, headers: init.headers });
    if (body.method === "initialize") return Response.json({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18", capabilities: {} } }, { headers: { "Mcp-Session-Id": "session-123" } });
    if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
    return Response.json({ jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: body.params.name }] } });
  };
  const client = new AgentKeyClient("test-secret", transport);
  await client.findTools("Find recent NVDA headlines");
  await client.findTools("Search Google News for NVDA", "search/serper");
  await client.describeTool("Brave/getWebSearch");
  await client.executeTool("Brave/getWebSearch", { query: "NVDA" });
  assert.deepEqual(calls.map(call => call.body.method), ["initialize", "notifications/initialized", "tools/call", "tools/call", "tools/call", "tools/call"]);
  assert.deepEqual(calls.slice(2).map(call => call.body.params.name), ["find_tools", "find_tools", "describe_tool", "execute_tool"]);
  assert.equal(calls[2].body.params.arguments.q, "Find recent NVDA headlines");
  assert.deepEqual(calls[3].body.params.arguments, { q: "Search Google News for NVDA", prefix: "search/serper" });
  assert.equal(calls[5].headers["Mcp-Session-Id"], "session-123");
});

test("SSE tool response selects matching JSON-RPC id", async () => {
  const transport = async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    if (method === "initialize") return Response.json({ jsonrpc: "2.0", id, result: { protocolVersion: "2025-06-18" } });
    return new Response(`event: message\ndata: {"jsonrpc":"2.0","id":999,"result":"wrong"}\n\nevent: message\ndata: {"jsonrpc":"2.0","id":${id},"result":{"content":[]}}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
  };
  assert.deepEqual(await new AgentKeyClient("test", transport).findTools("research TSLA"), { content: [] });
});

test("authorization and upstream errors never echo credentials or response body", async () => {
  const client = new AgentKeyClient("private-secret", async () => new Response("private-secret", { status: 401 }));
  await assert.rejects(client.findTools("stocks"), error => error.message === "agentkey-unauthorized" && !error.message.includes("private-secret"));
});

test("upstream diagnostics keep only the operation and sanitized status", async () => {
  const transport = async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    if (method === "initialize") return Response.json({ jsonrpc: "2.0", id, result: {} });
    return new Response("private upstream body", { status: 429 });
  };
  const client = new AgentKeyClient("private-secret", transport);
  const error = await client.findTools("NVDA research").catch(cause => cause);
  assert.equal(error.code, "upstream");
  assert.deepEqual(error.diagnostic, { operation: "find_tools", httpStatus: 429 });
  assert.doesNotMatch(JSON.stringify(error), /private/);
});

test("SSE returns a split reply while the upstream stream stays open", { timeout: 2000 }, async () => {
  let cancelled = false;
  const bytes = new TextEncoder();
  const transport = async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    if (method === "initialize") return Response.json({ jsonrpc: "2.0", id, result: {} });
    const result = JSON.stringify({ jsonrpc: "2.0", id, result: { content: ["英伟达"] } });
    const payload = bytes.encode(`data: ${result}\r\n\r\n`);
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.encode(": heartbeat\r\n\r\n"));
        for (let offset = 0; offset < payload.length; offset += 2) controller.enqueue(payload.subarray(offset, offset + 2));
      },
      cancel() { cancelled = true; },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
  };
  assert.deepEqual(await new AgentKeyClient("fixture", transport).findTools("research NVDA"), { content: ["英伟达"] });
  assert.equal(cancelled, true);
});

test("AgentKey rejects an oversized response by bytes", async () => {
  const transport = async (_url, init) => {
    const { id } = JSON.parse(init.body);
    return Response.json({ jsonrpc: "2.0", id, result: "英".repeat(340_000) });
  };
  await assert.rejects(new AgentKeyClient("fixture", transport).findTools("research"), { code: "protocol" });
});
