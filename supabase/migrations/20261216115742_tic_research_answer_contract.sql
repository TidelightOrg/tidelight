set local lock_timeout = '3s';
set local statement_timeout = '20s';

alter table public.tic_research_jobs
  add column question text,
  add column context_job_id uuid,
  add constraint tic_research_jobs_question_context_check check (
    (question is null and context_job_id is null)
    or (question is not null and char_length(question) between 5 and 500)
  );

create or replace function public.enqueue_tic_research_job(p_hash text,p_ticker text,p_idempotency_key text)
returns table(job_id uuid,job_status text,request_id uuid,is_duplicate boolean,reason text)
language plpgsql security definer set search_path = public as $$
declare k public.developer_api_keys%rowtype; minute_count integer; month_count integer; hourly_count integer;
declare new_request_id uuid; existing_job public.tic_research_jobs%rowtype; new_job_id uuid;
begin
  select * into k from public.developer_api_keys where key_hash=p_hash for update;
  if not found or k.revoked_at is not null or (k.expires_at is not null and k.expires_at<=now()) then
    return query select null::uuid,null::text,null::uuid,false,'invalid_key'::text; return;
  end if;
  if not 'research:run'=any(k.scopes) then return query select null::uuid,null::text,null::uuid,false,'insufficient_scope'::text; return; end if;
  if p_ticker !~ '^[A-Z][A-Z0-9.]{0,9}$' or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    return query select null::uuid,null::text,null::uuid,false,'invalid_request'::text; return;
  end if;
  select count(*) into minute_count from public.developer_api_requests r where r.key_id=k.id and r.created_at>=now()-interval '1 minute';
  select count(*) into month_count from public.developer_api_requests r where r.key_id=k.id and r.created_at>=date_trunc('month',now());
  if minute_count>=k.minute_limit or month_count>=k.monthly_limit then return query select null::uuid,null::text,null::uuid,false,'quota_exceeded'::text; return; end if;
  perform 1 from public.developer_projects p where p.id=k.project_id for update;
  if not found then return query select null::uuid,null::text,null::uuid,false,'project_unavailable'::text; return; end if;
  insert into public.developer_api_requests(project_id,key_id,owner_id,endpoint) values(k.project_id,k.id,k.owner_id,'/v1/research/jobs') returning id into new_request_id;
  update public.developer_api_keys set last_used_at=now() where id=k.id;
  select * into existing_job from public.tic_research_jobs j where j.project_id=k.project_id and j.idempotency_key=p_idempotency_key;
  if found then
    if existing_job.ticker<>p_ticker or existing_job.question is not null then return query select null::uuid,null::text,new_request_id,false,'idempotency_conflict'::text;
    else return query select existing_job.id,existing_job.status,new_request_id,true,null::text; end if;
    return;
  end if;
  select count(*) into hourly_count from public.tic_research_jobs j where j.project_id=k.project_id and j.created_at>=now()-interval '1 hour';
  if hourly_count>=10 then return query select null::uuid,null::text,new_request_id,false,'job_quota_exceeded'::text; return; end if;
  insert into public.tic_research_jobs(project_id,owner_id,key_id,request_id,ticker,idempotency_key)
  values(k.project_id,k.owner_id,k.id,new_request_id,p_ticker,p_idempotency_key) returning id into new_job_id;
  return query select new_job_id,'queued'::text,new_request_id,false,null::text;
end $$;
revoke all on function public.enqueue_tic_research_job(text,text,text) from public,anon,authenticated;
grant execute on function public.enqueue_tic_research_job(text,text,text) to service_role;

create or replace function public.enqueue_tic_research_answer(p_hash text,p_ticker text,p_idempotency_key text,p_question text,p_context_job_id uuid default null)
returns table(job_id uuid,job_status text,request_id uuid,is_duplicate boolean,reason text)
language plpgsql security invoker set search_path = pg_catalog as $$
declare k public.developer_api_keys%rowtype; minute_count integer; month_count integer; hourly_count integer;
declare new_request_id uuid; existing_job public.tic_research_jobs%rowtype; new_job_id uuid;
begin
  select * into k from public.developer_api_keys where key_hash=p_hash for update;
  if not found or k.revoked_at is not null or (k.expires_at is not null and k.expires_at<=now()) then
    return query select null::uuid,null::text,null::uuid,false,'invalid_key'::text; return;
  end if;
  if not 'research:run'=any(k.scopes) then return query select null::uuid,null::text,null::uuid,false,'insufficient_scope'::text; return; end if;
  if p_ticker is null or p_idempotency_key is null or p_question is null or char_length(p_question) not between 5 and 500 or p_question <> regexp_replace(btrim(p_question), '[[:space:]]+', ' ', 'g') or p_ticker !~ '^[A-Z][A-Z0-9.]{0,9}$' or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    return query select null::uuid,null::text,null::uuid,false,'invalid_request'::text; return;
  end if;
  select count(*) into minute_count from public.developer_api_requests r where r.key_id=k.id and r.created_at>=now()-interval '1 minute';
  select count(*) into month_count from public.developer_api_requests r where r.key_id=k.id and r.created_at>=date_trunc('month',now());
  if minute_count>=k.minute_limit or month_count>=k.monthly_limit then return query select null::uuid,null::text,null::uuid,false,'quota_exceeded'::text; return; end if;
  perform 1 from public.developer_projects p where p.id=k.project_id for update;
  if not found then return query select null::uuid,null::text,null::uuid,false,'project_unavailable'::text; return; end if;
  insert into public.developer_api_requests(project_id,key_id,owner_id,endpoint) values(k.project_id,k.id,k.owner_id,'/v1/research/answers') returning id into new_request_id;
  update public.developer_api_keys set last_used_at=now() where id=k.id;
  select * into existing_job from public.tic_research_jobs j where j.project_id=k.project_id and j.idempotency_key=p_idempotency_key;
  if found then
    if existing_job.ticker<>p_ticker or existing_job.question is distinct from p_question or existing_job.context_job_id is distinct from p_context_job_id then return query select null::uuid,null::text,new_request_id,false,'idempotency_conflict'::text;
    else return query select existing_job.id,existing_job.status,new_request_id,true,null::text; end if;
    return;
  end if;
  if p_context_job_id is not null and not exists (
    select 1 from public.tic_research_jobs prior
    where prior.id=p_context_job_id and prior.project_id=k.project_id
      and prior.ticker=p_ticker and prior.status='complete' and prior.result is not null
  ) then
    return query select null::uuid,null::text,new_request_id,false,'invalid_context'::text; return;
  end if;
  select count(*) into hourly_count from public.tic_research_jobs j where j.project_id=k.project_id and j.created_at>=now()-interval '1 hour';
  if hourly_count>=10 then return query select null::uuid,null::text,new_request_id,false,'job_quota_exceeded'::text; return; end if;
  insert into public.tic_research_jobs(project_id,owner_id,key_id,request_id,ticker,idempotency_key,question,context_job_id)
  values(k.project_id,k.owner_id,k.id,new_request_id,p_ticker,p_idempotency_key,p_question,p_context_job_id) returning id into new_job_id;
  return query select new_job_id,'queued'::text,new_request_id,false,null::text;
end $$;
revoke all on function public.enqueue_tic_research_answer(text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.enqueue_tic_research_answer(text,text,text,text,uuid) to service_role;

create or replace function public.claim_tic_research_job()
returns table(id uuid, project_id uuid, owner_id uuid, key_id uuid, request_id uuid, ticker text, attempt_count integer, lease_token uuid)
language plpgsql security definer set search_path = public
as $$
declare picked public.tic_research_jobs%rowtype;
begin
  update public.tic_research_jobs j set status='cancelled', completed_at=now(), lease_token=null, lease_expires_at=null
    where j.question is null and j.status='running' and j.lease_expires_at <= now() and j.cancel_requested_at is not null;
  update public.tic_research_jobs j set status='failed', error_code='attempts_exhausted', completed_at=now(), lease_token=null, lease_expires_at=null
    where j.question is null and j.status='running' and j.lease_expires_at <= now() and j.attempt_count >= j.max_attempts;
  select * into picked from public.tic_research_jobs j
    where j.question is null and j.cancel_requested_at is null and j.attempt_count < j.max_attempts and (
      (j.status in ('queued','retry_wait') and j.next_attempt_at <= now()) or
      (j.status='running' and j.lease_expires_at <= now())
    ) order by j.created_at for update skip locked limit 1;
  if not found then return; end if;
  update public.tic_research_jobs j set status='running', attempt_count=j.attempt_count+1,
    lease_token=gen_random_uuid(), lease_expires_at=now()+interval '55 seconds', started_at=coalesce(j.started_at,now()), error_code=null
    where j.id=picked.id returning * into picked;
  return query select picked.id,picked.project_id,picked.owner_id,picked.key_id,picked.request_id,picked.ticker,picked.attempt_count,picked.lease_token;
end;
$$;

revoke all on function public.claim_tic_research_job() from public,anon,authenticated;
grant execute on function public.claim_tic_research_job() to service_role;

create function public.claim_tic_research_job_v2()
returns table(id uuid, project_id uuid, owner_id uuid, key_id uuid, request_id uuid, ticker text, attempt_count integer, lease_token uuid, question text, context_job_id uuid)
language plpgsql security invoker set search_path = pg_catalog
as $$
declare picked public.tic_research_jobs%rowtype;
begin
  update public.tic_research_jobs j set status='cancelled', completed_at=now(), lease_token=null, lease_expires_at=null
    where j.status='running' and j.lease_expires_at <= now() and j.cancel_requested_at is not null;
  update public.tic_research_jobs j set status='failed', error_code='attempts_exhausted', completed_at=now(), lease_token=null, lease_expires_at=null
    where j.status='running' and j.lease_expires_at <= now() and j.attempt_count >= j.max_attempts;
  select * into picked from public.tic_research_jobs j
    where j.cancel_requested_at is null and j.attempt_count < j.max_attempts and (
      (j.status in ('queued','retry_wait') and j.next_attempt_at <= now()) or
      (j.status='running' and j.lease_expires_at <= now())
    ) order by j.created_at for update skip locked limit 1;
  if not found then return; end if;
  update public.tic_research_jobs j set status='running', attempt_count=j.attempt_count+1,
    lease_token=gen_random_uuid(), lease_expires_at=now()+interval '55 seconds', started_at=coalesce(j.started_at,now()), error_code=null
    where j.id=picked.id returning * into picked;
  return query select picked.id,picked.project_id,picked.owner_id,picked.key_id,picked.request_id,picked.ticker,picked.attempt_count,picked.lease_token,picked.question,picked.context_job_id;
end;
$$;

revoke all on function public.claim_tic_research_job_v2() from public,anon,authenticated;
grant execute on function public.claim_tic_research_job_v2() to service_role;
