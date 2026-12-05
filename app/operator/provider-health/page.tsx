import Link from "next/link";
import AgentKeyAccountCheck from "@/app/ui/agentkey-account-check";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerUser } from "@/lib/supabase/auth-user";
import { isTidelightOperator } from "@/lib/auth/operator-access";
import { readResearchQueueHealth } from "@/lib/tic/research-queue-health";
import { groupCronRunEvents, type CronRunEventRecord } from "@/lib/cron-run-history";

export const dynamic = "force-dynamic";
export const metadata = { title: "Provider health | Tidelight operations" };

type ProviderHealthRow = {
  provider: string;
  model: string;
  outcome: string;
  attempt_count: number;
  average_duration_ms: number;
  p95_duration_ms: number;
  latest_at: string;
};

const outcomeLabels: Record<string, string> = {
  success: "Successful response",
  http_error: "HTTP error",
  invalid_response: "Invalid response",
  timeout: "Timeout",
  network_error: "Network error",
};

function percent(value: number, total: number) {
  return total ? `${Math.round(value / total * 100)}%` : "—";
}

function seconds(ms: number | null) {
  return ms === null ? "—" : `${(ms / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} s`;
}

function utcTime(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Time unavailable";
  return `${new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }).format(new Date(value))} UTC`;
}

const cronJobLabels: Record<CronRunEventRecord["job_name"], string> = {
  "strategy-terms-capture": "Bitget contract terms",
  "watchlist-earnings": "Watchlist earnings check",
  "community-media-retention": "Community media cleanup",
};

const cronMetricLabels: Record<string, string> = {
  companies_checked: "Companies checked",
  failed_symbols: "Symbols that failed",
  files_removed: "Files removed",
  new_alerts: "New alerts",
  symbols_observed: "Symbols captured",
  supported_symbols: "Supported symbols",
  unavailable_companies: "Unavailable companies",
  verified_filings: "Verified filings",
};

const cronFailureLabels: Record<string, string> = {
  provider_incomplete: "Some provider data was unavailable",
  database_unavailable: "Storage was unavailable",
  storage_unavailable: "File storage was unavailable",
  internal_failure: "The worker did not complete",
};

export default async function ProviderHealthPage() {
  const user = await getServerUser();
  if (!user || !isTidelightOperator(user)) redirect("/overview");

  const [queue, providerHealth, cronHistory] = await Promise.all([
    readResearchQueueHealth(),
    Promise.resolve().then(() => createAdminClient().rpc("get_research_provider_health", { p_days: 30 }))
      .catch(() => ({ data: null, error: true })),
    Promise.resolve().then(() => createAdminClient().from("cron_run_events")
      .select("job_name,run_id,event_type,recorded_at,duration_ms,metrics,failure_code")
      .order("recorded_at", { ascending: false })
      .limit(60))
      .catch(() => ({ data: null, error: true })),
  ]);
  const { data, error } = providerHealth;
  const rows = (error ? [] : (data ?? [])) as ProviderHealthRow[];
  const cronError = Boolean(cronHistory.error || !cronHistory.data);
  const cronRuns = groupCronRunEvents((cronError ? [] : cronHistory.data) as CronRunEventRecord[]).slice(0, 20);
  const total = rows.reduce((sum, row) => sum + Number(row.attempt_count || 0), 0);
  const successes = rows.filter(row => row.outcome === "success").reduce((sum, row) => sum + Number(row.attempt_count || 0), 0);
  const providers = [...new Set(rows.map(row => row.provider))];

  return <main className="content-wrap inner-page">
    <section className="page-heading compact-heading">
      <div><div className="eyebrow"><span className="eyebrow-line" /> PRIVATE OPERATIONS</div><h1>Provider <span>health.</span></h1><p>Aggregate AI synthesis reliability from the last 30 days. No user, research question, or generated content is included.</p></div>
      <Link className="primary-link" href="/operator">← Operator console</Link>
    </section>
    <section className="settings-card" aria-labelledby="research-queue-heading" style={{ marginTop: 18 }}>
      <h2 id="research-queue-heading">Developer research queue</h2>
      {queue ? <>
        <dl className="settings-layout research-queue-metrics">
          <div><dt>Ready</dt><dd>{queue.ready}</dd></div>
          <div><dt>Running</dt><dd>{queue.running}</dd></div>
          <div><dt>Delayed retries</dt><dd>{queue.delayed}</dd></div>
          <div><dt>Oldest ready job age</dt><dd>{seconds(queue.oldestReadyAgeMs)}</dd></div>
          <div><dt>Queue wait to first start (p95)</dt><dd>{seconds(queue.queueP95Ms)}</dd></div>
          <div><dt>Time from submission to completion (p95)</dt><dd>{seconds(queue.completionP95Ms)}</dd></div>
        </dl>
        <p className="settings-footnote">Latency sample: {queue.sample} successful jobs in the last 24 hours, up to the latest 200.</p>
      </> : <p role="status">Research queue measurements are temporarily unavailable.</p>}
    </section>
    <section className="settings-card" aria-labelledby="cron-run-history-heading" style={{ marginTop: 18 }}>
      <div className="eyebrow small-eyebrow">SCHEDULED WORKERS · LATEST 20 RUNS</div>
      <h2 id="cron-run-history-heading">Scheduled worker history</h2>
      <p>Count-only receipts from scheduled workers. A started run without a finish receipt is shown as incomplete.</p>
      {cronError ? <div className="settings-empty"><p>Worker history is temporarily unavailable. Confirm the run history migration and database connection.</p></div>
        : cronRuns.length ? <div className="coverage-table provider-health-table cron-run-history-table" role="table" aria-label="Scheduled worker run history" tabIndex={0}>
          <div className="coverage-table-head provider-health-table-head cron-run-history-head" role="row"><span role="columnheader">Worker</span><span role="columnheader">Result</span><span role="columnheader">Started (UTC)</span><span role="columnheader">Duration</span></div>
          {cronRuns.map(run => {
            const resultLabel = run.outcome === "completed" ? "Completed" : run.outcome === "failed" ? "Failed" : "No finish receipt";
            const metrics = Object.entries(run.metrics).map(([key, value]) => `${cronMetricLabels[key] ?? key}: ${value.toLocaleString()}`);
            return <div className="coverage-row provider-health-row cron-run-history-row" role="row" key={`${run.jobName}-${run.runId}`}>
              <span role="cell"><strong>{cronJobLabels[run.jobName]}</strong><small>Run {run.runId.slice(0, 8)}</small>{metrics.length ? <small>{metrics.join(" · ")}</small> : null}</span>
              <span role="cell"><span className={`cron-run-outcome cron-run-outcome-${run.outcome}`}>{resultLabel}</span>{run.failureCode ? <small>{cronFailureLabels[run.failureCode]}</small> : null}</span>
              <span role="cell">{utcTime(run.startedAt)}{run.finishedAt ? <small>Finished {utcTime(run.finishedAt)}</small> : null}</span>
              <span role="cell">{run.durationMs === null ? "—" : `${run.durationMs.toLocaleString()} ms`}</span>
            </div>;
          })}
        </div> : <div className="settings-empty"><p>No scheduled worker receipts yet. A run appears here after the next scheduled invocation.</p></div>}
    </section>
    <AgentKeyAccountCheck />
    {error ? <div className="action-error" role="status">Provider health data is not available. Confirm the latest Supabase migration has been applied.</div> : null}
    <section className="settings-layout" aria-label="Provider health summary">
      <article className="settings-card"><div className="eyebrow small-eyebrow">RECORDED ATTEMPTS · 30 DAYS</div><h2>{total.toLocaleString()}</h2><p>New measurements start when the application update is deployed.</p></article>
      <article className="settings-card"><div className="eyebrow small-eyebrow">VALID RESPONSES</div><h2>{percent(successes, total)}</h2><p>{successes.toLocaleString()} of {total.toLocaleString()} recorded provider attempts.</p></article>
      <article className="settings-card"><div className="eyebrow small-eyebrow">PROVIDERS OBSERVED</div><h2>{providers.length}</h2><p>{providers.length ? providers.join(" · ") : "No provider attempts recorded yet."}</p></article>
    </section>
    <section className="settings-card" style={{ marginTop: 18 }}>
      <div className="eyebrow small-eyebrow">OUTCOME BREAKDOWN</div>
      <h2>Response reliability</h2>
      {rows.length ? <div className="coverage-table provider-health-table" role="table" aria-label="Provider attempt breakdown">
        <div className="coverage-table-head provider-health-table-head" role="row"><span role="columnheader">Provider / model</span><span role="columnheader">Outcome</span><span role="columnheader">Attempts</span><span role="columnheader">Avg latency</span><span role="columnheader">p95</span></div>
        {rows.map((row, index) => <div className="coverage-row provider-health-row" role="row" key={`${row.provider}-${row.model}-${row.outcome}-${index}`}>
          <span role="cell"><strong>{row.provider}</strong><small>{row.model}</small></span>
          <span role="cell">{outcomeLabels[row.outcome] ?? row.outcome}</span>
          <span role="cell">{Number(row.attempt_count).toLocaleString()}</span>
          <span role="cell">{Math.round(Number(row.average_duration_ms)).toLocaleString()} ms</span>
          <span role="cell">{Number(row.p95_duration_ms).toLocaleString()} ms</span>
        </div>)}
      </div> : <div className="settings-empty"><p>{error ? "The aggregate query could not be completed." : "No provider attempts have been recorded during this period."}</p></div>}
      {rows.length ? <p className="settings-footnote">Latest event: {new Date(Math.max(...rows.map(row => Date.parse(row.latest_at) || 0))).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC · Attempts are not independent research runs; retries count separately.</p> : null}
    </section>
  </main>;
}
