import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { recordCronRunEvent } from "../lib/cron-run-events.ts";

test("cron run receipt writes only the typed event payload", async () => {
  let table = null;
  let inserted = null;
  const admin = { from: name => {
    table = name;
    return { insert: async event => { inserted = event; return { error: null }; } };
  } };
  const event = {
    job_name: "watchlist-earnings",
    run_id: "10000000-0000-4000-8000-000000000001",
    event_type: "completed",
    duration_ms: 42,
    metrics: { companies_checked: 34, verified_filings: 7, new_alerts: 2, unavailable_companies: 0 },
  };
  await recordCronRunEvent(admin, event);
  assert.equal(table, "cron_run_events");
  assert.deepEqual(inserted, { ...event, failure_code: null });
});

test("community media receipts accept only the bounded removal count", async () => {
  let inserted = null;
  const admin = { from: () => ({ insert: async event => { inserted = event; return { error: null }; } }) };
  await recordCronRunEvent(admin, {
    job_name: "community-media-retention",
    run_id: "10000000-0000-4000-8000-000000000006",
    event_type: "completed",
    duration_ms: 75,
    metrics: { files_removed: 12 },
  });
  assert.equal(inserted.job_name, "community-media-retention");
  assert.deepEqual(inserted.metrics, { files_removed: 12 });
  await assert.rejects(recordCronRunEvent(admin, {
    job_name: "community-media-retention",
    run_id: "10000000-0000-4000-8000-000000000007",
    event_type: "completed",
    duration_ms: 75,
    metrics: { file_path_count: 12 },
  }), error => error.message === "Cron execution receipt contains invalid metrics.");
});

test("cron run receipt failures do not expose database details", async () => {
  const admin = { from: () => ({ insert: async () => ({ error: { code: "XX000", message: "private database response" } }) }) };
  await assert.rejects(recordCronRunEvent(admin, {
    job_name: "strategy-terms-capture",
    run_id: "10000000-0000-4000-8000-000000000002",
    event_type: "started",
  }), error => error.message === "Cron execution receipt write failed.");
});

test("cron run receipts reject arbitrary or non-count metrics before storage", async () => {
  let inserted = false;
  const admin = { from: () => ({ insert: async () => { inserted = true; return { error: null }; } }) };
  await assert.rejects(recordCronRunEvent(admin, {
    job_name: "watchlist-earnings",
    run_id: "10000000-0000-4000-8000-000000000003",
    event_type: "completed",
    duration_ms: 12,
    metrics: { email: 1 },
  }), error => error.message === "Cron execution receipt contains invalid metrics.");
  assert.equal(inserted, false);
});

test("cron run event migration is append-only and client-private", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261205221521_cron_run_events.sql", import.meta.url), "utf8");
  const extension = await readFile(new URL("../supabase/migrations/20261205231423_cron_run_events_community_media.sql", import.meta.url), "utf8");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all .* from public, anon, authenticated, service_role/);
  assert.match(sql, /grant select, insert .* to service_role/);
  assert.match(sql, /primary key \(job_name, run_id, event_type\)/);
  assert.match(sql, /pg_column_size\(metrics\) <= 2048/);
  assert.doesNotMatch(sql, /grant .*update|grant .*delete/i);
  assert.match(extension, /community-media-retention/);
  assert.match(extension, /storage_unavailable/);
  assert.match(extension, /never store provider payloads, file paths, user IDs, or secrets/i);
});
