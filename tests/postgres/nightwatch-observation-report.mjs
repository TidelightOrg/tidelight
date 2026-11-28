import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const raw = readFileSync('docs/NIGHTWATCH_OBSERVATION_REPORT.sql', 'utf8');
const report = raw
  .replace('NULL::timestamptz AS window_start', "'2026-11-28T00:00:00Z'::timestamptz AS window_start")
  .replace('statement_timestamp() AS window_end', "'2026-11-29T00:00:00Z'::timestamptz AS window_end")
  .replace('SELECT NULL::uuid, NULL::integer, NULL::text, NULL::text WHERE false', "SELECT '00000000-0000-0000-0000-000000000001'::uuid, 1, 'TEST', 'test'")
  .replace('SELECT NULL::text, NULL::text WHERE false', "SELECT 'test-provider', 'test-model'");
if (report === raw || report.includes('WHERE false')) throw new Error('Report template configuration changed');
const check = (name, condition) => `CREATE TEMP TABLE report AS ${report}\nDO $$ BEGIN IF (SELECT ${condition} FROM report) IS NOT TRUE THEN RAISE EXCEPTION '${name}'; END IF; END $$; DROP TABLE report;`;
const checkInvalid = (name, query) => `CREATE TEMP TABLE report AS ${query}\nDO $$ BEGIN IF (SELECT nightwatch_observation_report->>'window_configured' = 'false' AND (nightwatch_observation_report->>'scheduled_executions')::int = 0 FROM report) IS NOT TRUE THEN RAISE EXCEPTION '${name}'; END IF; END $$; DROP TABLE report;`;
const sql = `
BEGIN;
CREATE TABLE public.nightwatch_accounts (id uuid, user_id uuid);
CREATE TABLE public.nightwatch_runs (id uuid, user_id uuid, account_id uuid, symbol text, signal text, outcome text, as_of timestamptz, snapshot jsonb);
CREATE TABLE public.nightwatch_orders (run_id uuid, user_id uuid, account_id uuid, paper_only boolean);
CREATE TABLE public.nightwatch_schedule_executions (id uuid, user_id uuid, schedule_id uuid, schedule_revision integer, scheduled_for timestamptz, config jsonb, status text, attempts integer, run_id uuid, outcome text, error_code text, created_at timestamptz, finished_at timestamptz);
INSERT INTO public.nightwatch_accounts VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003'), ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000009');
INSERT INTO public.nightwatch_runs VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','TEST','hold','no_action','2026-11-28T12:00:00Z', '{"trigger":"custom_schedule","scheduleId":"00000000-0000-0000-0000-000000000001","scheduleExecutionId":"00000000-0000-0000-0000-000000000005","scheduledFor":"2026-11-28T13:00:00+00:00","provider":"Bitget public Spot candles","interval":"4H","closedCandleEnd":"2026-11-28T12:00:00.000Z","playbook":{"key":"test"},"agent":{"version":"nightwatch-agent-v1","action":"hold","signal":"hold","confidence":0.9,"rationale":"A valid synthetic rationale","analysisProvider":{"name":"test-provider","model":"test-model"}}}');
INSERT INTO public.nightwatch_schedule_executions VALUES ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001',1,'2026-11-28T13:00:00Z','{"id":"00000000-0000-0000-0000-000000000001","revision":1,"enabled":true,"symbol":"TEST","playbook_key":"test"}','complete',3,'00000000-0000-0000-0000-000000000004','no_action',NULL,'2026-11-28T13:00:00Z','2026-11-28T13:00:01Z');
SET TIME ZONE 'America/New_York';
CREATE TEMP TABLE report AS ${raw}
DO $$ BEGIN IF NOT (SELECT nightwatch_observation_report->>'window_configured' = 'false' AND (nightwatch_observation_report->>'eligible_unique_decisions')::int = 0 FROM report) THEN RAISE EXCEPTION 'unconfigured defaults'; END IF; END $$;
DROP TABLE report;
${check('eligible decision and retries', "(nightwatch_observation_report->>'eligible_unique_decisions')::int = 1 AND (nightwatch_observation_report->>'retry_attempts')::int = 2")}
${checkInvalid('duplicate cohort configuration', report.replace("SELECT '00000000-0000-0000-0000-000000000001'::uuid, 1, 'TEST', 'test'", "SELECT '00000000-0000-0000-0000-000000000001'::uuid, 1, 'TEST', 'test' UNION ALL SELECT '00000000-0000-0000-0000-000000000001'::uuid, 1, 'TEST', 'test'"))}
${checkInvalid('blank provider configuration', report.replace("SELECT 'test-provider', 'test-model'", "SELECT '', 'test-model'"))}
UPDATE public.nightwatch_schedule_executions SET config = jsonb_set(config, '{id}', '"00000000-0000-0000-0000-000000000007"');
${check('captured schedule mismatch', "(nightwatch_observation_report#>>'{excluded_attempts_by_reason,captured_config_mismatch}')::int = 1")}
UPDATE public.nightwatch_schedule_executions SET config = jsonb_set(config, '{id}', '"00000000-0000-0000-0000-000000000001"');
UPDATE public.nightwatch_runs SET snapshot = jsonb_set(snapshot, '{closedCandleEnd}', '"2026-02-30T00:00:00.000Z"');
${check('invalid candle timestamp', "(nightwatch_observation_report#>>'{excluded_attempts_by_reason,market_or_schedule_snapshot_mismatch}')::int = 1")}
UPDATE public.nightwatch_runs SET snapshot = jsonb_set(snapshot, '{closedCandleEnd}', '"2026-11-28T12:00:00.000Z"'), signal = 'buy';
${check('signal mismatch', "(nightwatch_observation_report#>>'{excluded_attempts_by_reason,agent_result_missing_or_invalid}')::int = 1")}
UPDATE public.nightwatch_runs SET signal = 'hold';
INSERT INTO public.nightwatch_orders VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000008',true);
${check('cross owner account and unexpected order', "(nightwatch_observation_report#>>'{paper_order_reconciliation,runs_with_cross_owner_orders}')::int = 1 AND (nightwatch_observation_report#>>'{paper_order_reconciliation,nonexecuted_runs_with_orders}')::int = 1")}
INSERT INTO public.nightwatch_schedule_executions SELECT '00000000-0000-0000-0000-000000000006', user_id, '00000000-0000-0000-0000-000000000007', schedule_revision, scheduled_for, config, status, attempts, run_id, outcome, error_code, created_at, finished_at FROM public.nightwatch_schedule_executions;
${check('duplicate outside cohort', "(nightwatch_observation_report->>'eligible_unique_decisions')::int = 0 AND (nightwatch_observation_report->>'duplicate_run_links')::int = 1 AND (nightwatch_observation_report->>'scheduled_executions')::int = 1")}
ROLLBACK;`;
execFileSync('psql', ['-X', '-v', 'ON_ERROR_STOP=1', '-q'], { input: sql, stdio: ['pipe', 'inherit', 'inherit'] });
console.log('Nightwatch observation report scenarios passed.');
