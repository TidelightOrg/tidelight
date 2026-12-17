import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { cleanup, fireEvent, render, renderHook, screen, waitFor, act } from "@testing-library/react";
import { ResearchAnswerPanel, TidelightProvider, TokenizedEquityGrid, useResearchJob, useStartCompanyResearch, useSubmitResearchAnswer, useTokenizedEquities } from "../dist/index.js";

const instrument = {
  symbol: "RNVDAUSDT", instrument_type: "tokenized_equity_spot", underlying_ticker: "NVDA",
  issuer_name: "Reality Shares", quote_currency: "USDT", last_price: 100, change_24h: null,
  provider_timestamp: null, market_session_status: "available", source: "Bitget Reality spot",
};

test("instrument hook calls the injected client and preserves the real source-labeled response", async () => {
  const calls = [];
  const client = { listTokenizedEquities: async options => { calls.push(options); return { data: [instrument], next_cursor: null, generated_at: 7, request_id: "market-1" }; } };
  let value;
  function Probe() { value = useTokenizedEquities({ underlyingTicker: "NVDA", limit: 12 }); return React.createElement("output", null, value.data?.data[0]?.source ?? "loading"); }
  render(React.createElement(TidelightProvider, { client }, React.createElement(Probe)));
  assert.equal(await screen.findByText("Bitget Reality spot").then(Boolean), true);
  assert.equal(value.isLoading, false);
  assert.equal(value.data.data[0].symbol, "RNVDAUSDT");
  assert.equal(calls[0].underlyingTicker, "NVDA");
  assert.ok(calls[0].signal instanceof AbortSignal);
  cleanup();
});

test("instrument hook reports request errors and refresh retries against the client", async () => {
  let reads = 0, value;
  const client = { listTokenizedEquities: async () => {
    reads++;
    if (reads === 1) throw new Error("Upstream unavailable");
    return { data: [instrument], next_cursor: null, generated_at: 8, request_id: "market-2" };
  } };
  function Probe() { value = useTokenizedEquities(); return React.createElement("output", null, value.data?.data[0]?.symbol ?? "pending"); }
  render(React.createElement(TidelightProvider, { client }, React.createElement(Probe)));
  await waitFor(() => assert.equal(value.error?.message, "Upstream unavailable"));
  assert.equal(value.isLoading, false);
  await act(async () => value.refresh());
  await waitFor(() => assert.equal(value.data?.data[0]?.symbol, "RNVDAUSDT"));
  assert.equal(value.error, null);
  assert.equal(reads, 2);
  cleanup();
});

test("research job polling is opt-in and stops after a terminal result", async () => {
  let reads = 0, value;
  const client = { getResearchJob: async (_id, options) => {
    reads++; assert.ok(options.signal instanceof AbortSignal);
    return { job_id: "job", ticker: "NVDA", status: reads === 1 ? "running" : "complete", attempts: 1, max_attempts: 3, result: reads === 1 ? null : { answer: { status: "partial", sections: [{ ticker: "NVDA", text: "Revenue increased last quarter.", sourceUrls: ["https://www.sec.gov/example"] }], limitation: "Customer names were not established." } }, error: null, created_at: "now", started_at: null, completed_at: null, retry_at: null, request_id: "r" };
  } };
  function Probe() { value = useResearchJob("job", { pollIntervalMs: 5 }); return React.createElement("output", null, value.data?.status ?? "loading"); }
  render(React.createElement(TidelightProvider, { client }, React.createElement(Probe)));
  await waitFor(() => assert.equal(value.data?.status, "complete"));
  assert.equal(value.data.result.answer.sections[0].text, "Revenue increased last quarter.");
  assert.equal(reads, 2);
  cleanup();
});

test("research job rejects invalid polling intervals without making a request", () => {
  let reads = 0, value;
  const client = { getResearchJob: async () => { reads++; throw new Error("must not run"); } };
  function Probe() { value = useResearchJob("job", { pollIntervalMs: 30001 }); return React.createElement("output", null, "ready"); }
  render(React.createElement(TidelightProvider, { client }, React.createElement(Probe)));
  assert.equal(value.error instanceof RangeError, true);
  assert.equal(value.error.message, "pollIntervalMs must be between 0 and 30000.");
  assert.equal(reads, 0);
  cleanup();
});

test("research start generates an idempotency key and cancellation uses the returned job id", async () => {
  const calls = [];
  const client = {
    startCompanyResearch: async (...args) => { calls.push(["start", ...args]); return { job_id: "job-1", status: "queued", duplicate: false, request_id: "start-1" }; },
    cancelResearchJob: async (...args) => { calls.push(["cancel", ...args]); return { job_id: "job-1", status: "cancelled", request_id: "cancel-1" }; },
  };
  let value;
  function Probe() { value = useStartCompanyResearch(); return React.createElement("output", null, value.job?.status ?? "idle"); }
  render(React.createElement(TidelightProvider, { client }, React.createElement(Probe)));
  await act(async () => { await value.start("NVDA"); });
  assert.equal(calls[0][0], "start");
  assert.equal(calls[0][1], "NVDA");
  assert.match(calls[0][2], /^[0-9a-f-]{36}$/i);
  await act(async () => { await value.cancel(); });
  assert.deepEqual(calls[1], ["cancel", "job-1"]);
  assert.equal(value.job.status, "cancelled");
  cleanup();
});

test("instrument grid exposes accessible loading, error, empty, and source-backed data states", () => {
  const loading = render(React.createElement(TokenizedEquityGrid, { instruments: [], isLoading: true }));
  assert.equal(loading.container.querySelectorAll(".tidelight-react-card").length, 3);
  cleanup();
  render(React.createElement(TokenizedEquityGrid, { instruments: [] }));
  assert.equal(screen.getByRole("status").textContent.includes("No matching instruments"), true);
  cleanup();
  let retried = false;
  render(React.createElement(TokenizedEquityGrid, { instruments: [], error: "Request failed", onRetry: () => { retried = true; } }));
  assert.equal(screen.getByRole("alert").textContent.includes("Request failed"), true);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  assert.equal(retried, true);
  cleanup();
  render(React.createElement(TokenizedEquityGrid, { instruments: [instrument] }));
  assert.equal(screen.getByRole("heading", { name: "RNVDAUSDT" }).textContent, "RNVDAUSDT");
  assert.equal(screen.getByText("Bitget Reality spot").textContent, "Bitget Reality spot");
  cleanup();
});

test("free-form research submission carries context through the injected client", async () => {
  const jobId = "10000000-0000-4000-8000-000000000001";
  let hook;
  const calls = [];
  const client = { submitResearchAnswer: async (...args) => {
    calls.push(args);
    return { job_id: jobId, status: "queued", duplicate: false, request_id: "r" };
  } };
  function Probe() { hook = useSubmitResearchAnswer(); return React.createElement("output", null, hook.job?.status ?? "ready"); }
  render(React.createElement(TidelightProvider, { client }, React.createElement(Probe)));
  await act(async () => hook.submit("NVDA", "What changed?", { idempotencyKey: "stable-key-1", contextJobId: jobId }));
  assert.equal(hook.job.job_id, jobId);
  assert.deepEqual(calls, [["NVDA", "What changed?", "stable-key-1", { contextJobId: jobId }]]);
  cleanup();
});

function provider(client) {
  return function Wrapper({ children }) {
    return React.createElement(TidelightProvider, { client }, children);
  };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("a different instrument query never shows the prior ticker, even after an error", async t => {
  t.after(cleanup);
  const next = deferred();
  const client = { listTokenizedEquities: async ({ underlyingTicker }) =>
    underlyingTicker === "NVDA" ? { data: [instrument] } : next.promise };
  const { result, rerender } = renderHook(
    underlyingTicker => useTokenizedEquities({ underlyingTicker }),
    { wrapper: provider(client), initialProps: "NVDA" },
  );
  await waitFor(() => assert.equal(result.current.data?.data[0].underlying_ticker, "NVDA"));
  rerender("AMD");
  assert.equal(result.current.data, null);
  assert.equal(result.current.isLoading, true);
  await act(async () => { next.reject(new Error("No AMD response")); });
  assert.equal(result.current.error?.message, "No AMD response");
  assert.equal(result.current.data, null);
  assert.equal(result.current.isLoading, false);
});

test("a failed second job cannot adopt the first answer; a mismatched response also fails closed", async t => {
  t.after(cleanup);
  const client = { getResearchJob: async id => {
    if (id === "second") throw new Error("No second job");
    return { job_id: "first", status: "complete", result: { answer: { sections: [{ text: "Original answer" }] } } };
  } };
  const { result, rerender } = renderHook(id => useResearchJob(id), { wrapper: provider(client), initialProps: "first" });
  await waitFor(() => assert.equal(result.current.data?.job_id, "first"));
  rerender("second");
  await waitFor(() => assert.equal(result.current.error?.message, "No second job"));
  assert.equal(result.current.data, null);
  rerender("third");
  await waitFor(() => assert.match(result.current.error?.message ?? "", /unexpected research job/i));
  assert.equal(result.current.data, null);
  rerender(null);
  assert.equal(result.current.isLoading, false);
  assert.equal(result.current.error, null);
});

test("switching projects hides old reads and submissions even when the same job ID is supplied", async t => {
  t.after(cleanup);
  const first = {
    getResearchJob: async job_id => ({ job_id, status: "complete" }),
    submitResearchAnswer: async () => ({ job_id: "one" }),
  };
  const second = { getResearchJob: async () => { throw new Error("Other project"); } };
  let read, ask;
  function Probe() {
    read = useResearchJob("one");
    ask = useSubmitResearchAnswer();
    return null;
  }
  const view = client => React.createElement(TidelightProvider, { client }, React.createElement(Probe));
  const { rerender } = render(view(first));
  await act(async () => ask.submit("NVDA", "What changed?"));
  assert.equal(read.data?.job_id, "one");
  assert.equal(ask.job?.job_id, "one");
  rerender(view(second));
  assert.equal(read.data, null);
  assert.equal(ask.job, null);
  await waitFor(() => assert.equal(read.error?.message, "Other project"));
  assert.equal(read.data, null);
});

test("only the latest submitted research question owns loading, errors and the displayed job", async t => {
  t.after(cleanup);
  const first = deferred(), second = deferred(), third = deferred();
  const pending = [first, second, third];
  const client = { submitResearchAnswer: () => pending.shift().promise };
  const { result } = renderHook(useSubmitResearchAnswer, { wrapper: provider(client) });
  let slow, fast, failure;
  await act(async () => {
    slow = result.current.submit("NVDA", "Original?");
    fast = result.current.submit("AMD", "Newer?");
  });
  await act(async () => { second.resolve({ job_id: "newer" }); await fast; });
  assert.equal(result.current.job.job_id, "newer");
  await act(async () => { first.resolve({ job_id: "original" }); assert.equal((await slow).job_id, "original"); });
  assert.equal(result.current.job.job_id, "newer");
  await act(async () => { failure = result.current.submit("AMD", "What risks?"); });
  assert.equal(result.current.job, null);
  assert.equal(result.current.isLoading, true);
  await act(async () => { third.reject(new Error("Unavailable")); await assert.rejects(failure, /Unavailable/); });
  assert.equal(result.current.job, null);
  assert.equal(result.current.error?.message, "Unavailable");
  assert.equal(result.current.isLoading, false);
});

test("an earlier rejection cannot clear loading or replace the current submission error", async t => {
  t.after(cleanup);
  const first = deferred(), second = deferred();
  const client = { submitResearchAnswer: ticker => ticker === "NVDA" ? first.promise : second.promise };
  const { result } = renderHook(useSubmitResearchAnswer, { wrapper: provider(client) });
  let prior, current;
  await act(async () => {
    prior = result.current.submit("NVDA", "Original?");
    current = result.current.submit("AMD", "Newer?");
  });
  await act(async () => { first.reject(new Error("Old error")); await assert.rejects(prior, /Old error/); });
  assert.equal(result.current.isLoading, true);
  assert.equal(result.current.error, null);
  await act(async () => { second.resolve({ job_id: "newer" }); await current; });
  assert.equal(result.current.job.job_id, "newer");
  assert.equal(result.current.error, null);
});

test("late cancellation of one snapshot cannot cancel a newer snapshot in the UI", async t => {
  t.after(cleanup);
  const cancellation = deferred();
  const client = {
    startCompanyResearch: async ticker => ({ job_id: ticker, status: "queued" }),
    cancelResearchJob: () => cancellation.promise,
  };
  const { result } = renderHook(useStartCompanyResearch, { wrapper: provider(client) });
  await act(async () => result.current.start("NVDA"));
  let cancel;
  await act(async () => { cancel = result.current.cancel(); });
  await act(async () => result.current.start("AMD"));
  await act(async () => { cancellation.resolve({ job_id: "NVDA", status: "cancelled" }); await cancel; });
  assert.deepEqual(result.current.job, { job_id: "AMD", status: "queued" });
});

test("same-query refresh retains the previous result and clears any stale error on retry", async t => {
  t.after(cleanup);
  let reads = 0;
  const client = { listTokenizedEquities: async () => {
    reads++;
    if (reads === 2) throw new Error("Temporary failure");
    return { data: [instrument], request_id: String(reads) };
  } };
  const { result } = renderHook(() => useTokenizedEquities({ underlyingTicker: "NVDA" }), { wrapper: provider(client) });
  await waitFor(() => assert.equal(result.current.data?.request_id, "1"));
  await act(async () => result.current.refresh());
  assert.equal(result.current.data.request_id, "1");
  assert.equal(result.current.error?.message, "Temporary failure");
  await act(async () => result.current.refresh());
  assert.equal(result.current.data.request_id, "3");
  assert.equal(result.current.error, null);
});

test("switching jobs aborts the old read and ignores a transport that resolves after abort", async t => {
  t.after(cleanup);
  const original = deferred();
  let signal;
  const client = { getResearchJob: (job_id, options) => {
    if (job_id === "first") { signal = options.signal; return original.promise; }
    return Promise.resolve({ job_id, status: "complete" });
  } };
  const { result, rerender } = renderHook(id => useResearchJob(id), { wrapper: provider(client), initialProps: "first" });
  rerender("second");
  assert.equal(signal.aborted, true);
  await waitFor(() => assert.equal(result.current.data?.job_id, "second"));
  await act(async () => { original.resolve({ job_id: "first", status: "complete" }); });
  assert.equal(result.current.data.job_id, "second");
});

test("retained submissions cannot issue requests after switching clients or unmounting", async t => {
  t.after(cleanup);
  const calls = [];
  const makeClient = project => ({ submitResearchAnswer: async ticker => {
    calls.push([project, ticker]);
    return { job_id: ticker, status: "queued" };
  } });
  let ask;
  function Probe() { ask = useSubmitResearchAnswer(); return null; }
  const view = client => React.createElement(TidelightProvider, { client }, React.createElement(Probe));
  const first = makeClient("first");
  const { rerender, unmount } = render(view(first));
  const stale = ask.submit;
  rerender(view(makeClient("second")));
  await act(async () => ask.submit("AMD", "What changed?"));
  await act(async () => assert.rejects(stale("NVDA", "Old request?"), /no longer active/i));
  assert.equal(ask.job?.job_id, "AMD");
  assert.equal(ask.error, null);
  assert.equal(ask.isLoading, false);
  rerender(view(first));
  await act(async () => assert.rejects(stale("NVDA", "Another stale request?"), /no longer active/i));
  assert.equal(ask.job, null);
  const retained = ask.submit;
  unmount();
  await assert.rejects(retained("INTC", "Late request?"), /no longer active/i);
  assert.deepEqual(calls, [["second", "AMD"]]);
});

test("a delayed cancel cannot invoke the server for a superseded job or replace a newer one", async t => {
  t.after(cleanup);
  const calls = [];
  const next = deferred();
  const client = {
    startCompanyResearch: async ticker => ticker === "NVDA" ? { job_id: ticker, status: "queued" } : next.promise,
    cancelResearchJob: async job_id => { calls.push(job_id); return { job_id, status: "cancelled" }; },
  };
  const { result } = renderHook(useStartCompanyResearch, { wrapper: provider(client) });
  await act(async () => result.current.start("NVDA"));
  const oldCancel = result.current.cancel;
  await act(async () => {
    const start = result.current.start("AMD");
    assert.equal(await oldCancel(), null);
    next.resolve({ job_id: "AMD", status: "queued" });
    await start;
  });
  await act(async () => assert.equal(await oldCancel(), null));
  assert.deepEqual(result.current.job, { job_id: "AMD", status: "queued" });
  assert.deepEqual(calls, []);
  const previousAMD = result.current.cancel;
  await act(async () => result.current.start("AMD"));
  await act(async () => assert.equal(await previousAMD(), null));
  await act(async () => result.current.cancel());
  assert.deepEqual(calls, ["AMD"]);
  assert.equal(result.current.job.status, "cancelled");
});

test("completed research panel keeps evidence behind an explicit action", t => {
  t.after(cleanup);
  let views = 0;
  const partial = { status: "partial", sections: [{ text: "Revenue increased.", sourceUrls: ["https://fixture.invalid/filing"] }],
    limitation: "The company did not provide a forecast." };
  const view = render(React.createElement(ResearchAnswerPanel, { answer: partial, onViewResearch: () => { views++; } }));
  const region = screen.getByRole("region", { name: "Research answer" });
  assert.match(region.textContent, /^Revenue increased\.The company did not provide a forecast\./);
  assert.doesNotMatch(view.container.innerHTML, /fixture\.invalid/);
  assert.equal(views, 0);
  fireEvent.click(screen.getByRole("button", { name: "View research" }));
  assert.equal(views, 1);
  view.rerender(React.createElement(ResearchAnswerPanel, {
    answer: { status: "unavailable", sections: [{ text: "Old content" }], limitation: "Could not verify the source." },
  }));
  assert.equal(screen.getByRole("status").textContent, "Could not verify the source.");
  assert.doesNotMatch(view.container.textContent, /Old content/);
  assert.equal(screen.queryByRole("button"), null);
  assert.equal(views, 1);
});

test("completed research panel distinguishes absent answers and partial coverage", t => {
  t.after(cleanup);
  const view = render(React.createElement(ResearchAnswerPanel, { answer: undefined }));
  assert.equal(screen.getByRole("status").textContent, "No supported research answer was available.");
  view.rerender(React.createElement(ResearchAnswerPanel, { answer: { status: "partial", sections: [{ text: "<em>A fact</em>" }, { text: "Revenue\twas\tup.\r\nCosts fell." }], limitation: "\u200b\u2060" } }));
  assert.equal(screen.getByText("<em>A fact</em>").textContent, "<em>A fact</em>");
  assert.equal(screen.getByText("This answer covers only part of your question.").textContent, "This answer covers only part of your question.");
  assert.equal(view.container.querySelector("em"), null);
  assert.ok(view.container.textContent.includes("Revenue was up.\nCosts fell."));
  view.rerender(React.createElement(ResearchAnswerPanel, { answer: { status: "answered", sections: ["not a section", null, { text: "\u001b\u0000\u200b\u2060" }], limitation: "\u200b" } }));
  assert.equal(screen.getByRole("status").textContent, "No supported research answer was available.");
});
