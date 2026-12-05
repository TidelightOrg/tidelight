import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

const symbols = ["NVDAUSDT", "AAPLUSDT", "TSLAUSDT"];
const modules = {
  "@/lib/bitget-market": `export const STOCK_PERP_UNIVERSE=${JSON.stringify(symbols)}; export const getBitgetStockPerpContractSpecification=symbol=>globalThis.termsCaptureTest.contract(symbol); export const getBitgetStockPerpPositionTiers=symbol=>globalThis.termsCaptureTest.tiers(symbol);`,
  "@/lib/supabase/admin": 'export const createAdminClient=()=>globalThis.termsCaptureTest.admin; export const safeSupabaseFailureCode=()=>"DATABASE_ERROR";',
  "@/lib/backtest-terms-observation": 'export const BACKTEST_TERMS_OBSERVATION_VERSION="bitget-terms-observation-v1"; export const createBacktestTermsObservationRows=(inputs,capturedAt)=>inputs.map(input=>({symbol:input.symbol,capturedAt}));',
  "@/lib/cron-run-events": 'export const recordCronRunEvent=async(admin,event)=>{const {error}=await admin.from("cron_run_events").insert(event);if(error)throw new Error("Cron execution receipt write failed.")};',
};
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "next/server") return { url: `data:text/javascript,${encodeURIComponent('export const NextResponse={json:(body,init={})=>new Response(JSON.stringify(body),init)};')}`, shortCircuit: true };
  if (modules[specifier]) return { url: `data:text/javascript,${encodeURIComponent(modules[specifier])}`, shortCircuit: true };
  return next(specifier, context);
} });
const { GET, POST } = await import("../app/api/cron/strategy-terms-capture/route.ts");
hook.deregister();

function setup({ rejectedSymbol = null, databaseError = null, eventInsertError = null } = {}) {
  const calls = { provider: [], upsert: [], events: [] };
  globalThis.termsCaptureTest = {
    contract: async symbol => { calls.provider.push(`contract:${symbol}`); if (symbol === rejectedSymbol) throw new Error("private provider response"); return { specification: { symbol }, providerTimestamp: 10, receivedAt: 11 }; },
    tiers: async symbol => { calls.provider.push(`tiers:${symbol}`); return { tiers: [{ symbol }], providerTimestamp: 10, receivedAt: 11 }; },
    admin: { from: table => ({
      upsert: async (rows, options) => { calls.upsert.push({ table, rows, options }); return { error: databaseError }; },
      insert: async event => { calls.events.push(event); return { error: eventInsertError }; },
    }) },
  };
  process.env.CRON_SECRET = "terms-observation-secret";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "not-a-real-key";
  return calls;
}

const request = (method = "GET", token = "terms-observation-secret") => new Request("https://tidelight.app/api/cron/strategy-terms-capture", { method, headers: token ? { authorization: `Bearer ${token}` } : {} });

test("terms capture rejects missing and wrong authorization before provider or database work", async () => {
  const calls = setup();
  assert.equal((await GET(request("GET", ""))).status, 401);
  assert.equal((await POST(request("POST", "wrong"))).status, 401);
  assert.equal(calls.provider.length, 0);
  assert.equal(calls.upsert.length, 0);
  assert.equal(calls.events.length, 0);
});

test("terms capture stores one complete versioned row set with an idempotent daily key", async () => {
  const calls = setup();
  const response = await GET(request());
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body, { ok: true, runId: body.runId, captureVersion: "bitget-terms-observation-v1", capturedAt: body.capturedAt, captureDate: body.captureDate, symbolsObserved: symbols.length });
  assert.equal(calls.provider.length, symbols.length * 2);
  assert.equal(calls.upsert.length, 1);
  assert.equal(calls.upsert[0].table, "strategy_contract_term_observations");
  assert.equal(calls.upsert[0].rows.length, symbols.length);
  assert.deepEqual(calls.upsert[0].options, { onConflict: "symbol,capture_date,capture_version", ignoreDuplicates: true });
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "completed"]);
  assert.equal(calls.events[0].run_id, body.runId);
  assert.equal(calls.events[1].run_id, body.runId);
  assert.deepEqual(calls.events[1].metrics, { symbols_observed: symbols.length });
});

test("partial provider coverage is not saved", async () => {
  const calls = setup({ rejectedSymbol: "AAPLUSDT" });
  const response = await POST(request("POST"));
  assert.equal(response.status, 503);
  assert.equal((await response.text()).includes("private provider response"), false);
  assert.equal(calls.upsert.length, 0);
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "failed"]);
  assert.equal(calls.events[1].failure_code, "provider_incomplete");
  assert.equal(calls.events[1].metrics.failed_symbols, 1);
});

test("database failures are bounded and do not claim a saved observation", async () => {
  const calls = setup({ databaseError: { message: "private database response" } });
  const response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal((await response.text()).includes("private database response"), false);
  assert.equal(calls.upsert.length, 1);
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "failed"]);
  assert.equal(calls.events[1].failure_code, "database_unavailable");
});

test("POST also supports scheduled captures and the database stores only service-role rows", async () => {
  const calls = setup();
  assert.equal((await POST(request("POST"))).status, 200);
  assert.equal(calls.upsert.length, 1);
  assert.equal(calls.events.length, 2);
});

test("receipt storage failure prevents provider work", async () => {
  const calls = setup({ eventInsertError: { code: "XX000", message: "private database response" } });
  const response = await GET(request());
  assert.equal(response.status, 503);
  assert.equal((await response.text()).includes("private database response"), false);
  assert.equal(calls.provider.length, 0);
  assert.equal(calls.upsert.length, 0);
  assert.equal(calls.events.length, 1);
});

test("daily schedule and database policy keep this a private observation archive", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.ok(config.crons.some(job => job.path === "/api/cron/strategy-terms-capture" && job.schedule === "45 12 * * *"));
  const sql = await readFile(new URL("../supabase/migrations/20261205011153_strategy_contract_term_observations.sql", import.meta.url), "utf8");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all .* from public, anon, authenticated, service_role/);
  assert.match(sql, /grant select, insert .* to service_role/);
  assert.match(sql, /primary key \(symbol, capture_date, capture_version\)/);
  assert.match(sql, /must not be treated as historical terms/);
});
