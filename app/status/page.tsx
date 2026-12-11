import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { getSystemStatus } from "@/lib/tic/system-status";
import { resolveStatusPagePath } from "@/lib/tic/status-links";
import "./status.css";
import { StatusActions } from "./status-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Tidelight status",
  description: "Live status for Tidelight products, developer services, APIs, and package registries.",
};

export default async function StatusPage({ searchParams }: { searchParams: Promise<{ subscription?: string }> }) {
  const [status, requestHeaders, cookieStore, params] = await Promise.all([getSystemStatus(), headers(), cookies(), searchParams]);
  const statusPath = resolveStatusPagePath(requestHeaders.get("host"), "/status");
  const maintenancePath = resolveStatusPagePath(requestHeaders.get("host"), "/status/maintenance");
  const incidentsPath = resolveStatusPagePath(requestHeaders.get("host"), "/status/history");
  const label = status.status === "operational" ? "All monitored services operational" : "A service is experiencing issues";
  const locale = cookieStore.get("tidelight-language")?.value === "zh-CN" ? "zh-CN" : "en-US";
  const checked = new Date(status.checkedAt).toLocaleString(locale, { timeZone: "UTC", timeZoneName: "short" });
  const services = status.groups.flatMap(group => group.services);
  const checkedCount = services.filter(service => service.state !== "monitoring").length;
  const operationalCount = services.filter(service => service.state === "operational").length;
  const degradedCount = services.filter(service => service.state === "degraded").length;
  const monitoringCount = services.length - checkedCount;
  const isChinese = locale === "zh-CN";
  const today = new Date();
  const days = Array.from({ length: 90 }, (_, index) => {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (89 - index)));
    const key = day.toISOString().slice(0, 10);
    const samples = status.history.snapshots.filter(snapshot => snapshot.sampledAt.slice(0, 10) === key);
    const state = samples.some(snapshot => snapshot.overall === "degraded") ? "degraded" : samples.length ? "operational" : "unknown";
    return { key, state, count: samples.length };
  });
  const recordedDays = days.filter(day => day.count > 0);
  const formatHistoryDate = (key: string) => new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${key}T00:00:00.000Z`));
  const historyRange = recordedDays.length
    ? `${formatHistoryDate(recordedDays[0].key)}–${formatHistoryDate(recordedDays[recordedDays.length - 1].key)}`
    : null;
  const historyLabel = !status.history.available
    ? "90-day history is unavailable"
    : recordedDays.length
      ? `Daily status across 90 UTC dates; saved checks appear on ${recordedDays.length} dates${historyRange ? `, from ${historyRange}` : ""}.`
      : "90-day history has no saved checks";
  const serviceChecks = new Map<string, { total: number; operational: number; days: Map<string, { count: number; degraded: boolean }> }>();
  for (const snapshot of status.history.snapshots) {
    const key = snapshot.sampledAt.slice(0, 10);
    for (const [name, state] of Object.entries(snapshot.components ?? {})) {
      if (state !== "operational" && state !== "degraded") continue;
      const metrics = serviceChecks.get(name) ?? { total: 0, operational: 0, days: new Map<string, { count: number; degraded: boolean }>() };
      metrics.total += 1;
      if (state === "operational") metrics.operational += 1;
      const daily = metrics.days.get(key) ?? { count: 0, degraded: false };
      daily.count += 1;
      daily.degraded ||= state === "degraded";
      metrics.days.set(key, daily);
      serviceChecks.set(name, metrics);
    }
  }
  const serviceHistory = (name: string) => {
    const metrics = serviceChecks.get(name);
    return {
      uptime: metrics?.total ? Math.round((metrics.operational / metrics.total) * 1000) / 10 : null,
      days: days.map(day => {
        const daily = metrics?.days.get(day.key);
        return { key: day.key, state: daily?.degraded ? "degraded" : daily?.count ? "operational" : "unknown", count: daily?.count ?? 0 };
      }),
    };
  };
  return <main className="tic-status-page">
    <header className="tic-status-header">
      <a className="tic-status-wordmark" href="https://tidelight.app" aria-label="Tidelight home">tide<span>light</span></a>
      <nav aria-label="Status navigation">
        <Link aria-current="page" href={statusPath}>Status</Link>
        <Link href={maintenancePath}>Maintenance</Link>
        <Link href={resolveStatusPagePath(requestHeaders.get("host"), "/status/history")}>History</Link>
        <a href="https://tidelight.app/contact">Get in touch</a>
      </nav>
      <StatusActions />
    </header>
    {params.subscription ? <p className="tic-status-subscription-result" role="status">{params.subscription === "confirmed" ? "Your email subscription is confirmed." : params.subscription === "unsubscribed" ? "You have been unsubscribed from status email." : "Subscription could not be completed. Please try again."}</p> : null}
    <div className={`tic-status-summary ${status.status}`} role="status">
      <span className="tic-status-summary-icon" aria-hidden="true">{status.status === "operational" ? "✓" : "!"}</span>
      <strong>{label}</strong>
    </div>
    <section className="tic-status-breakdown" aria-label={isChinese ? "当前检查概览" : "Current check breakdown"}>
      <article className="operational"><span>{isChinese ? "正常运行" : "Operational"}</span><strong>{operationalCount}</strong></article>
      <article className="degraded"><span>{isChinese ? "运行异常" : "Degraded"}</span><strong>{degradedCount}</strong></article>
      <article className="monitoring"><span>{isChinese ? "未监控" : "Not monitored"}</span><strong>{monitoringCount}</strong></article>
    </section>
    <section className="tic-status-content" aria-labelledby="status-title">
      <div className="tic-status-page-heading">
        <div><p className="tic-status-eyebrow">TIDELIGHT ECOSYSTEM</p>
          <h1 id="status-title">Service status</h1>
          <p>Availability checks for Tidelight products, research services, and developer packages.</p>
        </div>
        <div className={`tic-status-signal ${status.status}`} aria-label={`${checkedCount} current checks, ${operationalCount} operational, ${degradedCount} degraded, ${monitoringCount} not monitored`}>
          <svg viewBox="0 0 340 120" preserveAspectRatio="none" aria-hidden="true"><path className="tic-status-signal-grid" d="M0 30H340M0 60H340M0 90H340M68 0V120M136 0V120M204 0V120M272 0V120"/><path className="tic-status-signal-wave" d="M0 76c34 0 38-32 70-32s36 45 70 45 35-50 70-50 35 38 68 38 34-24 62-24"/><path className="tic-status-signal-wave-secondary" d="M0 78c38 0 37-9 70-9s38 18 70 18 36-21 70-21 34 13 68 13 37-10 62-10"/><circle cx="209" cy="39" r="4"/></svg>
          <div className="tic-status-signal-caption"><span><i />LIVE CHECKS</span><strong>{checkedCount} <small>monitored</small></strong><em>{monitoringCount ? `${monitoringCount} checks need configuration` : "All checks reporting"}</em></div>
        </div>
      </div>
      <section className="tic-status-history" aria-labelledby="history-title">
        <div className="tic-status-history-heading"><div><p className="tic-status-eyebrow">RECORDED CHECKS</p><h2 id="history-title">90-day status history</h2></div><Link href={incidentsPath}>Incident history ↗</Link></div>
        <div className="tic-status-history-bars" role="img" aria-label={historyLabel}>
          {days.map(day => <span key={day.key} className={day.state} title={day.key + ": " + (day.count ? day.count + " recorded checks, " + day.state : "no recorded checks")} />)}
        </div>
        <div className="tic-status-history-axis" aria-hidden="true"><span>{formatHistoryDate(days[0].key)} UTC</span><span>Today · {formatHistoryDate(days[days.length - 1].key)} UTC</span></div>
        <div className="tic-status-history-legend"><span><i className="operational" />Operational</span><span><i className="degraded" />Degraded</span><span><i className="unknown" />No data</span><span>90-day window</span></div>
        <p>{status.history.available
          ? recordedDays.length
            ? `Saved checks appear on ${recordedDays.length} of 90 dates (${historyRange} UTC). Dates marked “No data” have no saved checks.`
            : "No scheduled checks are saved in this 90-day window yet. The timeline will fill as checks are recorded."
          : "Scheduled history is temporarily unavailable. Live checks above are unaffected."}</p>
      </section>
      <div className="tic-status-groups" aria-label="Tidelight services">
        {status.groups.map(group => {
          const groupState = group.services.some(service => service.state === "degraded") ? "degraded"
            : group.services.every(service => service.state === "monitoring") ? "monitoring" : "operational";
          const stateLabel = groupState === "monitoring" ? "Not monitored" : groupState === "degraded" ? "Degraded" : "Operational";
          return <details className="tic-status-group" key={group.name} open={group.name === "Websites"}>
            <summary>
              <span className="tic-status-group-title"><span className="tic-status-chevron" aria-hidden="true">›</span>{group.name}</span>
              <span className={`tic-status-state ${groupState}`}><i aria-hidden="true" />{stateLabel}</span>
            </summary>
            <div className="tic-status-group-services">
              {group.services.map(service => <div className="tic-status-service" key={service.name}>
                <div className="tic-status-service-current">
                  <div className="tic-status-service-name">
                    {service.href ? <a href={service.href}>{service.name}<span aria-hidden="true"> ↗</span></a> : <span>{service.name}</span>}
                    <small>{service.detail}</small>
                  </div>
                  <span className={`tic-status-state ${service.state}`}><i aria-hidden="true" />{service.state === "monitoring" ? "Not monitored" : service.state === "operational" ? "Operational" : "Degraded"}</span>
                </div>
                {service.state !== "monitoring" && status.history.available ? (() => {
                  const history = serviceHistory(service.name);
                  return <div className="tic-status-service-history">
                    <div className="tic-status-service-history-meta"><span>90-day history</span><strong>{history.uptime === null ? "No recorded checks" : `${history.uptime}% recorded uptime`}</strong></div>
                    <div className="tic-status-history-bars tic-status-service-history-bars" role="img" aria-label="Daily service status over the past 90 days">
                      {history.days.map(day => <span key={day.key} className={day.state} title={`${day.key}: ${day.count ? `${day.count} recorded checks, ${day.state}` : "no recorded checks"}`} />)}
                    </div>
                  </div>;
                })() : null}
              </div>)}
            </div>
          </details>;
        })}
      </div>
      <p className="tic-status-updated">Checked {checked}. <a href="/health">Health data ↗</a></p>
      <aside className="tic-status-history-note">
        <strong>What these checks cover</strong>
        <p>Site, API, registry, and database checks run as this page loads. Background workers report their latest authenticated execution result; missing or stale worker responses appear as degraded.</p>
      </aside>
    </section>
    <footer className="tic-status-footer"><span>One status page for the Tidelight ecosystem</span><a href="https://tidelight.app/developers">Developer platform ↗</a></footer>
  </main>;
}
