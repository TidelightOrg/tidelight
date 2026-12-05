begin;
do $$
begin
  if to_regclass('public.earnings_alerts_accession_ticker_idx') is null then
    raise exception 'earnings-alert foreign key index is missing';
  end if;
  if pg_get_indexdef('public.earnings_alerts_accession_ticker_idx'::regclass) not like '%(accession, ticker)%' then
    raise exception 'earnings-alert foreign key index does not cover accession and ticker in order';
  end if;
end
$$;

insert into auth.users(id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003');

insert into public.watchlist_items(user_id,symbol,company_name,created_at) values
  ('10000000-0000-4000-8000-000000000001','NVDA','NVIDIA',now() - interval '2 days'),
  ('10000000-0000-4000-8000-000000000001','RNVDAUSDT','NVIDIA',now() - interval '2 days'),
  ('10000000-0000-4000-8000-000000000002','AAPL','Apple',now() - interval '2 days'),
  ('10000000-0000-4000-8000-000000000003','NVDA','NVIDIA',now());

set local role service_role;
do $$
declare
  reports jsonb := jsonb_build_array(
    jsonb_build_object('accession','0001045810-26-000901','ticker','NVDA','filed_at',current_date,'accepted_at',now() - interval '1 hour'),
    jsonb_build_object('accession','0001045810-26-000902','ticker','NVDA','filed_at',current_date - 90,'accepted_at',now() - interval '90 days')
  );
begin
  if public.record_earnings_filings(reports) <> 1 then raise exception 'expected exactly one alert'; end if;
  if public.record_earnings_filings(reports) <> 0 then raise exception 'duplicate alert'; end if;
  if (select count(*) from public.earnings_filings) <> 2 then raise exception 'historical filing not stored'; end if;
end
$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$
begin
  if exists (select 1 from public.earnings_alerts) then raise exception 'wrong owner can read alert'; end if;
  if has_function_privilege(current_user,'public.record_earnings_filings(jsonb)','EXECUTE') then raise exception 'unexpected worker privilege'; end if;
end
$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
update public.earnings_alerts set read_at=now();
do $$
begin
  if not exists (select 1 from public.earnings_alerts where read_at is not null) then raise exception 'owner cannot mark read'; end if;
end
$$;
rollback;
