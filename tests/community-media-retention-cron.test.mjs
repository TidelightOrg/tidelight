import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

const modules = {
  "@/lib/supabase/admin": 'export const createAdminClient=()=>globalThis.mediaRetentionTest.admin; export const safeSupabaseFailureCode=() => "DATABASE_ERROR";',
  "@/lib/cron-run-events": 'export const recordCronRunEvent=async(admin,event)=>{const {error}=await admin.from("cron_run_events").insert(event);if(error)throw new Error("Cron execution receipt write failed.")};',
};
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "next/server") return { url: `data:text/javascript,${encodeURIComponent('export const NextResponse={json:(body,init={})=>new Response(JSON.stringify(body),init)};')}`, shortCircuit: true };
  if (modules[specifier]) return { url: `data:text/javascript,${encodeURIComponent(modules[specifier])}`, shortCircuit: true };
  return next(specifier, context);
} });
const { GET } = await import("../app/api/cron/community-media-retention/route.ts");
hook.deregister();

function setup({ rpcError = null, removeError = null, receiptErrorType = null, expiredPaths = [{ name: "private/path-a" }, { name: "private/path-b" }] } = {}) {
  const calls = { events: [], rpc: [], removals: [] };
  const admin = {
    from: table => ({ insert: async event => {
      assert.equal(table, "cron_run_events");
      calls.events.push(event);
      return { error: receiptErrorType === event.event_type ? { code: "XX000", message: "private database response" } : null };
    } }),
    rpc: async (name, args) => {
      calls.rpc.push({ name, args });
      return { data: expiredPaths, error: rpcError };
    },
    storage: { from: bucket => ({ remove: async paths => {
      calls.removals.push({ bucket, paths });
      return { data: null, error: removeError };
    } }) },
  };
  globalThis.mediaRetentionTest = { admin };
  process.env.CRON_SECRET = "media-retention-secret";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "not-a-real-key";
  return calls;
}

const request = token => new Request("https://tidelight.app/api/cron/community-media-retention", {
  headers: token ? { authorization: `Bearer ${token}` } : {},
});

test("media retention rejects missing and incorrect cron authorization before storage work", async () => {
  const calls = setup();
  assert.equal((await GET(request(null))).status, 401);
  assert.equal((await GET(request("wrong"))).status, 401);
  assert.equal(calls.events.length, 0);
  assert.equal(calls.rpc.length, 0);
  assert.equal(calls.removals.length, 0);
});

test("media retention records only a correlated file count on completion", async () => {
  const calls = setup();
  const response = await GET(request("media-retention-secret"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, deleted: 2, retentionDays: 7 });
  assert.equal(calls.rpc.length, 1);
  assert.equal(calls.rpc[0].name, "list_expired_community_media");
  assert.equal(calls.rpc[0].args.p_limit, 1000);
  assert.deepEqual(calls.removals, [{ bucket: "community-media", paths: ["private/path-a", "private/path-b"] }]);
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "completed"]);
  assert.ok(calls.events.every(event => event.job_name === "community-media-retention" && event.run_id === calls.events[0].run_id));
  assert.deepEqual(calls.events[1].metrics, { files_removed: 2 });
  assert.equal(JSON.stringify(calls.events).includes("private/path"), false);
});

test("database lookup failure records a safe failed receipt", async () => {
  const calls = setup({ rpcError: { message: "private database response" } });
  const response = await GET(request("media-retention-secret"));
  assert.equal(response.status, 503);
  assert.equal((await response.text()).includes("private database response"), false);
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "failed"]);
  assert.equal(calls.events[1].failure_code, "database_unavailable");
  assert.equal(calls.removals.length, 0);
});

test("object storage failure records a safe storage category", async () => {
  const calls = setup({ removeError: { message: "private storage response" } });
  const response = await GET(request("media-retention-secret"));
  assert.equal(response.status, 503);
  assert.equal((await response.text()).includes("private storage response"), false);
  assert.deepEqual(calls.events.map(event => event.event_type), ["started", "failed"]);
  assert.equal(calls.events[1].failure_code, "storage_unavailable");
  assert.deepEqual(calls.events[1].metrics, { files_removed: 0 });
});

test("start receipt failure prevents community media deletion", async () => {
  const calls = setup({ receiptErrorType: "started" });
  assert.equal((await GET(request("media-retention-secret"))).status, 503);
  assert.equal(calls.events.length, 1);
  assert.equal(calls.rpc.length, 0);
  assert.equal(calls.removals.length, 0);
});

test("media retention remains on its existing daily schedule and the existing seven-day cutoff", async () => {
  const route = await readFile(new URL("../app/api/cron/community-media-retention/route.ts", import.meta.url), "utf8");
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.match(route, /const RETENTION_MS = 7 \* 24 \* 60 \* 60 \* 1000/);
  assert.ok(config.crons.some(job => job.path === "/api/cron/community-media-retention" && job.schedule === "0 10 * * *"));
});
