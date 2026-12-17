"use client";

import { useEffect, useRef } from "react";
import { labelVenueSessionSources } from "@/lib/venue-market-sessions";
import { reasonText, sessionLabel, type ResearchSnapshot } from "./research-instrument-context";
import styles from "./market-session-indicator.module.css";

function clock(at: string, zone: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
    hourCycle: "h23", timeZone: zone, timeZoneName: "short",
  }).format(new Date(at));
}

export default function MarketSessionIndicator({ snapshot, onInspect }: { snapshot: ResearchSnapshot; onInspect: () => void }) {
  const shell = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const { context, issuerLoading, enabled, evaluationTime, expectedUnderlyingTicker, catalogLoad } = snapshot;
  const pending = enabled && (catalogLoad === "loading" || issuerLoading);
  const ready = enabled && !pending && evaluationTime;
  const exchange = context.provenance.issuer.exchange;
  const venue = context.venueId && exchange ? exchange : "Stock exchange";
  const title = ready ? `${venue} · ${sessionLabel(context.status)}` : pending ? "Checking the exchange…" : "Check exchange hours";
  const calendar = context.provenance.calendar;
  const sources = labelVenueSessionSources(calendar?.sourceUrls ?? []);

  function close() {
    if (!shell.current) return;
    shell.current.open = false;
    summary.current?.focus();
  }

  useEffect(() => {
    const current = shell.current;
    const outside = (event: Event) => {
      if (window.matchMedia?.("(max-width: 780px)").matches) return;
      if (current?.open && event.target instanceof window.Node && !current.contains(event.target)) current.open = false;
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);

  return <details ref={shell} className={styles.shell} onKeyDown={event => {
    if (event.key === "Escape" && shell.current?.open) {
      event.preventDefault();
      close();
    }
  }}>
    <summary ref={summary} className={styles.summary} onClick={onInspect}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2" strokeLinecap="round"/>
      </svg>
      <span className={styles.summaryCopy} aria-live="polite">
        <b>{title}</b>
        <small>{ready ? `As of ${clock(ready, "America/New_York")}` : expectedUnderlyingTicker ? `${expectedUnderlyingTicker} · underlying stock` : "Underlying stock"}</small>
      </span>
      <span className={styles.chevron} aria-hidden="true">⌄</span>
    </summary>
    <section className={styles.popover} aria-label="Underlying stock exchange calendar">
      <div className={styles.heading}>
        <h3>{context.venueId ? `${venue} · ${context.venueId}` : "Underlying stock"}</h3>
        <button className={styles.close} type="button" aria-label="Close exchange hours" onClick={close}>×</button>
      </div>
      {ready ? <>
        <p className={styles.status}>{context.status === "unknown" ? reasonText(context.reason) : context.session?.label ?? "Closed by schedule"}</p>
        <time dateTime={ready}>{clock(ready, "America/New_York")}<br/>{clock(ready, "UTC")}</time>
        <p>Scheduled hours only. This does not show live halts or whether the Bitget token can trade.</p>
        {calendar && <p>Calendar: <span>{calendar.effectiveFrom}</span> to <span>{calendar.effectiveThrough}</span></p>}
        {sources.length > 0 && <div className={styles.links}>
          {sources.map(source => <a href={source.url} target="_blank" rel="noreferrer" aria-label={source.accessibleName} key={source.id}>{source.label} ↗</a>)}
        </div>}
        <p>See Company for the issuer and listing records.</p>
      </> : <p role="status">Checking the listing and SEC issuer record…</p>}
    </section>
  </details>;
}
