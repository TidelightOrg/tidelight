begin;

create table public.earnings_filings (
  accession text primary key check (accession ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),
  ticker text not null check (ticker in ('AAPL', 'AMZN', 'MSFT', 'NVDA', 'TSLA')),
  filed_at date not null,
  accepted_at timestamptz not null,
  unique (accession, ticker)
);

create table public.earnings_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  accession text not null,
  ticker text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (accession, ticker) references public.earnings_filings(accession, ticker),
  unique (user_id, accession)
);

create index earnings_alerts_user_created_idx on public.earnings_alerts(user_id, created_at desc);
create index watchlist_item_earnings_symbols_idx on public.watchlist_items(symbol, created_at);

alter table public.earnings_filings enable row level security;
alter table public.earnings_alerts enable row level security;
revoke all on public.earnings_filings, public.earnings_alerts from public, anon, authenticated;
grant select on public.earnings_filings to anon, authenticated;
grant select, update (read_at) on public.earnings_alerts to authenticated;
grant select, insert, update on public.earnings_filings, public.earnings_alerts to service_role;

create policy earnings_filings_public_read on public.earnings_filings for select to anon, authenticated using (true);
create policy earnings_alerts_owner_read on public.earnings_alerts for select to authenticated using ((select auth.uid()) = user_id);
create policy earnings_alerts_owner_update on public.earnings_alerts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.record_earnings_filings(p_reports jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  inserted_alerts integer;
begin
  insert into public.earnings_filings(accession, ticker, filed_at, accepted_at)
  select r.accession, r.ticker, r.filed_at, r.accepted_at
  from jsonb_to_recordset(p_reports) as r(accession text, ticker text, filed_at date, accepted_at timestamptz)
  where r.accepted_at <= now()
  on conflict (accession) do nothing;

  insert into public.earnings_alerts(user_id, accession, ticker)
  select distinct w.user_id, f.accession, f.ticker
  from public.earnings_filings f
  join public.watchlist_items w on w.symbol in (f.ticker, 'R' || f.ticker || 'USDT', f.ticker || 'USDT')
    and w.created_at <= f.accepted_at
  where f.accession in (select value->>'accession' from jsonb_array_elements(p_reports))
    and f.accepted_at >= now() - interval '48 hours'
  on conflict (user_id, accession) do nothing;

  get diagnostics inserted_alerts = row_count;
  return inserted_alerts;
end
$$;

revoke all on function public.record_earnings_filings(jsonb) from public, anon, authenticated;
grant execute on function public.record_earnings_filings(jsonb) to service_role;

commit;
