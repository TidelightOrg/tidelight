import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const modules = {
  "next/server": "export const NextResponse = Response;",
  "@/lib/tic/worker-health": "export const withStatusWorkerHeartbeat = (_name, run) => run();",
  "@/lib/tic/research-snapshot": "export const runCompanySnapshot = (...args) => globalThis.researchWorker.snapshot(...args);",
  "@/lib/supabase/admin": "export const createAdminClient = () => globalThis.researchWorker.admin; export const safeSupabaseFailureCode = () => 'unknown';",
};
const hook = registerHooks({ resolve(specifier, context, nextResolve) {
  if (Object.hasOwn(modules, specifier)) return { url: `data:text/javascript,${encodeURIComponent(modules[specifier])}`, shortCircuit: true };
  return nextResolve(specifier, context);
} });
const { POST } = await import("../app/api/cron/tic-research/route.ts");
hook.deregister();

const job = (id, ticker = "NVDA") => ({ id, ticker, lease_token: `lease-${id}` });
const request = (token = "fixture") => new Request("https://tidelight.app/api/cron/tic-research", {
  method: "POST", headers: { Authorization: `Bearer ${token}` },
});

function setup(setting, claims, { snapshot = async ticker => ({ ticker }), complete, fail, v2 = false, prior = null } = {}) {
  process.env.TIC_RESEARCH_CRON_SECRET = "fixture";
  if (setting === undefined) delete process.env.TIC_RESEARCH_CLAIMS_PER_TICK;
  else process.env.TIC_RESEARCH_CLAIMS_PER_TICK = setting;
  const writes = [];
  const contextFilters = [];
  let claimed = 0;
  globalThis.researchWorker = {
    snapshot,
    admin: {
      from(table) {
        assert.equal(table, "tic_research_jobs");
        return {
          select() { return this; },
          eq(...args) { contextFilters.push(args); return this; },
          async maybeSingle() { return { data: prior, error: null }; },
        };
      },
      async rpc(name, args) {
      if (name === "claim_tic_research_job_v2" && !v2) return { error: { code: "PGRST202" } };
      if (name === "claim_tic_research_job" || name === "claim_tic_research_job_v2") {
        const picked = claims[claimed++];
        if (picked instanceof Error) throw picked;
        return { data: picked ? [picked] : [] };
      }
      writes.push([name, args]);
      if (name === "complete_tic_research_job") return { data: complete ? complete(args) : "complete" };
      if (name === "fail_tic_research_job") return { data: fail ? fail(args) : "retry_wait" };
      assert.fail(name);
    } },
  };
  return { writes, contextFilters, claimCount: () => claimed };
}

test("worker rejects unauthorized requests before claiming; single claim remains the default", async () => {
  for (const setting of [undefined, "1", "3"]) {
    const queue = setup(setting, [job("first"), job("second")]);
    assert.equal((await POST(request("wrong"))).status, 401);
    assert.equal(queue.claimCount(), 0);
    const response = await POST(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { claimed: true, completed: true, status: "complete" });
    assert.equal(queue.claimCount(), 1);
    assert.equal(queue.writes[0][1].p_lease_token, "lease-first");
  }
});

test("opt-in claims twice concurrently; provider failure preserves a healthy sibling", async () => {
  const seen = [];
  const queue = setup("2", [job("healthy"), job("bad", "FAIL")], { async snapshot(ticker) {
    seen.push(ticker);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(seen.length, 2);
    if (ticker === "FAIL") throw new Error("provider error");
    return { ticker };
  } });
  const response = await POST(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { claimed: 2, completed: 1, failures: 1 });
  assert.deepEqual(queue.writes, [
    ["complete_tic_research_job", { p_id: "healthy", p_lease_token: "lease-healthy", p_result: { ticker: "NVDA" } }],
    ["fail_tic_research_job", { p_id: "bad", p_lease_token: "lease-bad", p_error_code: "provider_unavailable" }],
  ]);
});

test("opt-in reports an unsuccessful claim, cancellation, lease loss and an idle tick accurately", async () => {
  setup("2", [new Error("claim unavailable"), job("healthy")]);
  let response = await POST(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { claimed: 1, completed: 1, failures: 1 });

  setup("2", [job("cancelled"), job("stale")], { complete: args => args.p_id === "cancelled" ? "cancelled" : null });
  response = await POST(request());
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { claimed: 2, completed: 0, failures: 1 });

  setup("2", []);
  response = await POST(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { claimed: 0, completed: 0, failures: 0 });
});

test("custom queued questions carry only project-scoped completed context to the engine", async () => {
  const custom = { ...job("next"), question: "Does it name those customers?", project_id: "project-a", context_job_id: "previous" };
  let calls = 0;
  const queue = setup(undefined, [custom], {
    v2: true,
    prior: { question: "What changed at NVDA after earnings?", result: { answer: { sections: [{ ticker: "NVDA", text: "Company context" }, { ticker: "AAPL", text: "Unrelated context" }] } } },
    async snapshot(ticker, request) {
      calls++;
      assert.equal(ticker, "NVDA");
      assert.deepEqual(request, { question: custom.question, priorContext: { question: "What changed at NVDA after earnings?", answer: ["Company context"] } });
      return { ticker, answer: { status: "partial", sections: [] } };
    },
  });
  assert.equal((await POST(request())).status, 200);
  assert.equal(calls, 1);
  assert.deepEqual(queue.contextFilters, [["id","previous"],["project_id","project-a"],["ticker","NVDA"],["status","complete"]]);
  const missing = setup(undefined, [custom], { v2: true, async snapshot() { assert.fail("context must never be fetched from another project"); } });
  assert.equal((await POST(request())).status, 503);
  assert.equal(missing.writes[0][1].p_error_code, "research_context_unavailable");
});
