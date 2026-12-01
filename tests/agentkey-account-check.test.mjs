import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const modules = {
  "server-only": "",
  "@/lib/agentkey": "export const configuredAgentKey = () => globalThis.accountFixture.client; export class AgentKeyError extends Error {}",
  "@/lib/agentkey-flow-sources": "export const inspectAgentKeySearchDescription = () => ({withinBudget:true});",
  "@/lib/agentkey-research": "export const agentKeyResearchCandidates = () => [{name:'Serper/searchNews'}];",
  "@/lib/supabase/server": "export const createClient = () => globalThis.accountFixture.supabase;",
};
const localModules = {
  "@/lib/auth/operator-access": "../lib/auth/operator-access.ts",
  "@/lib/agentkey-account": "../lib/agentkey-account.ts",
};
const hook = registerHooks({ resolve(specifier, context, next) {
  if (localModules[specifier]) return next(new URL(localModules[specifier], import.meta.url).href, context);
  if (Object.hasOwn(modules, specifier)) return { url: `data:text/javascript,${encodeURIComponent(modules[specifier])}`, shortCircuit: true };
  return next(specifier, context);
} });
const { POST } = await import("../app/api/system/agentkey-check/route.ts");
const { AgentKeyClient } = await import("../lib/agentkey.ts");
hook.deregister();

const base = "https://tidelight.app";
const signedIn = { id: "owner", app_metadata: { role: "operator" } };
const account = { credits: { remaining: 0, plan: "example-private-plan" }, services: [
  { skill: "search", statuses: [
    { provider: "brave", healthy: true },
    { provider: "Serper", healthy: false, checked_at: "2026-12-01T00:00:00Z" },
  ] },
], disabled_categories: ["finance"] };

function fixture(user, { reserved = true, payload = account } = {}) {
  const calls = [];
  globalThis.accountFixture = {
    client: {
      async checkAccount() { calls.push("account"); return { content: [{ type: "text", text: JSON.stringify(payload) }] }; },
      async findTools() { calls.push("discover"); },
      async describeTool() { calls.push("describe"); },
    },
    supabase: {
      auth: { async getUser() { return { data: { user } }; } },
      async rpc(name) { calls.push(name); return { data: reserved ? "reservation" : null }; },
      from() { return { update(result) { calls.push(result); return { async eq() {} }; } }; },
    },
  };
  return calls;
}
const request = (mode = "account", origin = base) => new Request(`${base}/api/system/agentkey-check?mode=${mode}`, {
  method: "POST", headers: { origin },
});

test("the account check calls only the documented free account tool", async () => {
  const calls = [];
  const transport = async (_url, init) => {
    const { id, method, params } = JSON.parse(init.body);
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    if (method === "initialize") return Response.json({ jsonrpc: "2.0", id, result: {} });
    calls.push({ method, params });
    return Response.json({ jsonrpc: "2.0", id, result: account });
  };
  assert.deepEqual(await new AgentKeyClient("fixture", transport).checkAccount(), account);
  assert.deepEqual(calls, [{ method: "tools/call", params: {
    name: "execute_tool", arguments: { name: "agentkey_account", params: {} },
  } }]);
});

test("account check enforces same-origin operator access and reservation before calling AgentKey", async () => {
  let calls = fixture(null);
  assert.equal((await POST(request())).status, 401);
  assert.deepEqual(calls, []);
  calls = fixture({ id: "member" });
  assert.equal((await POST(request())).status, 403);
  assert.deepEqual(calls, []);
  calls = fixture(signedIn, { reserved: false });
  assert.equal((await POST(request("account", "https://another.example"))).status, 403);
  assert.deepEqual(calls, []);
  assert.equal((await POST(request())).status, 429);
  assert.deepEqual(calls, ["reserve_ai_provider_check"]);
});

test("account check discloses coarse balance and requested providers only", async () => {
  const calls = fixture(signedIn);
  const response = await POST(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const result = await response.json();
  assert.deepEqual(result.account, {
    credits: "exhausted",
    googleNews: { state: "unhealthy", checkedAt: "2026-12-01T00:00:00.000Z" },
    yahooFinance: { state: "disabled", checkedAt: null },
  });
  assert.deepEqual(calls.slice(0, 2), ["reserve_ai_provider_check", "account"]);
  assert.deepEqual(calls[2], { status: "complete", result });
  assert.doesNotMatch(JSON.stringify(result), /example-private-plan|brave|remaining/);
});

test("malformed account replies are unavailable and the member catalog check remains available", async () => {
  let calls = fixture(signedIn, { payload: { private: "malformed" } });
  assert.equal((await POST(request())).status, 503);
  assert.equal(calls[2].status, "failed");
  calls = fixture({ id: "member" });
  assert.equal((await POST(request("catalog"))).status, 200);
  assert.deepEqual(calls.slice(0, 3), ["reserve_ai_provider_check", "discover", "describe"]);
});
