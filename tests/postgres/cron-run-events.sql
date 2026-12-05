begin;

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.cron_run_events'::regclass) then
    raise exception 'cron run event table must have RLS enabled';
  end if;
  if has_table_privilege('anon','public.cron_run_events','SELECT')
    or has_table_privilege('anon','public.cron_run_events','INSERT')
    or has_table_privilege('authenticated','public.cron_run_events','SELECT')
    or has_table_privilege('authenticated','public.cron_run_events','INSERT') then
    raise exception 'client roles must not access cron run events';
  end if;
  if not (has_table_privilege('service_role','public.cron_run_events','SELECT')
    and has_table_privilege('service_role','public.cron_run_events','INSERT'))
    or has_table_privilege('service_role','public.cron_run_events','UPDATE')
    or has_table_privilege('service_role','public.cron_run_events','DELETE')
    or has_table_privilege('service_role','public.cron_run_events','TRUNCATE')
    or has_table_privilege('service_role','public.cron_run_events','REFERENCES')
    or has_table_privilege('service_role','public.cron_run_events','TRIGGER') then
    raise exception 'service_role must have append/read access only';
  end if;
end
$$;

set local role service_role;
insert into public.cron_run_events (job_name,run_id,event_type) values
  ('strategy-terms-capture','10000000-0000-4000-8000-000000000001','started');
insert into public.cron_run_events (job_name,run_id,event_type,duration_ms,metrics) values
  ('strategy-terms-capture','10000000-0000-4000-8000-000000000001','completed',1250,'{"symbols_observed":34}');
insert into public.cron_run_events (job_name,run_id,event_type) values
  ('community-media-retention','10000000-0000-4000-8000-000000000003','started');
insert into public.cron_run_events (job_name,run_id,event_type,duration_ms,metrics) values
  ('community-media-retention','10000000-0000-4000-8000-000000000003','completed',750,'{"files_removed":12}');
insert into public.cron_run_events (job_name,run_id,event_type,duration_ms,metrics,failure_code) values
  ('community-media-retention','10000000-0000-4000-8000-000000000004','failed',50,'{"files_removed":0}','storage_unavailable');

do $$
begin
  begin
    insert into public.cron_run_events (job_name,run_id,event_type)
    values ('strategy-terms-capture','10000000-0000-4000-8000-000000000001','started');
    raise exception 'duplicate run event was accepted';
  exception when unique_violation then
    null;
  end;

  begin
    insert into public.cron_run_events (job_name,run_id,event_type,duration_ms,metrics,failure_code)
    values ('watchlist-earnings','10000000-0000-4000-8000-000000000002','failed',10,'{"unavailable_companies":1}','raw database error');
    raise exception 'unbounded failure code was accepted';
  exception when check_violation then
    null;
  end;

  begin
    insert into public.cron_run_events (job_name,run_id,event_type)
    values ('unknown-worker','10000000-0000-4000-8000-000000000005','started');
    raise exception 'unknown worker name was accepted';
  exception when check_violation then
    null;
  end;
end
$$;
reset role;

do $$
begin
  if (select count(*) from public.cron_run_events where job_name='strategy-terms-capture' and run_id='10000000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'run start and completion events were not retained';
  end if;
  if (select metrics->>'symbols_observed' from public.cron_run_events where event_type='completed' and run_id='10000000-0000-4000-8000-000000000001') <> '34' then
    raise exception 'safe run metrics were not retained';
  end if;
  if (select metrics->>'files_removed' from public.cron_run_events where event_type='completed' and run_id='10000000-0000-4000-8000-000000000003') <> '12' then
    raise exception 'community media removal count was not retained';
  end if;
  if (select failure_code from public.cron_run_events where event_type='failed' and run_id='10000000-0000-4000-8000-000000000004') <> 'storage_unavailable' then
    raise exception 'safe storage failure code was not retained';
  end if;
end
$$;

rollback;
