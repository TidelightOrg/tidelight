"use client";

import { useEffect, useState } from "react";
import { labelVenueSessionSources } from "@/lib/venue-market-sessions";
import styles from "./discovered-perpetual-context.module.css";

type ContextResponse = {
  evaluatedAt: string;
  catalog: { status: string; perpetualFeedStatus: string; observedAt: string | null; providerTimestamp: string | null; instrumentsSourceUrl: string | null };
  instrument: null | {
    symbol: string;
    productType: string;
    productId: string | null;
    fullName: string | null;
    venueStatus: string | null;
    underlying: { assetId: string; symbol: string; assetClass: string } | null;
    contractMaxLeverage: string | null;
    riskFlags: string[];
    underlyingExposure: null | { dailyTarget: string; direction: "long" | "inverse"; sourceUrl: string; publisher: string };
    sources: Array<{ sourceUrl: string; observedAt: string; providerTimestamp: string | null; effectiveAt: string | null; publisher: string | null }>;
    bitgetProductSourceUrl: string | null;
  };
  identity: { status: "verified" | "unknown"; reason: string | null };
  issuer: null | {
    ticker: string;
    cik: string;
    companyName: string;
    exchange: string | null;
    exchanges: string[];
    exchangeRecordCount: number;
    sourceUrl: string;
    retrievedAt: string;
  };
  underlyingSession: {
    status: "open" | "closed" | "maintenance" | "unknown";
    venueId: string | null;
    evaluatedAt: string;
    session: { label: string; kind: string } | null;
    reason: string | null;
    provenance: {
      issuer: { retrievedAt: string | null; effectiveAt: null };
      venueMapping: string | null;
      calendar: null | { effectiveFrom: string; effectiveThrough: string; evidenceObservedOn: string; sourceUrls: string[] };
    };
  };
};

type LoadState = { requestKey: string; status: "loading" } | { requestKey: string; status: "unavailable" } | { requestKey: string; status: "loaded"; data: ContextResponse };

function dateTime(value: string | null | undefined): string {
  if (!value || !Number.isFinite(Date.parse(value))) return "Unavailable";
  return new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
}

function reasonText(reason: string | null): string {
  switch (reason) {
    case "The latest Bitget USDT-FUTURES feed is stale or partial.": return "The latest Bitget USDT-FUTURES feed is stale or partial; issuer attribution is withheld.";
    case "The current Bitget USDT-FUTURES feed is unavailable or empty.": return "The current Bitget USDT-FUTURES feed is unavailable or empty.";
    case "No unique exact Bitget USDT-FUTURES instrument record is available for this symbol.": return "No unique exact Bitget USDT-FUTURES record is available for this contract.";
    case "Bitget did not provide a verified underlying ISIN and ticker for this contract.": return "The underlying ISIN and ticker are unverified. No issuer was inferred from the contract symbol.";
    case "The discovered product type, contract, underlying, and Bitget source record do not match exactly.": return "The Bitget product, underlying, and source record did not match exactly.";
    case "The SEC issuer ticker, CIK, or source record could not be verified.": return "SEC issuer identity could not be verified for this underlying.";
    case "Loading exact SEC issuer identity evidence.": return "Loading exact SEC issuer identity evidence…";
    default: return "Issuer identity is unknown for this contract.";
  }
}

function sessionLabel(data: ContextResponse): string {
  const session = data.underlyingSession;
  const status = session.status === "open"
    ? "Open"
    : session.status === "closed" ? "Closed" : session.status === "maintenance" ? "Maintenance" : "Unknown";
  return session.session ? `${status} · ${session.session.label} · ${session.session.kind}` : status;
}

export default function DiscoveredPerpetualContext({ symbol, enabled = true }: { symbol: string; enabled?: boolean }) {
  const requestKey = `${symbol}:${enabled ? "enabled" : "disabled"}`;
  const [state, setState] = useState<LoadState>({ requestKey: "", status: "loading" });

  useEffect(() => {
    if (!enabled || !symbol) return;
    let active = true;
    let requestSequence = 0;
    let controller: AbortController | null = null;
    const refresh = async () => {
      const sequence = ++requestSequence;
      controller?.abort();
      const nextController = new AbortController();
      controller = nextController;
      try {
        const response = await fetch(`/api/market/instrument-context/${encodeURIComponent(symbol)}`, { cache: "no-store", signal: nextController.signal });
        if (!response.ok) throw new Error("Instrument context unavailable");
        const data = await response.json() as ContextResponse;
        if (active && sequence === requestSequence) setState({ requestKey, status: "loaded", data });
      } catch (error: unknown) {
        if (active && sequence === requestSequence && !(error instanceof DOMException && error.name === "AbortError")) setState({ requestKey, status: "unavailable" });
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => { active = false; requestSequence += 1; controller?.abort(); window.clearInterval(timer); };
  }, [symbol, enabled, requestKey]);

  if (!enabled) return null;
  const currentState: LoadState = state.requestKey === requestKey ? state : { requestKey, status: "loading" };
  const data = currentState.status === "loaded" ? currentState.data : null;
  const instrument = data?.instrument ?? null;
  const verified = data?.identity.status === "verified";
  const productSource = instrument?.bitgetProductSourceUrl ?? data?.catalog.instrumentsSourceUrl ?? null;
  const session = data?.underlyingSession;

  return <section className={styles.card} aria-labelledby={`perpetual-context-${symbol}`} aria-live="polite">
    <div className={styles.header}>
      <div><span className={styles.eyebrow}>DISCOVERY · READ ONLY</span><h2 id={`perpetual-context-${symbol}`}>Issuer and venue context</h2></div>
      <span className={`${styles.badge} ${verified ? styles.verified : styles.unknown}`}>{currentState.status === "loading" ? "Loading" : verified ? "Identity verified" : "Identity unknown"}</span>
    </div>
    <p className={styles.summary}>Issuer and underlying venue details are research context only. Bitget contract leverage is separate from any ETF daily exposure. The underlying cash-equity session does not define Bitget perpetual availability, replay eligibility, or order eligibility.</p>

    {currentState.status === "loading" ? <p className={styles.state} role="status">Loading the exact Bitget listing and SEC issuer record…</p> : currentState.status === "unavailable" ? <p className={styles.state} role="status">Instrument evidence is unavailable right now. No issuer or venue was inferred.</p> : <>
      <div className={styles.facts}>
        <div><span>Selected Bitget contract</span><b>{instrument ? `${instrument.symbol} · ${instrument.productType}` : `${symbol} · Unknown product`}</b></div>
        <div><span>Bitget listing status</span><b>{instrument?.venueStatus ?? "Unknown"}</b></div>
        <div><span>Underlying identifier</span><b>{instrument?.underlying ? `${instrument.underlying.assetId} · ${instrument.underlying.symbol}` : "Unknown · not inferred from the contract symbol"}</b></div>
        <div><span>SEC issuer match</span><b>{data?.issuer ? `${data.issuer.companyName} · ${data.issuer.ticker} · CIK ${data.issuer.cik}` : "Unknown"}</b></div>
        <div><span>SEC-reported exchange</span><b>{data?.issuer?.exchange ?? (data?.issuer?.exchanges.length ? "Ambiguous · distinct SEC exchange labels" : "Unknown")}</b></div>
        <div><span>Underlying cash-equity session</span><b>{instrument?.underlying?.assetClass === "equity" ? `${sessionLabel(data!)} · ${session?.venueId ?? "venue unknown"}` : "Not resolved for this underlying"}</b></div>
        {instrument?.contractMaxLeverage ? <div><span>Bitget contract max leverage</span><b>{instrument.contractMaxLeverage}× · Bitget contract setting</b></div> : null}
        {instrument?.underlyingExposure ? <div><span>Underlying ETF daily target</span><b>{instrument.underlyingExposure.dailyTarget} · {instrument.underlyingExposure.publisher}</b></div> : null}
        {instrument?.riskFlags.length ? <div><span>Bitget catalog risk flags</span><b>{instrument.riskFlags.join(" · ")}</b></div> : null}
        {data?.identity.status !== "verified" ? <div className={styles.reason}><span>Identity state</span><b>{reasonText(data?.identity.reason ?? null)}</b></div> : null}
        {data?.issuer && data.issuer.exchangeRecordCount > 1 ? <div className={styles.reason}><span>Exchange records</span><b>{data.issuer.exchangeRecordCount} SEC submissions entries; only exact duplicate labels are collapsed. Distinct labels stay unresolved.</b></div> : null}
      </div>

      <div className={styles.meta}>
        <p><span>Bitget discovery</span><b>{data?.catalog.status ?? "Unavailable"} · USDT-FUTURES {data?.catalog.perpetualFeedStatus ?? "unavailable"} · observed {dateTime(data?.catalog.observedAt)}</b></p>
        <p><span>Provider timestamp</span><b>{dateTime(data?.catalog.providerTimestamp)}</b></p>
        <p><span>Context evaluated</span><b>{dateTime(data?.evaluatedAt ?? null)}</b></p>
        {data?.issuer ? <p><span>SEC identity retrieved</span><b>{dateTime(data.issuer.retrievedAt)}</b></p> : null}
        {instrument?.sources[0]?.effectiveAt ? <p><span>Bitget listing launch time</span><b>{dateTime(instrument.sources[0].effectiveAt)}</b></p> : null}
        {instrument?.underlying?.assetClass === "equity" && session?.provenance.calendar ? <p><span>Underlying session schedule</span><b>{session.provenance.calendar.effectiveFrom} through {session.provenance.calendar.effectiveThrough} · evidence {session.provenance.calendar.evidenceObservedOn}</b></p> : null}
      </div>

      <div className={styles.sources}>
        <span>Sources</span>
        {productSource ? <a href={productSource} target="_blank" rel="noreferrer">Bitget contract record ↗</a> : null}
        {data?.issuer ? <a href={data.issuer.sourceUrl} target="_blank" rel="noreferrer">SEC issuer record · CIK {data.issuer.cik} ↗</a> : null}
        {instrument?.underlyingExposure ? <a href={instrument.underlyingExposure.sourceUrl} target="_blank" rel="noreferrer">{instrument.underlyingExposure.publisher} ETF exposure evidence ↗</a> : null}
        {session?.provenance.venueMapping ? <a href={session.provenance.venueMapping} target="_blank" rel="noreferrer">ISO 10383 venue mapping ↗</a> : null}
        {labelVenueSessionSources(session?.provenance.calendar?.sourceUrls ?? []).map((source) => <a href={source.url} target="_blank" rel="noreferrer" key={source.url} aria-label={source.accessibleName}>{source.label} ↗</a>)}
      </div>
      <p className={styles.disclaimer}>Metadata context only: no quotes or candles are included, and this does not clear or change redistribution rights. This card does not enable contracts, orders, simulations, or automation. Missing, stale, or conflicting evidence remains unknown.</p>
    </>}
  </section>;
}
