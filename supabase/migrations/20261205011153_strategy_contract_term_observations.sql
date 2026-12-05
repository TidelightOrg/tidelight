begin;

create table public.strategy_contract_term_observations (
  symbol text not null check (symbol ~ '^[A-Z0-9]{1,16}USDT$'),
  capture_date date not null,
  capture_version text not null check (capture_version = 'bitget-terms-observation-v1'),
  source_provider text not null check (source_provider = 'Bitget'),
  contract_endpoint text not null check (contract_endpoint = '/api/v2/mix/market/contracts'),
  position_tier_endpoint text not null check (position_tier_endpoint = '/api/v2/mix/market/query-position-lever'),
  captured_at timestamptz not null,
  contract_provider_at timestamptz not null,
  contract_received_at timestamptz not null,
  tier_provider_at timestamptz not null,
  tier_received_at timestamptz not null,
  contract_specification jsonb not null check (jsonb_typeof(contract_specification) = 'object'),
  position_tiers jsonb not null check (jsonb_typeof(position_tiers) = 'array' and jsonb_array_length(position_tiers) > 0),
  contract_fingerprint text not null check (contract_fingerprint ~ '^[0-9a-f]{64}$'),
  position_tier_fingerprint text not null check (position_tier_fingerprint ~ '^[0-9a-f]{64}$'),
  observation_digest text not null check (observation_digest ~ '^[0-9a-f]{64}$'),
  primary key (symbol, capture_date, capture_version),
  check (capture_date = (captured_at at time zone 'UTC')::date),
  check (contract_received_at <= captured_at and tier_received_at <= captured_at),
  check (contract_provider_at <= contract_received_at + interval '5 seconds'),
  check (tier_provider_at <= tier_received_at + interval '5 seconds')
);

alter table public.strategy_contract_term_observations enable row level security;
revoke all on public.strategy_contract_term_observations from public, anon, authenticated, service_role;
grant usage on schema public to service_role;
grant select, insert on public.strategy_contract_term_observations to service_role;

comment on table public.strategy_contract_term_observations is
  'Private, append-only daily observations of Bitget public contract and position-tier settings. Observed timestamps are not effective timestamps and must not be treated as historical terms.';

commit;
