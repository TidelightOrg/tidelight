import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createTidelightMcpServer, isTicMcpCredentialActive } from "../dist/index.js";

async function connect(scopes, invoke, options) {
  const server = createTidelightMcpServer(new Set(scopes), invoke, options);
  const client = new Client({ name: "tidelight-mcp-core-test", version: "0.1.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { server, client };
}

test("market scope exposes only the two market tools and preserves structured source data", async () => {
  const calls = [];
  const { server, client } = await connect(["market:read"], async operation => {
    calls.push(operation);
    const instruments = [{ underlying_ticker: "NVDA", source: "Bitget Reality spot" }, { underlying_ticker: "AAPL", source: "Bitget Reality spot" }];
    return Response.json({ data: operation.underlyingTicker ? instruments.filter(item => item.underlying_ticker === operation.underlyingTicker) : instruments.slice(0, operation.limit), request_id: "req-test" });
  });
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["tidelight_get_tokenized_equity", "tidelight_search_tokenized_equities"]);
  const result = await client.callTool({ name: "tidelight_get_tokenized_equity", arguments: { ticker: "nvda" } });
  assert.equal(result.structuredContent.request_id, "req-test");
  assert.equal(result.structuredContent.data[0].source, "Bitget Reality spot");
  assert.deepEqual(calls, [{ operation: "market.list", limit: 100, underlyingTicker: "NVDA" }]);
  const filtered = await client.callTool({ name: "tidelight_search_tokenized_equities", arguments: { underlying_ticker: "AAPL", limit: 1 } });
  assert.equal(filtered.structuredContent.data[0].underlying_ticker, "AAPL");
  assert.deepEqual(calls[1], { operation: "market.list", limit: 1, underlyingTicker: "AAPL" });
  await client.close();
  await server.close();
});

test("research scope validates inputs and invokes durable job operations", async () => {
  const calls = [];
  const { server, client } = await connect(["research:run"], async operation => {
    calls.push(operation);
    if (operation.operation === "capsule.public.get") return Response.json({ integrity: "valid", integrityHash: "a".repeat(64) });
    if (operation.operation === "research.agentkey") return Response.json({ provider: "agentkey", status: "complete", tools: [], sources: [], request_id: "r-agentkey" });
    return Response.json({ job_id: "3d7fbd5c-a03c-4ba1-ae77-8ecf44dbdb5e", status: "queued", error: null });
  });
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["tidelight_cancel_research_job", "tidelight_get_public_decision_capsule", "tidelight_get_research_job", "tidelight_research_with_agentkey", "tidelight_start_company_research"]);
  assert.equal(tools.find(tool => tool.name === "tidelight_get_public_decision_capsule").annotations.readOnlyHint, true);
  assert.equal(tools.find(tool => tool.name === "tidelight_research_with_agentkey").annotations.readOnlyHint, true);
  const invalid = await client.callTool({ name: "tidelight_start_company_research", arguments: { ticker: "NVDA;DROP" } });
  assert.equal(invalid.isError, true);
  assert.equal(calls.length, 0);
  const started = await client.callTool({ name: "tidelight_start_company_research", arguments: { ticker: "nvda", idempotency_key: "mcp-test-0001" } });
  assert.equal(started.structuredContent.status, "queued");
  assert.equal(calls[0].ticker, "NVDA");
  assert.equal(calls[0].idempotencyKey, "mcp-test-0001");
  const agentkey = await client.callTool({ name: "tidelight_research_with_agentkey", arguments: { query: "Explain NVIDIA earnings", ticker: "nvda" } });
  assert.equal(agentkey.structuredContent.provider, "agentkey");
  assert.deepEqual(calls[1], { operation: "research.agentkey", query: "Explain NVIDIA earnings", ticker: "NVDA" });
  const invalidCapsule = await client.callTool({ name: "tidelight_get_public_decision_capsule", arguments: { token: "invalid" } });
  assert.equal(invalidCapsule.isError, true);
  assert.equal(calls.length, 2);
  const capsule = await client.callTool({ name: "tidelight_get_public_decision_capsule", arguments: { token: "a".repeat(43) } });
  assert.equal(capsule.structuredContent.integrity, "valid");
  assert.deepEqual(calls[2], { operation: "capsule.public.get", token: "a".repeat(43) });
  await client.close();
  await server.close();
});

test("credential activity requires a supported scope and a current, unrevoked key", () => {
  const now = Date.parse("2026-10-15T00:00:00Z");
  assert.equal(isTicMcpCredentialActive({ scopes: ["market:read"], revoked_at: null, expires_at: "2026-10-16T00:00:00Z" }, now), true);
  assert.equal(isTicMcpCredentialActive({ scopes: ["research:run"], revoked_at: "2026-10-14T00:00:00Z", expires_at: null }, now), false);
  assert.equal(isTicMcpCredentialActive({ scopes: ["evidence:read"], revoked_at: null, expires_at: null }, now), false);
});

test("research answer input preserves Unicode and checks length after normalizing whitespace", async () => {
  const calls = [];
  const { server, client } = await connect(["research:run"], async operation => {
    calls.push(operation);
    return Response.json({ job_id: "3d7fbd5c-a03c-4ba1-ae77-8ecf44dbdb5e", status: "queued" });
  }, { answersEnabled: true });
  try {
    const name = "tidelight_submit_research_answer";
    const questionSchema = (await client.listTools()).tools.find(tool => tool.name === name).inputSchema.properties.question;
    assert.equal(questionSchema.minLength, 5);
    assert.equal(questionSchema.maxLength, 500);
    const submit = question => client.callTool({ name, arguments: { ticker: "NVDA", question, idempotency_key: "request-" + calls.length } });
    for (const input of ["a     b", "📈".repeat(501), "e\u0301".repeat(250) + "x", "Risk\u0000?", "Risk\ud800?"]) {
      assert.equal((await submit(input)).isError, true);
    }
    assert.equal(calls.length, 0);
    for (const question of ["📈".repeat(500), "e\u0301".repeat(250), "Ìròyìn wo?"]) {
      const result = await submit("\ufeff  " + question.replace(" ", " \n  ") + "\t");
      assert.equal(result.structuredContent.status, "queued");
      assert.equal(calls.at(-1).question, question);
    }
  } finally {
    await client.close();
    await server.close();
  }
});
