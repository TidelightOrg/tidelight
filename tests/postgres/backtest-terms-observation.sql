do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.strategy_contract_term_observations'::regclass) then
    raise exception 'terms observation table must have RLS enabled';
  end if;
  if has_table_privilege('anon', 'public.strategy_contract_term_observations', 'SELECT')
    or has_table_privilege('anon', 'public.strategy_contract_term_observations', 'INSERT')
    or has_table_privilege('anon', 'public.strategy_contract_term_observations', 'UPDATE')
    or has_table_privilege('anon', 'public.strategy_contract_term_observations', 'DELETE')
    or has_table_privilege('anon', 'public.strategy_contract_term_observations', 'TRUNCATE')
    or has_table_privilege('anon', 'public.strategy_contract_term_observations', 'REFERENCES')
    or has_table_privilege('anon', 'public.strategy_contract_term_observations', 'TRIGGER')
    or has_table_privilege('authenticated', 'public.strategy_contract_term_observations', 'SELECT')
    or has_table_privilege('authenticated', 'public.strategy_contract_term_observations', 'INSERT')
    or has_table_privilege('authenticated', 'public.strategy_contract_term_observations', 'UPDATE')
    or has_table_privilege('authenticated', 'public.strategy_contract_term_observations', 'DELETE')
    or has_table_privilege('authenticated', 'public.strategy_contract_term_observations', 'TRUNCATE')
    or has_table_privilege('authenticated', 'public.strategy_contract_term_observations', 'REFERENCES')
    or has_table_privilege('authenticated', 'public.strategy_contract_term_observations', 'TRIGGER') then
    raise exception 'client roles must not access terms observations';
  end if;
  if not (has_table_privilege('service_role', 'public.strategy_contract_term_observations', 'SELECT')
    and has_table_privilege('service_role', 'public.strategy_contract_term_observations', 'INSERT'))
    or has_table_privilege('service_role', 'public.strategy_contract_term_observations', 'UPDATE')
    or has_table_privilege('service_role', 'public.strategy_contract_term_observations', 'DELETE')
    or has_table_privilege('service_role', 'public.strategy_contract_term_observations', 'TRUNCATE')
    or has_table_privilege('service_role', 'public.strategy_contract_term_observations', 'REFERENCES')
    or has_table_privilege('service_role', 'public.strategy_contract_term_observations', 'TRIGGER') then
    raise exception 'service_role must have read/insert access only';
  end if;
  if not has_schema_privilege('service_role', 'public', 'USAGE') then
    raise exception 'service_role must have schema usage for the Data API';
  end if;
end
$$;

set role service_role;
insert into public.strategy_contract_term_observations (
  symbol, capture_date, capture_version, source_provider, contract_endpoint, position_tier_endpoint,
  captured_at, contract_provider_at, contract_received_at, tier_provider_at, tier_received_at,
  contract_specification, position_tiers, contract_fingerprint, position_tier_fingerprint, observation_digest
) values (
  'NVDAUSDT', '2026-12-05', 'bitget-terms-observation-v1', 'Bitget',
  '/api/v2/mix/market/contracts', '/api/v2/mix/market/query-position-lever',
  '2026-12-05T12:45:00Z', '2026-12-05T12:44:57Z', '2026-12-05T12:44:58Z', '2026-12-05T12:44:57Z', '2026-12-05T12:44:58Z',
  '{"symbol":"NVDAUSDT","quoteCoin":"USDT"}',
  '[{"symbol":"NVDAUSDT","level":"1","startUnit":"0","endUnit":"100000","leverage":"20","keepMarginRate":"0.01"}]',
  repeat('a', 64), repeat('b', 64), repeat('c', 64)
);
reset role;

set role service_role;
insert into public.strategy_contract_term_observations (
  symbol, capture_date, capture_version, source_provider, contract_endpoint, position_tier_endpoint,
  captured_at, contract_provider_at, contract_received_at, tier_provider_at, tier_received_at,
  contract_specification, position_tiers, contract_fingerprint, position_tier_fingerprint, observation_digest
) values (
  'NVDAUSDT', '2026-12-05', 'bitget-terms-observation-v1', 'Bitget',
  '/api/v2/mix/market/contracts', '/api/v2/mix/market/query-position-lever',
  '2026-12-05T12:45:00Z', '2026-12-05T12:44:57Z', '2026-12-05T12:44:58Z', '2026-12-05T12:44:57Z', '2026-12-05T12:44:58Z',
  '{"symbol":"NVDAUSDT","quoteCoin":"USD"}',
  '[{"symbol":"NVDAUSDT","level":"1","startUnit":"0","endUnit":"50000","leverage":"10","keepMarginRate":"0.02"}]',
  repeat('d', 64), repeat('e', 64), repeat('f', 64)
)
on conflict (symbol, capture_date, capture_version) do nothing;
reset role;

do $$
begin
  if (select count(*) from public.strategy_contract_term_observations where symbol = 'NVDAUSDT' and capture_date = '2026-12-05') <> 1 then
    raise exception 'service_role insert did not persist the observation';
  end if;
  if (select contract_specification ->> 'quoteCoin' from public.strategy_contract_term_observations where symbol = 'NVDAUSDT' and capture_date = '2026-12-05') <> 'USDT'
    or (select observation_digest from public.strategy_contract_term_observations where symbol = 'NVDAUSDT' and capture_date = '2026-12-05') <> repeat('c', 64) then
    raise exception 'a same-day retry overwrote the first observation';
  end if;
end
$$;
