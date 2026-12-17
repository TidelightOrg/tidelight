import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const callbacks = { credential: { keyHash: "fake-hash" }, row: {}, calls: [], usage: [] };
const mocks = {
  "@/lib/bitget-market": `export const STOCK_PERP_UNIVERSE = ["NVDAUSDT", "AAPLUSDT", "ARMUSDT"];`,
  "@/lib/tic/credentials": `
    export const RESEARCH_SCOPE = "research:run";
    export const resolveDeveloperCredential = async () => globalThis.__researchAnswerTest.credential;
    export const finishUsage = async (_admin, id, status) => { globalThis.__researchAnswerTest.usage.push([id, status]); };
    export const apiError = (status, code, message) => Response.json({ error: { code, message } }, { status });
  `,
  "@/lib/tic/research-snapshot": `export const normalizeResearchTicker = value => typeof value === "string" && value.toUpperCase() === "NVDA" ? "NVDA" : null;`,
  "@/lib/supabase/admin": `export const createAdminClient = () => ({
    rpc: async (name, payload) => {
      globalThis.__researchAnswerTest.calls.push([name, payload]);
      return { data: [globalThis.__researchAnswerTest.row], error: null };
    },
  });`,
};
globalThis.__researchAnswerTest = callbacks;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/agent-flow-policy") return { shortCircuit: true, url: new URL("../lib/agent-flow-policy.ts", import.meta.url).href };
    return Object.hasOwn(mocks, specifier)
      ? { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(mocks[specifier]) }
      : nextResolve(specifier, context);
  },
});
const { POST } = await import("../app/api/v1/research/answers/route.ts");
hooks.deregister();

const id = "10000000-0000-4000-8000-000000000001";
const request = (data, key = "research-key-123") => new Request("https://api.tidelight.app/v1/research/answers", {
  method: "POST",
  headers: { "Idempotency-Key": key },
  body: JSON.stringify(data),
});
test("custom research is opt-in and does not reserve quota while disabled", async () => {
  const previousValue = process.env.TIC_RESEARCH_ANSWERS_ENABLED;
  delete process.env.TIC_RESEARCH_ANSWERS_ENABLED;
  try {
    const result = await POST(request({ ticker: "NVDA", question: "What changed?" }));
    assert.equal(result.status, 503);
    assert.equal(callbacks.calls.length, 0);
  } finally {
    if (previousValue === undefined) delete process.env.TIC_RESEARCH_ANSWERS_ENABLED;
    else process.env.TIC_RESEARCH_ANSWERS_ENABLED = previousValue;
  }
});
test.beforeEach(() => { process.env.TIC_RESEARCH_ANSWERS_ENABLED = "1"; });

test("rejects invalid requests without reserving queue space", async () => {
  callbacks.calls.length = 0;
  assert.equal((await POST(request({ ticker: "NVDA", question: " " }))).status, 400);
  assert.equal((await POST(request({ ticker: "NVDA", question: "x".repeat(501) }))).status, 400);
  assert.equal((await POST(request({ ticker: "NVDA", question: "What happened?", context_job_id: "wrong" }))).status, 400);
  assert.equal((await POST(request({ ticker: "NVDA", question: "What happened?" }, "bad"))).status, 400);
  assert.equal((await POST(request({ ticker: "NVDA", question: "What happened?\u0000" }))).status, 400);
  assert.equal((await POST(request({ ticker: "NVDA", question: "Did Apple announce earnings?" }))).status, 400);
  assert.equal((await POST(request({ ticker: "NVDA", question: "Compare NVIDIA and AAPL" }))).status, 400);
  assert.equal(callbacks.calls.length, 0);
});
test("requires research permission before touching job intake", async () => {
  callbacks.calls.length = 0;
  callbacks.credential = null;
  assert.equal((await POST(request({ ticker: "NVDA", question: "What changed?" }))).status, 401);
  callbacks.credential = { reason: "insufficient_scope" };
  assert.equal((await POST(request({ ticker: "NVDA", question: "What changed?" }))).status, 403);
  assert.equal(callbacks.calls.length, 0);
  callbacks.credential = { keyHash: "fake-hash" };
});
test("quotas, duplicate status, project context errors, and usage come from transactional admission", async () => {
  const body = { ticker: "nvda", question: "  What   changed after earnings? ", context_job_id: id };
  callbacks.row = { job_id: id, request_id: "r1", job_status: "queued", is_duplicate: false };
  const accepted = await POST(request(body));
  assert.equal(accepted.status, 202);
  assert.deepEqual(await accepted.json(), { job_id: id, status: "queued", duplicate: false, request_id: "r1" });
  assert.deepEqual(callbacks.calls.at(-1), ["enqueue_tic_research_answer", {
    p_hash: "fake-hash", p_ticker: "NVDA", p_idempotency_key: "research-key-123", p_question: "What changed after earnings?", p_context_job_id: id,
  }]);
  assert.deepEqual(callbacks.usage.at(-1), ["r1", 202]);
  callbacks.row.is_duplicate = true;
  assert.equal((await POST(request(body))).status, 200);
  for (const [reason, code] of [["invalid_context", 404], ["idempotency_conflict", 409], ["job_quota_exceeded", 429]]) {
    callbacks.row = { reason, request_id: "r1" };
    assert.equal((await POST(request(body))).status, code);
    assert.deepEqual(callbacks.usage.at(-1), ["r1", code]);
  }
});

test("uses the same explicit ticker handling as the Room without reserving another company’s work", async () => {
  callbacks.calls.length = 0;
  callbacks.row = { job_id: id, request_id: "r1", job_status: "queued" };
  for (const question of ["Does its automotive arm drive demand?", "Is Nvidia expanding its app?"]) {
    const accepted = await POST(request({ ticker: "NVDA", question, context_job_id: id }));
    assert.equal(accepted.status, 202);
    assert.equal(callbacks.calls.at(-1)[1].p_question, question);
  }
  for (const question of ["Does ARM compete?", "Does $arm compete?", "Tell me about ticker: arm too."]) {
    assert.equal((await POST(request({ ticker: "NVDA", question, context_job_id: id }))).status, 400);
  }
  assert.equal(callbacks.calls.length, 2);
});
