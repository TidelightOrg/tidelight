import test from "node:test";
import assert from "node:assert/strict";
import { runCli } from "../dist/cli.js";
import { TidelightApiError, TidelightClient } from "@tidelight/sdk";

const apiKey = `tl_test_${"x".repeat(43)}`;
function harness(overrides = {}) {
  const out = [], err = [], state = { key: null }, calls = [];
  const deps = {
    stdout: { write: value => out.push(String(value)) },
    stderr: { write: value => err.push(String(value)) },
    env: {},
    credentialStore: {
      get: () => state.key,
      set: value => { state.key = value; },
      delete: () => { state.key = null; },
    },
    promptSecret: async () => apiKey,
    createClient: key => {
      calls.push(["client", key]);
      if (overrides.createClient) return overrides.createClient(key, calls);
      return {
        listTokenizedEquities: async options => { calls.push(["market", options]); return { data: [], next_cursor: null, generated_at: 10, request_id: "r-market" }; },
        startCompanyResearch: async (...args) => { calls.push(["start", ...args]); return { job_id: "00000000-0000-4000-8000-000000000001", status: "queued", duplicate: false, request_id: "r-start" }; },
        getResearchJob: async (...args) => { calls.push(["get", ...args]); return { job_id: args[0], status: "complete", result: { summary: "source-backed" }, request_id: "r-get" }; },
        waitForResearchJob: async (...args) => { calls.push(["wait", ...args]); return { job_id: args[0], status: "complete", request_id: "r-wait" }; },
        researchWithAgentKey: async (...args) => { calls.push(["agentkey", ...args]); return { provider: "agentkey", query: args[0], status: "complete", tools: [], sources: [], limitations: [], request_id: "r-agentkey" }; },
        cancelResearchJob: async (...args) => { calls.push(["cancel", ...args]); return { job_id: args[0], status: "cancelled", request_id: "r-cancel" }; },
        listWebhooks: async () => ({ endpoints: [], request_id: "r-webhooks" }),
        createWebhook: async (...args) => { calls.push(["webhook-create", ...args]); return { endpoint: { id: "endpoint-1" }, signing_secret: "secret-once", request_id: "r-hook" }; },
        updateWebhook: async (...args) => { calls.push(["webhook-update", ...args]); return { endpoint: { id: args[0] }, signing_secret: "secret-rotated", request_id: "r-hook" }; },
        disableWebhook: async id => ({ disabled: true, request_id: "r-disable", id }),
        listWebhookDeliveries: async () => ({ deliveries: [], request_id: "r-deliveries" }),
      };
    },
    ...overrides,
  };
  return { deps, out, err, state, calls };
}

test("help and version work without credentials", async () => {
  const h = harness();
  assert.equal(await runCli(["--help"], h.deps), 0);
  assert.match(h.out.join(""), /market instruments/);
  assert.equal(await runCli(["--version"], h.deps), 0);
  assert.match(h.out.join(""), /\n\d+\.\d+\.\d+\n$/);
  assert.doesNotMatch(h.out.join(""), /unpublished/);
  assert.equal(h.calls.length, 0);
});

test("auth status reports configured credentials without claiming they are valid", async () => {
  const h = harness();
  h.deps.env.TIDELIGHT_API_KEY = apiKey;
  assert.equal(await runCli(["auth", "status"], h.deps), 0);
  assert.match(h.out.join(""), /Credential configured/);
  assert.match(h.out.join(""), /validity has not been checked/);
  assert.doesNotMatch(h.out.join(""), /Authenticated/);
});

test("login stores a valid key without printing it and environment key takes precedence", async () => {
  const h = harness();
  assert.equal(await runCli(["auth", "login"], h.deps), 0);
  assert.equal(h.state.key, apiKey);
  assert.equal(h.out.join("").includes(apiKey), false);
  h.deps.env.TIDELIGHT_API_KEY = `tl_live_${"y".repeat(43)}`;
  assert.equal(await runCli(["market", "instruments", "--json"], h.deps), 0);
  assert.equal(h.calls.find(item => item[0] === "client")[1], h.deps.env.TIDELIGHT_API_KEY);
  assert.match(h.out.join(""), /"request_id": "r-market"/);
});

test("market command validates bounds and forwards normalized source filters", async () => {
  const h = harness(); h.deps.env.TIDELIGHT_API_KEY = apiKey;
  assert.equal(await runCli(["market", "instruments", "--ticker", "nvda", "--limit", "101"], h.deps), 2);
  assert.match(h.err.join(""), /--limit must be an integer/);
  assert.equal(h.calls.some(item => item[0] === "market"), false);
  assert.equal(await runCli(["market", "instruments", "--ticker", "nvda", "--limit", "12"], h.deps), 0);
  const call = h.calls.find(item => item[0] === "market");
  assert.equal(call[1].underlyingTicker, "nvda");
  assert.equal(call[1].limit, 12);
  assert.match(h.out.join(""), /No instruments returned/);
});

test("provider redistribution gate stays visible without a fallback feed", async () => {
  const h = harness({ createClient: () => ({ listTokenizedEquities: async () => { throw new TidelightApiError(503, "provider_terms_unconfirmed", "Market feed is unavailable.", "market-req"); } }) });
  h.deps.env.TIDELIGHT_API_KEY = apiKey;
  assert.equal(await runCli(["market", "instruments"], h.deps), 1);
  assert.match(h.err.join(""), /provider_terms_unconfirmed/);
  assert.match(h.err.join(""), /redistribution terms/);
  assert.doesNotMatch(h.err.join(""), /tl_test_|market-req.*secret/);
});

test("research start uses an idempotency key and wait respects SDK bounds", async () => {
  const h = harness(); h.deps.env.TIDELIGHT_API_KEY = apiKey;
  assert.equal(await runCli(["research", "start", "NVDA", "--wait", "--interval-ms", "249"], h.deps), 2);
  assert.match(h.err.join(""), /--interval-ms must be an integer/);
  assert.equal(h.calls.some(item => item[0] === "start"), false);
  assert.equal(await runCli(["research", "start", "NVDA", "--idempotency-key", "stable-key-123", "--wait"], h.deps), 0);
  const start = h.calls.find(item => item[0] === "start");
  const wait = h.calls.find(item => item[0] === "wait");
  assert.equal(start[1], "NVDA");
  assert.equal(start[2], "stable-key-123");
  assert.equal(wait[1], "00000000-0000-4000-8000-000000000001");
  assert.match(h.out.join(""), /complete/);
});

test("JSON research start preserves the accepted job if wait times out", async () => {
  const h = harness({ createClient: () => ({ startCompanyResearch: async () => ({ job_id: "00000000-0000-4000-8000-000000000001", status: "queued", request_id: "r-start" }), waitForResearchJob: async () => { throw new Error("Timed out waiting for research job."); } }) });
  h.deps.env.TIDELIGHT_API_KEY = apiKey;
  assert.equal(await runCli(["research", "start", "NVDA", "--wait", "--json"], h.deps), 1);
  const response = JSON.parse(h.out.join(""));
  assert.equal(response.accepted.job_id, "00000000-0000-4000-8000-000000000001");
  assert.equal(response.polling_error.job_id, response.accepted.job_id);
  assert.match(h.err.join(""), /job .* was accepted/);
});

test("AgentKey research command forwards query and optional ticker", async () => {
  const h = harness(); h.deps.env.TIDELIGHT_API_KEY = apiKey;
  assert.equal(await runCli(["research", "agentkey", "Explain NVIDIA earnings", "--ticker", "nvda", "--json"], h.deps), 0);
  assert.deepEqual(h.calls.find(item => item[0] === "agentkey"), ["agentkey", "Explain NVIDIA earnings", { ticker: "nvda", signal: undefined }]);
  assert.match(h.out.join(""), /"provider": "agentkey"/);
  assert.equal(await runCli(["research", "agentkey", "bad"], h.deps), 2);
});

test("webhook signing secret is shown once with an explicit warning", async () => {
  const h = harness(); h.deps.env.TIDELIGHT_API_KEY = apiKey;
  assert.equal(await runCli(["webhooks", "create", "--name", "Research events", "--url", "https://example.com/hooks", "--events", "research.job.completed", "--json"], h.deps), 0);
  assert.equal(h.out.join("").split("secret-once").length - 1, 1);
  assert.match(h.err.join(""), /shown once/);
  const call = h.calls.find(item => item[0] === "webhook-create");
  assert.deepEqual(call[1], { name: "Research events", url: "https://example.com/hooks", events: ["research.job.completed"] });
});

test("bad credentials and unknown options fail before a request", async () => {
  const h = harness(); h.deps.env.TIDELIGHT_API_KEY = "not-a-key";
  assert.equal(await runCli(["research", "get", "00000000-0000-4000-8000-000000000001"], h.deps), 2);
  assert.equal(h.calls.some(item => item[0] === "get"), false);
  h.deps.env.TIDELIGHT_API_KEY = apiKey;
  assert.equal(await runCli(["market", "instruments", "--unknown", "value"], h.deps), 2);
  assert.equal(h.calls.some(item => item[0] === "market"), false);
});

test("research answer leads in text mode and retains full evidence in JSON mode", async () => {
  const jobId = "00000000-0000-4000-8000-000000000001";
  const answer = { status: "partial", sections: [{ ticker: "NVDA", text: "Revenue increased last quarter.", sourceUrls: ["https://www.sec.gov/example"] }], limitation: "Customer names were not established." };
  const h = harness({ createClient: () => ({ getResearchJob: async () => ({ job_id: jobId, status: "complete", result: { answer, evidence: { items: [] } } }) }) });
  h.state.key = apiKey;
  await runCli(["research", "get", jobId], h.deps);
  assert.match(h.out.join(""), /^Revenue increased last quarter\./);
  assert.match(h.out.join(""), /Customer names were not established/);
  h.out.length = 0;
  await runCli(["research", "get", jobId, "--json"], h.deps);
  assert.deepEqual(JSON.parse(h.out.join("")).result, { answer, evidence: { items: [] } });
});

test("research answer submits the plain question and explicit context", async () => {
  const calls = [];
  const jobId = "10000000-0000-4000-8000-000000000001";
  const h = harness({ createClient: () => ({ submitResearchAnswer: async (...args) => { calls.push(args); return { job_id: jobId, status: "queued" }; } }) });
  h.state.key = apiKey;
  assert.equal(await runCli(["research", "answer", "NVDA", "What changed?", "--context-job", jobId, "--idempotency-key", "stable-key-1", "--json"], h.deps), 0);
  assert.deepEqual(calls, [["NVDA", "What changed?", "stable-key-1", { signal: undefined, contextJobId: jobId }]]);
  assert.equal(JSON.parse(h.out.join("")).job_id, jobId);
});

test("the displayed evidence command reads the same completed answer without a second submission", async () => {
  const jobId = "10000000-0000-4000-8000-000000000001";
  const answer = { status: "answered", sections: [{ text: "Revenue grew.", sourceUrls: ["https://example.org/filing"] }] };
  const completed = { job_id: jobId, status: "complete", result: { answer } };
  const calls = [];
  const h = harness({ createClient: key => new TidelightClient({ apiKey: key, maxRetries: 0, fetch: async (url, init) => {
    const path = new URL(url).pathname;
    calls.push([init.method, path]);
    if (init.method === "POST") return Response.json({ job_id: jobId, status: "queued" }, { status: 202 });
    return Response.json(completed);
  } }) });
  h.state.key = apiKey;
  assert.equal(await runCli(["research", "answer", "NVDA", "What changed?", "--wait"], h.deps), 0);
  const output = h.out.join("");
  const command = output.split("Inspect sources: ")[1]?.trim();
  assert.equal(command, "tidelight research get " + jobId + " --json");
  assert.ok(output.includes("Revenue grew."));
  assert.ok(output.indexOf(command) > output.indexOf("Revenue grew."));
  assert.doesNotMatch(output, /\bhttps?:\/\//i);
  h.out.length = 0;
  assert.equal(await runCli(command.split(" ").slice(1), h.deps), 0);
  assert.deepEqual(JSON.parse(h.out.join("")), completed);
  assert.deepEqual(calls, [
    ["POST", "/v1/research/answers"],
    ["GET", "/v1/research/jobs/" + jobId],
    ["GET", "/v1/research/jobs/" + jobId],
  ]);
});

test("interrupted answer polling gives a GET-only recovery command without changing machine output", async () => {
  const accepted = { job_id: "10000000-0000-4000-8000-000000000001", status: "queued", request_id: "r-start" };
  const received = [];
  const h = harness({ createClient: () => ({
    submitResearchAnswer: async () => { received.push("submit"); return accepted; },
    waitForResearchJob: async id => { received.push(id); throw new Error("Timed out."); },
  }) });
  h.state.key = apiKey;
  assert.equal(await runCli(["research", "answer", "NVDA", "What changed?", "--wait", "--json"], h.deps), 1);
  assert.deepEqual(JSON.parse(h.out.join("")), { accepted, polling_error: { job_id: accepted.job_id, message: "Timed out." } });
  assert.ok(h.err.join("").includes("tidelight research get " + accepted.job_id + " --json"));
  assert.deepEqual(received, ["submit", accepted.job_id]);
});


test("completed research without synthesis shows an unavailable notice and keeps raw evidence in JSON", async () => {
  const jobId = "10000000-0000-4000-8000-000000000001";
  const noAnswer = { job_id: jobId, status: "complete", result: { evidence: { items: [{ url: "https://fixture.invalid/filing" }] } } };
  const calls = [];
  const h = harness({ createClient: key => new TidelightClient({ apiKey: key, maxRetries: 0,
    fetch: async (url, init) => {
      calls.push([init.method, new URL(url).pathname]);
      return init.method === "POST" ? Response.json({ job_id: jobId, status: "queued" }, { status: 202 }) : Response.json({
        ...noAnswer, ...(calls.length > 2 && { result: { ...noAnswer.result, question: "What changed?" } }),
      });
    },
  }) });
  h.state.key = apiKey;
  assert.equal(await runCli(["research", "answer", "NVDA", "What changed?", "--wait"], h.deps), 0);
  assert.match(h.out.join(""), /No supported research answer was available\./);
  assert.doesNotMatch(h.out.join(""), /https?:\/\/|result:/);
  const evidenceCommand = h.out.join("").split("Inspect sources: ")[1]?.trim();
  assert.equal(evidenceCommand, "tidelight research get " + jobId + " --json");
  h.out.length = 0;
  assert.equal(await runCli(["research", "get", jobId], h.deps), 0);
  assert.match(h.out.join(""), /^No supported research answer was available\./);
  assert.doesNotMatch(h.out.join(""), /https?:\/\/|result:/);
  h.out.length = 0;
  assert.equal(await runCli(evidenceCommand.split(" ").slice(1), h.deps), 0);
  assert.deepEqual(JSON.parse(h.out.join("")), { ...noAnswer, result: { ...noAnswer.result, question: "What changed?" } });
  assert.deepEqual(calls, [
    ["POST", "/v1/research/answers"],
    ["GET", "/v1/research/jobs/" + jobId],
    ["GET", "/v1/research/jobs/" + jobId],
    ["GET", "/v1/research/jobs/" + jobId],
  ]);
});

test("partial and unavailable rendering is explicit without modifying a legacy ticker-only snapshot", async () => {
  const jobId = "10000000-0000-4000-8000-000000000001";
  for (const [answer, expected, excluded] of [
    [{ status: "partial", sections: [{ text: "Revenue\twas\tup.\r\nCosts fell." }], limitation: "\u200b\u2060" }, ["Revenue was up.\nCosts fell.", "This answer covers only part of your question."], []],
    [{ status: "partial", sections: [{ text: "First company fact." }], limitation: "No forecast was provided." }, ["First company fact.", "No forecast was provided."], ["covers only part"]],
    [{ status: "unavailable", sections: [{ text: "Old content" }], limitation: "Could not verify the source." }, ["Could not verify the source."], ["Old content"]],
    [{ status: "answered", sections: [null, { text: "\u001b\u0000\u200b\u2060" }], limitation: "\u200b" }, ["No supported research answer was available."], ["result:"]],
  ]) {
    const h = harness({ createClient: () => ({ getResearchJob: async () => ({ job_id: jobId, status: "complete", result: { answer } }) }) });
    h.state.key = apiKey;
    assert.equal(await runCli(["research", "get", jobId], h.deps), 0);
    expected.forEach(text => assert.ok(h.out.join("").includes(text)));
    excluded.forEach(text => assert.ok(!h.out.join("").includes(text)));
  }
  const h = harness();
  h.state.key = apiKey;
  assert.equal(await runCli(["research", "get", jobId], h.deps), 0);
  assert.ok(h.out.join("").includes('result: {"summary":"source-backed"}'));
});

test("only validated matching research IDs appear in copyable evidence commands", async () => {
  const id = "10000000-0000-4000-8000-000000000001";
  for (const wrong of [null, id + "; echo nope", id + "\n", "10000000-0000-4000-8000-000000000002"]) {
    const h = harness({ createClient: () => ({
      getResearchJob: async () => ({ job_id: wrong, status: "complete", result: { answer: {
        status: "partial", sections: [{ text: "Revenue grew." }], limitation: "No outlook.",
      } } }),
    }) });
    h.state.key = apiKey;
    assert.equal(await runCli(["research", "get", id], h.deps), 0);
    assert.match(h.out.join(""), /^Revenue grew\./);
    assert.doesNotMatch(h.out.join(""), /tidelight research get|echo nope/);
  }
});

test("no read command is suggested when the accepted job ID is not a UUID", async () => {
  const accepted = { job_id: "unexpected-id; echo nope", status: "queued" };
  const h = harness({ createClient: () => ({
    startCompanyResearch: async () => accepted,
    waitForResearchJob: async () => { throw new Error("Polling failed."); },
  }) });
  h.state.key = apiKey;
  assert.equal(await runCli(["research", "start", "NVDA", "--wait", "--json"], h.deps), 1);
  assert.deepEqual(JSON.parse(h.out.join("")).accepted, accepted);
  assert.doesNotMatch(h.err.join(""), /tidelight research get|echo nope/);
});
