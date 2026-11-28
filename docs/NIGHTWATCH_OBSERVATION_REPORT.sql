-- Read-only, aggregate-only reconciliation for NIGHTWATCH_OBSERVATION_PROTOCOL.md.
-- This template is fail-closed: configure the private window, cohort, and allowed
-- provider/model pairs before use. It returns one JSON row and no owner IDs,
-- schedule IDs, symbols, prices, balances, or individual run records.
WITH
params AS (
  SELECT
    NULL::timestamptz AS window_start, -- replace with the preregistered UTC start
    statement_timestamp() AS window_end,
    '2026-11-27T11:07:00Z'::timestamptz AS provenance_live_at
),
cohort(schedule_id, revision, symbol, playbook_key) AS (
  -- Add only the private, preregistered schedule cohort. Keep real IDs out of Git.
  SELECT NULL::uuid, NULL::integer, NULL::text, NULL::text WHERE false
),
allowed_provider_models(provider_name, model_name) AS (
  -- Add the provider/model pairs frozen in the private preregistration.
  SELECT NULL::text, NULL::text WHERE false
),
attempts AS (
  SELECT
    e.id,
    e.user_id,
    e.schedule_id,
    e.schedule_revision,
    e.scheduled_for,
    e.config,
    e.status,
    e.attempts,
    e.run_id,
    e.outcome,
    e.error_code,
    e.created_at,
    e.finished_at,
    CASE
      WHEN e.config->>'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN (e.config->>'id')::uuid
      ELSE NULL
    END AS captured_schedule_id,
    p.window_start,
    p.window_end,
    p.provenance_live_at
  FROM public.nightwatch_schedule_executions AS e
  CROSS JOIN params AS p
  WHERE p.window_start IS NOT NULL
    AND p.window_start >= p.provenance_live_at
    AND p.window_start < p.window_end
    AND e.created_at >= p.window_start
    AND e.created_at < p.window_end
),
cohort_attempts AS (
  SELECT e.*
  FROM attempts AS e
  WHERE EXISTS (
    SELECT 1
    FROM cohort AS c
    WHERE c.schedule_id = COALESCE(e.schedule_id, e.captured_schedule_id)
      AND c.revision = e.schedule_revision
  )
),
linked AS (
  SELECT
    e.*,
    c.schedule_id AS cohort_schedule_id,
    c.symbol AS cohort_symbol,
    c.playbook_key AS cohort_playbook_key,
    r.id AS linked_run_id,
    r.user_id AS run_user_id,
    r.account_id AS run_account_id,
    a.user_id AS account_user_id,
    r.symbol AS run_symbol,
    r.signal AS run_signal,
    r.outcome AS run_outcome,
    r.as_of AS run_as_of,
    r.snapshot AS run_snapshot,
    r.snapshot #>> '{agent,analysisProvider,name}' AS provider_name,
    r.snapshot #>> '{agent,analysisProvider,model}' AS model_name
  FROM cohort_attempts AS e
  LEFT JOIN cohort AS c
    ON c.schedule_id = COALESCE(e.schedule_id, e.captured_schedule_id)
   AND c.revision = e.schedule_revision
  LEFT JOIN public.nightwatch_runs AS r ON r.id = e.run_id
  LEFT JOIN public.nightwatch_accounts AS a ON a.id = r.account_id
),
checks AS (
  SELECT
    l.*,
    l.cohort_schedule_id IS NOT NULL AS in_preregistered_cohort,
    l.linked_run_id IS NOT NULL AS has_run,
    l.run_user_id = l.user_id
      AND l.account_user_id = l.user_id AS owner_matches,
    l.cohort_schedule_id IS NOT NULL
      AND l.config->>'symbol' = l.cohort_symbol
      AND l.config->>'playbook_key' = l.cohort_playbook_key AS preregistered_config_matches,
    l.config->>'id' = l.captured_schedule_id::text
      AND l.config->>'revision' = l.schedule_revision::text
      AND l.config->>'enabled' = 'true'
      AND l.config->>'symbol' = l.run_symbol
      AND l.config->>'playbook_key' = l.run_snapshot #>> '{playbook,key}'
      AND l.config->>'research_run_id' IS NOT DISTINCT FROM l.run_snapshot->>'researchRunId'
      AS config_matches,
    l.run_snapshot->>'trigger' = 'custom_schedule'
      AND l.run_snapshot->>'scheduleExecutionId' = l.id::text
      AND l.run_snapshot->>'scheduledFor' = (to_jsonb(l.scheduled_for) #>> '{}')
      AND l.run_snapshot->>'provider' = 'Bitget public Spot candles'
      AND l.run_snapshot->>'interval' = '4H'
      AND CASE
        WHEN l.run_snapshot->>'closedCandleEnd' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$'
          THEN (l.run_snapshot->>'closedCandleEnd')::timestamptz = l.run_as_of
        ELSE false
      END
      AS snapshot_matches,
    l.finished_at IS NOT NULL
      AND l.run_as_of >= l.finished_at - interval '6 hours'
      AND l.run_as_of <= l.finished_at + interval '1 minute'
      AS market_is_fresh,
    l.run_snapshot #>> '{agent,version}' = 'nightwatch-agent-v1'
      AND l.run_snapshot #>> '{agent,action}' IN ('buy','sell','hold')
      AND l.run_snapshot #>> '{agent,signal}' IN ('buy','sell','hold')
      AND CASE
        WHEN jsonb_typeof(l.run_snapshot #> '{agent,confidence}') = 'number'
          THEN (l.run_snapshot #>> '{agent,confidence}')::numeric BETWEEN 0 AND 1
        ELSE false
      END
      AND CASE
        WHEN jsonb_typeof(l.run_snapshot #> '{agent,confidence}') = 'number'
          THEN l.run_snapshot #>> '{agent,signal}' = CASE
            WHEN (l.run_snapshot #>> '{agent,confidence}')::numeric >= 0.66
              THEN l.run_snapshot #>> '{agent,action}'
            ELSE 'hold'
          END
        ELSE false
      END
      AND char_length(btrim(COALESCE(l.run_snapshot #>> '{agent,rationale}', ''))) BETWEEN 12 AND 500
      AS agent_result_valid,
    EXISTS (
      SELECT 1
      FROM allowed_provider_models AS ap
      WHERE ap.provider_name = l.provider_name
        AND ap.model_name = l.model_name
    ) AS provider_model_allowed,
    l.run_outcome IN ('executed','no_action','rejected')
      AND l.run_outcome = l.outcome AS outcome_matches
  FROM linked AS l
),
classified AS (
  SELECT
    c.*,
    CASE
      WHEN c.status <> 'complete' THEN 'execution_' || c.status
      WHEN c.run_id IS NULL THEN 'completed_without_run_id'
      WHEN NOT c.has_run THEN 'linked_run_missing'
      WHEN c.owner_matches IS NOT TRUE THEN 'owner_mismatch'
      WHEN c.in_preregistered_cohort IS NOT TRUE THEN 'not_in_preregistered_cohort'
      WHEN c.preregistered_config_matches IS NOT TRUE THEN 'preregistered_config_mismatch'
      WHEN c.config_matches IS NOT TRUE THEN 'captured_config_mismatch'
      WHEN c.snapshot_matches IS NOT TRUE THEN 'market_or_schedule_snapshot_mismatch'
      WHEN c.market_is_fresh IS NOT TRUE THEN 'stale_or_invalid_market_time'
      WHEN c.agent_result_valid IS NOT TRUE THEN 'agent_result_missing_or_invalid'
      WHEN c.provider_model_allowed IS NOT TRUE THEN 'provider_model_not_allowlisted'
      WHEN c.outcome_matches IS NOT TRUE THEN 'outcome_mismatch'
      WHEN count(*) OVER (PARTITION BY c.run_id) > 1 THEN 'duplicate_run_link'
      ELSE NULL
    END AS exclusion_reason
  FROM checks AS c
),
eligible_runs AS (
  SELECT DISTINCT ON (run_id)
    run_id,
    user_id,
    run_outcome,
    provider_name,
    model_name
  FROM classified
  WHERE exclusion_reason IS NULL
  ORDER BY run_id, finished_at, id
),
attempt_statuses AS (
  SELECT status, count(*) AS total
  FROM cohort_attempts
  GROUP BY status
),
exclusions AS (
  SELECT exclusion_reason, count(*) AS total
  FROM classified
  WHERE exclusion_reason IS NOT NULL
  GROUP BY exclusion_reason
),
eligible_outcomes AS (
  SELECT run_outcome, count(*) AS total
  FROM eligible_runs
  GROUP BY run_outcome
),
eligible_provider_models AS (
  SELECT provider_name, model_name, run_outcome, count(*) AS total
  FROM eligible_runs
  GROUP BY provider_name, model_name, run_outcome
),
orders_by_run AS (
  SELECT
    o.run_id,
    count(*) AS order_count,
    count(*) FILTER (WHERE o.user_id = r.user_id) AS same_owner_order_count,
    bool_and(o.paper_only) AS all_orders_paper_only
  FROM public.nightwatch_orders AS o
  JOIN (SELECT DISTINCT run_id, user_id FROM classified WHERE run_id IS NOT NULL) AS r
    ON r.run_id = o.run_id
  GROUP BY o.run_id, r.user_id
),
eligible_order_checks AS (
  SELECT
    e.run_id,
    e.user_id,
    e.run_outcome,
    COALESCE(o.order_count, 0) AS order_count,
    COALESCE(o.same_owner_order_count, 0) AS same_owner_order_count,
    COALESCE(o.all_orders_paper_only, false) AS all_orders_paper_only
  FROM eligible_runs AS e
  LEFT JOIN orders_by_run AS o ON o.run_id = e.run_id
),
duplicate_links AS (
  SELECT count(*) AS total
  FROM (
    SELECT run_id
    FROM classified
    WHERE run_id IS NOT NULL
    GROUP BY run_id
    HAVING count(*) > 1
  ) AS d
)
SELECT jsonb_build_object(
  'window_start', (SELECT window_start FROM params),
  'window_end', (SELECT window_end FROM params),
  'window_configured', (
    SELECT window_start IS NOT NULL
      AND window_start >= provenance_live_at
      AND window_start < window_end
      AND EXISTS (SELECT 1 FROM cohort)
      AND EXISTS (SELECT 1 FROM allowed_provider_models)
    FROM params
  ),
  'scheduled_attempts', (SELECT count(*) FROM cohort_attempts),
  'attempts_by_status', COALESCE((
    SELECT jsonb_object_agg(status, total) FROM attempt_statuses
  ), '{}'::jsonb),
  'eligible_unique_decisions', (SELECT count(*) FROM eligible_runs),
  'eligible_by_outcome', COALESCE((
    SELECT jsonb_object_agg(run_outcome, total) FROM eligible_outcomes
  ), '{}'::jsonb),
  'eligible_by_provider_model_outcome', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'provider', provider_name,
      'model', model_name,
      'outcome', run_outcome,
      'count', total
    ) ORDER BY provider_name, model_name, run_outcome)
    FROM eligible_provider_models
  ), '[]'::jsonb),
  'excluded_attempts_by_reason', COALESCE((
    SELECT jsonb_object_agg(exclusion_reason, total) FROM exclusions
  ), '{}'::jsonb),
  'duplicate_run_links', (SELECT total FROM duplicate_links),
  'paper_order_reconciliation', jsonb_build_object(
    'executed_runs_missing_or_with_multiple_orders', (
      SELECT count(*) FROM eligible_order_checks
      WHERE run_outcome = 'executed'
        AND (order_count <> 1 OR same_owner_order_count <> 1 OR NOT all_orders_paper_only)
    ),
    'nonexecuted_runs_with_orders', (
      SELECT count(*) FROM eligible_order_checks
      WHERE run_outcome IN ('no_action','rejected') AND order_count <> 0
    ),
    'eligible_runs_with_nonpaper_orders', (
      SELECT count(*) FROM eligible_order_checks
      WHERE order_count > 0 AND NOT all_orders_paper_only
    ),
    'runs_with_cross_owner_orders', (
      SELECT count(*) FROM eligible_order_checks
      WHERE order_count <> same_owner_order_count
    )
  )
) AS nightwatch_observation_report;
