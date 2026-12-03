"use client";

import { useCallback, useEffect, useState } from "react";

type QuoteFreshness = { state: "fresh" | "partial" | "stale" | "unverified"; total: number; fresh: number; stale: number; unverified: number; newestAgeMs: number | null; oldestAgeMs: number | null };
type Health = { runId: string; checkedAt: string; requestMs: number; deployment: string; providers: { bitget: { state: string; ageMs?: number | null; staleAfterMs?: number; assets?: number; reality?: number; quoteFreshness?: QuoteFreshness | null; sessionMetadata?: string; assetMetadata?: string; spot?: { state: string; ageMs: number | null; staleAfterMs: number; quoteFreshness: QuoteFreshness | null }; stockPerpetuals?: { state: string; available: number; expected: number; ageMs: number | null; staleAfterMs: number; quoteFreshness: QuoteFreshness | null } }; qwen: { state: string }; supabase: { state: string }; nightwatchScheduler: { state: string } } };

function label(state: string) {
  return state === "available" ? "Available" : state === "fresh" ? "Fresh" : state === "partial" ? "Partial" : state === "degraded" ? "Degraded" : state === "unverified" ? "Unverified" : state === "stale" ? "Stale" : state === "unavailable" ? "Unavailable" : state === "configured" || state === "ready" ? "Configured" : "Setup required";
}

export default function SystemHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/system/health", { cache: "no-store" });
      const value = await response.json() as Health;
      setHealth(value); setError("");
    } catch { setError("The status endpoint could not be reached. Retry when the connection is available."); }
  }, []);
  useEffect(() => { const initial = window.setTimeout(() => void refresh(), 0); const timer = window.setInterval(() => void refresh(), 30_000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [refresh]);
  const providers = health?.providers;
  const spot = providers?.bitget.spot;
  const spotQuotes = spot?.quoteFreshness ?? providers?.bitget.quoteFreshness;
  const stockPerpetuals = providers?.bitget.stockPerpetuals;
  return <section className="system-health-board" aria-live="polite">
    <div className="system-health-top"><div><span className="eyebrow small-eyebrow">SERVICE STATUS</span><h2>Know what the desk can see.</h2><p>Provider configuration and public market freshness, checked from this deployment.</p></div><button type="button" onClick={() => void refresh()}>Refresh status ↻</button></div>
    {error ? <p className="system-health-error" role="alert">{error}</p> : null}
    <div className="system-provider-grid">
      <article>
        <span className={`system-state ${spot?.state ?? providers?.bitget.state ?? "pending"}`}><i/>{label(spot?.state ?? providers?.bitget.state ?? "checking")}</span>
        <b>Bitget spot markets</b>
        <small>{providers?.bitget.assets != null ? `${providers.bitget.assets.toLocaleString()} assets · ${providers.bitget.reality?.toLocaleString()} Reality instruments` : "Checking market feed…"}</small>
        <small>{spot?.ageMs != null || providers?.bitget.ageMs != null ? `Snapshot age ${Math.floor((spot?.ageMs ?? providers?.bitget.ageMs ?? 0) / 1000)}s · stale after ${Math.floor((spot?.staleAfterMs ?? providers?.bitget.staleAfterMs ?? 0) / 1000)}s` : "No current feed snapshot"}</small>
        <small>{spotQuotes ? `Quotes: ${spotQuotes.fresh.toLocaleString()} fresh · ${spotQuotes.stale.toLocaleString()} stale · ${spotQuotes.unverified.toLocaleString()} unverified of ${spotQuotes.total.toLocaleString()}${spotQuotes.oldestAgeMs != null ? ` · oldest ${Math.floor(spotQuotes.oldestAgeMs / 1000)}s` : ""}` : "Quote timestamp freshness unavailable"}</small>
        <small>Session metadata: {providers?.bitget.sessionMetadata ?? "checking"} · issuer metadata: {providers?.bitget.assetMetadata ?? "checking"}</small>
      </article>
      <article>
        <span className={`system-state ${stockPerpetuals?.state ?? "pending"}`}><i/>{label(stockPerpetuals?.state ?? "checking")}</span>
        <b>Bitget stock perpetuals</b>
        <small>{stockPerpetuals?.expected ? `${stockPerpetuals.available.toLocaleString()} of ${stockPerpetuals.expected.toLocaleString()} supported markets listed` : "Market listing coverage unavailable"}</small>
        <small>{stockPerpetuals?.ageMs != null ? `Snapshot age ${Math.floor(stockPerpetuals.ageMs / 1000)}s · stale after ${Math.floor(stockPerpetuals.staleAfterMs / 1000)}s` : "No current futures snapshot"}</small>
        <small>{stockPerpetuals?.quoteFreshness ? `Quotes: ${stockPerpetuals.quoteFreshness.fresh.toLocaleString()} fresh · ${stockPerpetuals.quoteFreshness.stale.toLocaleString()} stale · ${stockPerpetuals.quoteFreshness.unverified.toLocaleString()} unverified${stockPerpetuals.quoteFreshness.oldestAgeMs != null ? ` · oldest ${Math.floor(stockPerpetuals.quoteFreshness.oldestAgeMs / 1000)}s` : ""}` : "Quote timestamp freshness unavailable"}</small>
      </article>
      <article><span className={`system-state ${providers?.qwen.state ?? "pending"}`}><i/>{label(providers?.qwen.state ?? "checking")}</span><b>Qwen research synthesis</b><small>Key configured; upstream availability is checked during research.</small></article>
      <article><span className={`system-state ${providers?.supabase.state ?? "pending"}`}><i/>{label(providers?.supabase.state ?? "checking")}</span><b>Supabase identity & storage</b><small>Connection settings are present; private workflows verify signed-in access.</small></article>
      <article><span className={`system-state ${providers?.nightwatchScheduler.state ?? "pending"}`}><i/>{label(providers?.nightwatchScheduler.state ?? "checking")}</span><b>Nightwatch scheduled runner</b><small>Scheduled daily for 09:00 UTC; Hobby timing may vary by 59 minutes. This status does not confirm a completed run.</small></article>
    </div>
    <div className="system-health-foot"><span>Deploy {health?.deployment ?? "pending"} · request {health?.requestMs ?? "—"} ms · request ID <code>{health?.runId ?? "pending"}</code></span><span>Checked {health?.checkedAt ? new Date(health.checkedAt).toLocaleTimeString() : "waiting"} · refreshes every 30 seconds</span></div>
  </section>;
}
