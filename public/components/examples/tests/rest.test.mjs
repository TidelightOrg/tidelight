import assert from "node:assert/strict";
import test from "node:test";
import { listTokenizedEquities } from "../rest/market.mjs";
import { formatAnswer, runCompanyResearch, runExample } from "../rest/research.mjs";

test("market example authenticates and emits only service-returned data", async () => {
  let request;
  const fetchImpl = async (url, init) => {
    request = { url, init };
    return Response.json({ request_id: "request-example", data: [{ symbol: "NVDAx", underlying_ticker: "NVDA", source: "Bitget Reality spot" }] });
  };
  const result = await listTokenizedEquities("tl_test_example", fetchImpl);
  assert.equal(request.url, "https://api.tidelight.app/v1/market/instruments?kind=rtoken&limit=10");
  assert.equal(request.init.headers.Authorization, "Bearer tl_test_example");
  assert.equal(result.data[0].source, "Bitget Reality spot");
  assert.equal(JSON.stringify(result).includes("tl_test_example"), false);
});

test("research example uses stable idempotency and bounded polling until terminal state", async () => {
  const calls = [];
  let polls = 0;
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (init.method === "POST") return Response.json({ job_id: "3d7fbd5c-a03c-4ba1-ae77-8ecf44dbdb5e", status: "queued" }, { status: 202 });
    polls++;
    return Response.json({ job_id: "3d7fbd5c-a03c-4ba1-ae77-8ecf44dbdb5e", status: polls === 1 ? "running" : "complete", ticker: "NVDA", result: null });
  };
  const result = await runCompanyResearch("tl_test_example", "nvda", { fetchImpl, pause: async () => {}, maxPolls: 2 });
  assert.equal(result.status, "complete");
  assert.equal(calls.length, 3);
  assert.match(calls[0].init.headers["Idempotency-Key"], /^example-/);
  assert.equal(JSON.parse(calls[0].init.body).ticker, "NVDA");
});

test("research rejects malformed tickers before making a request", async () => {
  let called = false;
  await assert.rejects(runCompanyResearch("tl_test_example", "NVDA;DROP", { fetchImpl: async () => { called = true; } }), /supported stock ticker/);
  assert.equal(called, false);
});

test("research rejects an invalid polling bound before making a request", async () => {
  let called = false;
  await assert.rejects(
    runCompanyResearch("tl_test_example", "NVDA", { maxPolls: 0, fetchImpl: async () => { called = true; } }),
    /maxPolls must be an integer from 1 to 300/,
  );
  assert.equal(called, false);
});

test("bounded research polling does not sleep after its final status check", async () => {
  let pauses = 0;
  await assert.rejects(
    runCompanyResearch("tl_test_example", "NVDA", {
      maxPolls: 1,
      fetchImpl: async () => Response.json({ job_id: "3d7fbd5c-a03c-4ba1-ae77-8ecf44dbdb5e", status: "running" }),
      pause: async () => { pauses++; },
    }),
    /bounded polling/,
  );
  assert.equal(pauses, 0);
});

const JOB = "1eaac72a-3152-4a60-803b-80f68584e752";
const PREVIOUS = "9ddaa76d-1543-4531-a222-50c261ee1444";
const SOURCE = "https://example.org/filing";
const answer = {
  status: "partial",
  sections: [{ ticker: "NVDA", text: "The filing lists three customers.", sourceUrls: [SOURCE] }],
  limitation: "It does not name them.",
};

test("a follow-up prints the answer and its limitation; --job --json reads the same evidence without another POST", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer tl_test_example");
    if (init.method === "POST") return Response.json({ job_id: JOB, status: "queued" }, { status: 202 });
    assert.equal(url, "https://api.tidelight.app/v1/research/jobs/" + JOB);
    return Response.json({ job_id: JOB, status: "complete", ticker: "NVDA", result: { answer } });
  };
  const output = await runExample(["nvda", "  Does it\n name them?  ", "--context-job", PREVIOUS], "tl_test_example", { fetchImpl });
  assert.equal(calls[0].url, "https://api.tidelight.app/v1/research/answers");
  assert.match(calls[0].init.headers["Idempotency-Key"], /^example-/);
  assert.deepEqual(JSON.parse(calls[0].init.body), { ticker: "NVDA", question: "Does it name them?", context_job_id: PREVIOUS });
  assert.ok(output.startsWith("The filing lists three customers.\n\nIt does not name them."));
  assert.ok(output.includes("--job " + JOB + " --json"));
  assert.doesNotMatch(output, /https:|tl_test_example/);
  const details = await runExample(["--job", JOB, "--json"], "tl_test_example", { fetchImpl });
  assert.deepEqual(JSON.parse(details).result.answer, answer);
  assert.equal(calls.length, 3);
  assert.equal(calls.filter(call => call.init.method === "POST").length, 1);
});

test("the first question accepts 500 Unicode characters and needs no previous job", async () => {
  const question = "📈".repeat(500);
  const output = await runExample(["nvda", question], "tl_test_example", {
    fetchImpl: async (_url, init) => {
      if (init.method === "POST") {
        assert.deepEqual(JSON.parse(init.body), { ticker: "NVDA", question });
        return Response.json({ job_id: JOB });
      }
      return Response.json({ job_id: JOB, status: "complete", result: null });
    },
  });
  assert.match(output, /^No supported research answer was available/);
});

test("malformed questions, context and existing job arguments never start work", async () => {
  let count = 0;
  const fetchImpl = async () => { count++; };
  for (const args of [
    ["NVDA", "why?"], ["NVDA", "📈".repeat(501)], ["NVDA", "Risk\u0000?"],
    ["NVDA", "--context-job", PREVIOUS], ["NVDA", "What changed?", "--context-job", "not-an-id"],
    ["--job", "invalid"], ["NVDA", "--job", JOB], ["--job", JOB, "--context-job", PREVIOUS],
  ]) await assert.rejects(runExample(args, "tl_test_example", { fetchImpl }));
  assert.equal(count, 0);
});

test("an unavailable context is not silently retried as a fresh question", async () => {
  let count = 0;
  await assert.rejects(runExample(["NVDA", "Name them?", "--context-job", PREVIOUS], "tl_test_example", {
    fetchImpl: async () => {
      count++;
      return Response.json({ error: { code: "invalid_context", request_id: "req-example" } }, { status: 404 });
    },
  }), /404: invalid_context \(request req-example\)/);
  assert.equal(count, 1);
});

test("terminal output never treats failed work as a completed answer or returns another job", async () => {
  assert.match(formatAnswer({ job_id: JOB, status: "failed", result: { answer } }), /^Research failed\./);
  await assert.rejects(runExample(["--job", JOB], "tl_test_example", {
    fetchImpl: async () => Response.json({ status: "complete", job_id: PREVIOUS, result: { answer } }),
  }), /unexpected research job/);
});

test("poll errors keep the accepted job ID so the user can resume without paying for a second start", async () => {
  const fetchImpl = async (_url, init) => init.method === "POST"
    ? Response.json({ job_id: JOB })
    : Response.json({ error: { code: "quota_exceeded" } }, { status: 429 });
  await assert.rejects(runExample(["NVDA", "What changed?"], "tl_test_example", { fetchImpl }), new RegExp("quota_exceeded.*--job " + JOB));
});
