begin;

create index earnings_alerts_accession_ticker_idx
  on public.earnings_alerts (accession, ticker);

commit;
