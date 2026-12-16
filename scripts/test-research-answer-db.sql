\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.developer_projects (id uuid primary key);
create table public.developer_api_keys (
  id uuid primary key default gen_random_uuid(), project_id uuid not null, owner_id uuid,
  key_hash text unique, scopes text[] not null, revoked_at timestamptz, expires_at timestamptz,
  minute_limit integer not null default 99, monthly_limit integer not null default 999, last_used_at timestamptz
);
create table public.developer_api_requests (
  id uuid primary key default gen_random_uuid(), project_id uuid not null, key_id uuid not null,
  owner_id uuid, endpoint text, created_at timestamptz default now()
);
create table public.tic_research_jobs (
  id uuid primary key default gen_random_uuid(), project_id uuid not null, owner_id uuid,
  key_id uuid, request_id uuid, ticker text not null, idempotency_key text not null,
  created_at timestamptz default now(), status text not null default 'queued', result jsonb,
  attempt_count integer default 0, max_attempts integer default 3, lease_token uuid, lease_expires_at timestamptz,
  cancel_requested_at timestamptz, next_attempt_at timestamptz default now(), completed_at timestamptz, started_at timestamptz, error_code text,
  unique(project_id,idempotency_key)
);
alter table public.tic_research_jobs enable row level security;
grant all on all tables in schema public to service_role;

\ir ../supabase/migrations/20261216115742_tic_research_answer_contract.sql

do $$
begin
  if has_function_privilege('anon','public.enqueue_tic_research_answer(text,text,text,text,uuid)','execute')
    or has_function_privilege('authenticated','public.claim_tic_research_job_v2()','execute')
    or not has_function_privilege('service_role','public.claim_tic_research_job_v2()','execute')
    or has_table_privilege('anon','public.tic_research_jobs','select') then raise exception 'unsafe research permissions'; end if;
end;
$$;

insert into public.developer_projects values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into public.developer_api_keys(project_id,key_hash,scopes) values
 ('00000000-0000-4000-8000-000000000001','fixture-mine',array['research:run']),
 ('00000000-0000-4000-8000-000000000002','fixture-other',array['research:run']),
 ('00000000-0000-4000-8000-000000000001','fixture-viewer',array['market:read']);

set role service_role;
do $$
declare
  initial_id uuid;
  custom_id uuid;
  old record;
  new record;
  body text := 'What changed for this issuer?';
begin
  if (select reason from public.enqueue_tic_research_answer('fixture-viewer','NVDA','invalid-key',body,null)) <> 'insufficient_scope' then
    raise exception 'wrong scope admitted';
  end if;
  select job_id into initial_id from public.enqueue_tic_research_answer('fixture-mine','NVDA','answer-initial',body,null);
  if initial_id is null then raise exception 'initial task not accepted'; end if;
  if not coalesce((select is_duplicate from public.enqueue_tic_research_answer('fixture-mine','NVDA','answer-initial',body,null)),false) then
    raise exception 'identical retries did not deduplicate';
  end if;
  if (select reason from public.enqueue_tic_research_job('fixture-mine','NVDA','answer-initial')) <> 'idempotency_conflict' then
    raise exception 'legacy/custom key collision must not return the wrong payload';
  end if;
  if (select reason from public.enqueue_tic_research_answer('fixture-mine','NVDA','answer-follow','Does it name those customers?',initial_id)) <> 'invalid_context' then
    raise exception 'incomplete context admitted';
  end if;
  update public.tic_research_jobs set status='complete',result='{}'::jsonb where id=initial_id;
  if (select reason from public.enqueue_tic_research_answer('fixture-other','NVDA','answer-follow','Does it name those customers?',initial_id)) <> 'invalid_context'
    or (select reason from public.enqueue_tic_research_answer('fixture-mine','AAPL','answer-follow','Does it name those customers?',initial_id)) <> 'invalid_context' then
    raise exception 'out-of-scope context admitted';
  end if;
  select job_id into custom_id from public.enqueue_tic_research_answer('fixture-mine','NVDA','answer-follow','Does it name those customers?',initial_id);
  if custom_id is null then raise exception 'same-project context not accepted'; end if;
  update public.tic_research_jobs set created_at=now()-interval '5 seconds' where id=custom_id;
  perform public.enqueue_tic_research_job('fixture-mine','NVDA','legacy-job');
  select * into old from public.claim_tic_research_job();
  if not found or old.id=custom_id or old.lease_token is null then raise exception 'legacy claim touched a custom job'; end if;
  select * into new from public.claim_tic_research_job_v2();
  if not found or new.id<>custom_id or new.lease_token is null or new.context_job_id<>initial_id
    or new.question<>'Does it name those customers?' then raise exception 'new worker did not lease exact contextual payload'; end if;
  for i in 1..7 loop
    if (select job_id from public.enqueue_tic_research_answer('fixture-mine','NVDA','answer-batch-'||i,body,null)) is null then raise exception 'shared quota ended early'; end if;
  end loop;
  if (select reason from public.enqueue_tic_research_job('fixture-mine','NVDA','extra-disabled')) <> 'job_quota_exceeded'
    or (select reason from public.enqueue_tic_research_answer('fixture-mine','NVDA','extra-disabled-custom',body,null)) <> 'job_quota_exceeded' then
    raise exception 'legacy and custom jobs do not share the quota';
  end if;
end;
$$;
reset role;
