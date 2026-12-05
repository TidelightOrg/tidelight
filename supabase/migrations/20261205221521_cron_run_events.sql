begin;

create table public.cron_run_events (
  job_name text not null check (job_name in ('strategy-terms-capture', 'watchlist-earnings')),
  run_id uuid not null,
  event_type text not null check (event_type in ('started', 'completed', 'failed')),
  recorded_at timestamptz not null default now(),
  duration_ms integer check (duration_ms is null or duration_ms between 0 and 3600000),
  metrics jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metrics) = 'object' and pg_column_size(metrics) <= 2048),
  failure_code text check (failure_code is null or failure_code in ('provider_incomplete', 'database_unavailable', 'internal_failure')),
  primary key (job_name, run_id, event_type),
  check (
    (event_type = 'started' and duration_ms is null and metrics = '{}'::jsonb and failure_code is null)
    or (event_type = 'completed' and duration_ms is not null and failure_code is null)
    or (event_type = 'failed' and duration_ms is not null and failure_code is not null)
  )
);

alter table public.cron_run_events enable row level security;
revoke all on public.cron_run_events from public, anon, authenticated, service_role;
grant usage on schema public to service_role;
grant select, insert on public.cron_run_events to service_role;

comment on table public.cron_run_events is
  'Append-only run receipts for the Bitget terms and watchlist earnings cron routes. Stores random run IDs, bounded counts, and safe error categories only; never store provider payloads, user IDs, or secrets.';

commit;
