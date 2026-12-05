begin;

alter table public.cron_run_events
  drop constraint if exists cron_run_events_job_name_check;
alter table public.cron_run_events
  add constraint cron_run_events_job_name_check
  check (job_name in ('strategy-terms-capture', 'watchlist-earnings', 'community-media-retention'));

alter table public.cron_run_events
  drop constraint if exists cron_run_events_failure_code_check;
alter table public.cron_run_events
  add constraint cron_run_events_failure_code_check
  check (failure_code is null or failure_code in ('provider_incomplete', 'database_unavailable', 'storage_unavailable', 'internal_failure'));

comment on table public.cron_run_events is
  'Append-only run receipts for scheduled terms, earnings, and community media cleanup workers. Stores random run IDs, bounded counts, and safe error categories only; never store provider payloads, file paths, user IDs, or secrets.';

commit;
