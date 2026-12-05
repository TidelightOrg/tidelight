import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const companies = [{ ticker: "NVDA" }, { ticker: "AAPL" }];
const modules = {
  "@/lib/supabase/admin": 'export const createAdminClient=()=>globalThis.earningsCronTest.admin; export const safeSupabaseFailureCode=()=>"DATABASE_ERROR";',
  "@/lib/earnings-filings": `export const EARNINGS_COMPANIES=${JSON.stringify(companies)}; export const fetchEarningsFilings=(company,now)=>globalThis.earningsCronTest.fetch(company,now);`,
  "@/lib/cron-run-events": 'export const recordCronRunEvent=async(admin,event)=>{const {error}=await admin.from("cron_run_events").insert(event);if(error)throw new Error("Cron execution receipt write failed.")};',
};
const hook = registerHooks({ resolve(specifier, context, next) {
  if (modules[specifier]) return { url: `data:text/javascript,${encodeURIComponent(modules[specifier])}`, shortCircuit: true };
  return next(specifier, context);
} });
const { GET } = await import("../app/api/cron/watchlist-earnings/route.ts");
hook.deregister();

const report = { accession: "0001045810-26-000901", ticker: "NVDA", filed_at: "2026-12-05", accepted_at: "2026-12-05T20:00:00.000Z" };

function setup({ rejectedTicker = null, reportsByTicker = { NVDA: [report], AAPL: [] }, rpcError = null, eventErrorType = null } = {}) {
  const calls = { fetch: [], events: [], rpc: [] };
  const admin = {
    from: table => ({ insert: async event => {
      assert.equal(table, "cron_run_events");
      calls.events.push(event);
      return { error: eventErrorType === event.event_type ? { code: "XX000", message: "private database response" } : null };
    } }),
    rpc: async (name, args) => {
      calls.rpc.push({ name, args });
      return { data: 1, error: rpcError };
    },
  };
  globalThis.earningsCronTest = {
    admin,
    fetch: async (company, now) => {
      calls.fetch.push({ ticker: company.ticker, now: now.toISOString() });
      if (company.ticker === rejectedTicker) throw new Error("private provider response");
      return reportsByTicker[company.ticker] ?? [];
    },
  };
  process.env.CRON_SECRET = "earnings-cron-secret";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "not-a-real-key";
  return calls;
}

const request = token => new Request("https://tidelight.app/api/cron/watchlist-earnings", {
  headers: token ? { authorization: `Bearer ${token}` } : {},
});

test("earnings cron rejects missing and wrong authorization before providers or receipts", async () => {
  const calls = setup();
  assert.equal((await GET(request(null))).status, 401);
  assert.equal((await GET(request("wrong"))).status, 401);
  assert.equal(calls.fetch.length, 0);
  assert.equal(calls.events.length, 0);
  assert.equal(calls.rpc.length, 0);
});

test("earnings cron records correlated start and complete receipts with count-only metrics", async () => {
  const calls = setup();
  const response = await GET(request("earnings-cron-secret"));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual({ verifiedFilings: body.verifiedFilings, newAlerts: body.newAlerts, unavailable: body.unavailable }, { verifiedFilings: 1, newAlerts: 1, unavailable: [] });
  assert.equal(typeof body.runId, "string");
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "completed"]);
  assert.ok(calls.events.every(event => event.job_name === "watchlist-earnings" && event.run_id === body.runId));
  assert.deepEqual(calls.events[1].metrics, { companies_checked: 2, verified_filings: 1, new_alerts: 1, unavailable_companies: 0 });
  assert.equal(calls.rpc.length, 1);
  assert.equal(calls.rpc[0].name, "record_earnings_filings");
});

test("provider gaps retain successful filings and record a failed run", async () => {
  const calls = setup({ rejectedTicker: "AAPL" });
  const response = await GET(request("earnings-cron-secret"));
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.verifiedFilings, 1);
  assert.deepEqual(body.unavailable, ["AAPL"]);
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "failed"]);
  assert.equal(calls.events[1].failure_code, "provider_incomplete");
  assert.equal(calls.events[1].metrics.unavailable_companies, 1);
  assert.equal(calls.rpc.length, 1);
});

test("filing storage failure records a bounded database error", async () => {
  const calls = setup({ rpcError: { message: "private database response" } });
  const response = await GET(request("earnings-cron-secret"));
  const body = await response.text();
  assert.equal(response.status, 503);
  assert.match(body, /Filing storage unavailable/);
  assert.equal(body.includes("private database response"), false);
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "failed"]);
  assert.equal(calls.events[1].failure_code, "database_unavailable");
});

test("receipt storage failure prevents provider work", async () => {
  const calls = setup({ eventErrorType: "started" });
  const response = await GET(request("earnings-cron-secret"));
  assert.equal(response.status, 503);
  assert.equal(calls.fetch.length, 0);
  assert.equal(calls.rpc.length, 0);
  assert.equal(calls.events.length, 1);
});

test("empty filing runs still leave a successful receipt without calling the filing RPC", async () => {
  const calls = setup({ reportsByTicker: { NVDA: [], AAPL: [] } });
  const response = await GET(request("earnings-cron-secret"));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.verifiedFilings, 0);
  assert.equal(calls.rpc.length, 0);
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "completed"]);
  assert.deepEqual(calls.events[1].metrics, { companies_checked: 2, verified_filings: 0, new_alerts: 0, unavailable_companies: 0 });
});
