"use client";

import { useEffect, useMemo, useState } from "react";
import type { CompanyResearch } from "@/lib/sec-fundamentals";
import { labelVenueSessionSources } from "@/lib/venue-market-sessions";
import { selectResearchSessionEvaluationTime } from "@/lib/research-instrument-session";
import type { BitgetInstrumentCatalog } from "@/lib/bitget-instrument-catalog";
import { spotVenueSnapshot } from "@/lib/reality-session-view";
import styles from "./research-instrument-context.module.css";

type Props = {
  symbol: string;
  expectedUnderlyingTicker: string | null;
  issuer: CompanyResearch | null;
  issuerFreshness: "current" | "cached" | "stale" | null;
  issuerLoading: boolean;
  issuerResponseReceivedAt: string | null;
};

function dateTime(value: string | null | undefined): string {
  if (!value || !Number.isFinite(Date.parse(value))) return "Unavailable";
  return new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
}

export function reasonText(reason: string | null): string {
  switch (reason) {
    case "catalog-unavailable": return "The current Bitget discovery feed is unavailable or empty.";
    case "catalog-not-current": return "The Bitget discovery feed is partial, stale, or otherwise not current.";
    case "instrument-unavailable": return "No unique, current Bitget instrument and underlying record could be confirmed.";
    case "instrument-provider-unverified": return "The discovered instrument is not verified as a Bitget listing.";
    case "instrument-type-unverified": return "This discovered product is not verified as a Bitget Reality token.";
    case "underlying-identity-unverified": return "Bitget discovery did not provide a verified underlying identifier.";
    case "underlying-identity-mismatch": return "The discovered underlying ticker does not match the asset details.";
    case "underlying-not-equity": return "This discovery record describes an ETF or another non-equity underlying.";
    case "issuer-unavailable": return "Current SEC issuer and exchange evidence is unavailable.";
    case "issuer-stale": return "SEC issuer evidence is stale.";
    case "issuer-record-missing": return "The SEC ticker index returned no matching issuer record.";
    case "issuer-record-ambiguous": return "The SEC ticker index did not return exactly one issuer record.";
    case "issuer-identity-mismatch": return "The SEC ticker, issuer, CIK, or source URL did not match the discovered underlying.";
    case "issuer-venue-ambiguous": return "The SEC submissions record listed multiple exchanges, so no venue was selected.";
    case "issuer-venue-unverified": return "The SEC-reported exchange name has no verified venue mapping.";
    case "outside-effective-dates": return "No verified venue schedule covers this date.";
    case "hours-unverified": return "Session hours are not verified for this venue and date.";
    case "unsupported-venue": return "The mapped venue is not supported by a verified session calendar.";
    default: return "The underlying cash-equity session is unknown.";
  }
}

export function sessionLabel(status: string): string {
  if (status === "open") return "Open by schedule";
  if (status === "closed") return "Closed by schedule";
  if (status === "maintenance") return "Scheduled pause";
  return "Unknown";
}

type Discovery = {
  symbol: string;
  catalog: BitgetInstrumentCatalog | null;
  receivedAt: string;
};

export function useResearchSessionSnapshot({ symbol, enabled, expectedUnderlyingTicker, issuer, issuerFreshness, issuerLoading, issuerResponseReceivedAt }: Props & { enabled: boolean }) {
  const [discovery, setDiscovery] = useState<Discovery | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetch("/api/market/instrument-catalog", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Discovery unavailable");
        const catalog = await response.json() as BitgetInstrumentCatalog;
        if (!controller.signal.aborted) setDiscovery({ symbol, catalog, receivedAt: new Date().toISOString() });
      })
      .catch(() => {
        if (!controller.signal.aborted) setDiscovery({ symbol, catalog: null, receivedAt: new Date().toISOString() });
      });
    return () => controller.abort();
  }, [enabled, symbol]);

  const current = discovery?.symbol === symbol && enabled ? discovery : null;
  const catalog = current?.catalog ?? null;
  const catalogLoad = !current ? "loading" : catalog ? "loaded" : "unavailable";
  const evaluationTime = current && issuerResponseReceivedAt
    ? selectResearchSessionEvaluationTime(current.receivedAt, issuerResponseReceivedAt) : null;
  const { instrument, underlying: evaluatedUnderlying, context } = useMemo(() => spotVenueSnapshot({
    symbol, catalog, expectedUnderlyingTicker, issuer, issuerFreshness,
    at: new Date(evaluationTime ?? NaN),
  }), [symbol, catalog, expectedUnderlyingTicker, issuer, issuerFreshness, evaluationTime]);
  const receipt = current?.receivedAt;
  const underlying = useMemo(() => {
    if (evaluationTime || !receipt || !catalog) return evaluatedUnderlying;
    return spotVenueSnapshot({ symbol, catalog, expectedUnderlyingTicker, issuer: null, issuerFreshness: null, at: new Date(receipt) }).underlying;
  }, [evaluatedUnderlying, evaluationTime, receipt, symbol, catalog, expectedUnderlyingTicker]);
  return { symbol, underlying, issuer, issuerLoading, enabled, catalog, catalogLoad, instrument, context, evaluationTime };
}

export type ResearchSnapshot = ReturnType<typeof useResearchSessionSnapshot>;

export default function ResearchInstrumentContext({ snapshot }: { snapshot: ResearchSnapshot }) {
  const { symbol, underlying, issuer, issuerLoading, catalog, catalogLoad, instrument, context, evaluationTime } = snapshot;
  const catalogEvidence = instrument?.evidence.filter((item) => item.kind === "catalog") ?? [];
  const session = context.session;
  const calendarSources = labelVenueSessionSources(context.provenance.calendar?.sourceUrls ?? []);

  return <section className={styles.card} aria-labelledby={`session-context-${symbol}`}>
    <div className={styles.header}>
      <div><span className={styles.eyebrow}>RESEARCH CONTEXT · READ ONLY</span><h2 id={`session-context-${symbol}`}>Underlying venue session</h2></div>
      <span className={`${styles.badge} ${context.status === "open" ? styles.open : context.status === "closed" ? styles.closed : styles.unknown}`}>{sessionLabel(context.status)}</span>
    </div>
    <p className={styles.summary}>This is a stock exchange calendar, not live trading status. Bitget sets its own hours for tokens and perpetuals.</p>

    <div className={styles.facts}>
      <div><span>Discovered Bitget product</span><b>{instrument ? `${instrument.instrumentType} · ${instrument.venueId ?? "venue unknown"} ${instrument.venueProductId ?? ""}` : "Unknown"}</b></div>
      <div><span>Underlying ticker</span><b>{underlying?.symbol ?? "Unknown"}</b></div>
      <div><span>Underlying identifier</span><b>{underlying?.assetId ?? "Unknown · not inferred from token symbol"}</b></div>
      <div><span>SEC-reported exchange</span><b>{issuer?.exchange ?? "Unknown"}</b></div>
      <div><span>Resolved cash-equity venue</span><b>{context.venueId ?? "Unknown"}</b></div>
      <div><span>Session at evaluation time</span><b>{session ? session.label : sessionLabel(context.status)}</b></div>
      {context.status === "unknown" && <div className={styles.reason}><span>Why unknown</span><b>{catalogLoad === "loading" ? "Loading verified discovery metadata…" : issuerLoading ? "Loading SEC issuer metadata…" : reasonText(context.reason)}</b></div>}
    </div>

    <div className={styles.meta}>
      <p><span>Evaluated at</span><b>{evaluationTime ? dateTime(context.evaluatedAt) : "Loading"}</b></p>
      <p><span>Bitget discovery snapshot</span><b>{dateTime(catalog?.observedAt)}</b></p>
      <p><span>Provider timestamp</span><b>{dateTime(catalog?.providerTimestamp ?? catalogEvidence[0]?.providerTimestamp)}</b></p>
      <p><span>SEC exchange snapshot retrieved</span><b>{dateTime(context.provenance.issuer.retrievedAt)}</b></p>
      <p><span>SEC exchange effective date</span><b>{context.provenance.issuer.effectiveAt ?? "Not provided by SEC"}</b></p>
      {context.provenance.calendar && <p><span>Calendar coverage</span><b>{context.provenance.calendar.effectiveFrom} through {context.provenance.calendar.effectiveThrough} · evidence observed {context.provenance.calendar.evidenceObservedOn}</b></p>}
    </div>

    <div className={styles.sources}>
      <span>Sources</span>
      {context.provenance.issuer.sourceUrl && /^https:\/\/(?:data|www)\.sec\.gov\//.test(context.provenance.issuer.sourceUrl) && <a href={context.provenance.issuer.sourceUrl} target="_blank" rel="noreferrer">SEC issuer record · CIK {context.provenance.issuer.cik} ↗</a>}
      {context.provenance.venueMapping && <a href={context.provenance.venueMapping} target="_blank" rel="noreferrer">ISO 10383 MIC mapping ↗</a>}
      {calendarSources.map((source, index) => <a href={source.url} target="_blank" rel="noreferrer" aria-label={source.accessibleName} key={`${source.id}-${index}`}>{source.label} ↗</a>)}
      {catalogEvidence.map((evidence) => <a href={evidence.sourceUrl} target="_blank" rel="noreferrer" key={`${evidence.sourceUrl}-${evidence.observedAt}`}>Bitget instrument discovery ↗</a>)}
      {!context.provenance.issuer.sourceUrl && catalog?.sourceUrls?.instruments === "https://api.bitget.com/api/v3/market/instruments" && <a href={catalog.sourceUrls.instruments} target="_blank" rel="noreferrer">Bitget instrument endpoint ↗</a>}
    </div>
  </section>;
}
