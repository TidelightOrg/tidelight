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
      if (!response.ok || !value?.providers?.bitget || !value.providers.qwen || !value.providers.supabase || !value.providers.nightwatchScheduler) throw new Error("Missing health report");
      setHealth(value); setError("");
    } catch { setHealth(null); setError("Service checks are unavailable. Refresh to try again."); }
  }, []);
  useEffect(() => { const initial = window.setTimeout(() => void refresh(), 0); const timer = window.setInterval(() => void refresh(), 30_000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [refresh]);
  const providers = health?.providers;
  const spot = providers?.bitget.spot;
  const spotQuotes = spot?.quoteFreshness ?? providers?.bitget.quoteFreshness;
  const stockPerpetuals = providers?.bitget.stockPerpetuals;
  return <section className="system-health-board" aria-live="polite">
    <div className="system-health-top"><div><h2>Service checks</h2><p>Configuration alone cannot confirm availability.</p></div><button type="button" onClick={() => void refresh()}>Refresh status</button></div>
    {error ? <p className="system-health-error" role="alert">{error}</p> : null}
    {health && providers ? <>
    <div className="system-provider-grid">
      <article>
        <span className={`system-state ${spot?.state ?? providers?.bitget.state ?? "pending"}`}><i/>{label(spot?.state ?? providers?.bitget.state ?? "unavailable")}</span>
        <b>Bitget spot markets</b>
        <small>{providers?.bitget.assets != null ? `${providers.bitget.assets.toLocaleString()} assets · ${providers.bitget.reality?.toLocaleString()} Reality instruments` : "Market coverage unavailable"}</small>
        <small>{spot?.ageMs != null || providers?.bitget.ageMs != null ? `Snapshot age ${Math.floor((spot?.ageMs ?? providers?.bitget.ageMs ?? 0) / 1000)}s · stale after ${Math.floor((spot?.staleAfterMs ?? providers?.bitget.staleAfterMs ?? 0) / 1000)}s` : "No current feed snapshot"}</small>
        <small>{spotQuotes ? `Quotes: ${spotQuotes.fresh.toLocaleString()} fresh · ${spotQuotes.stale.toLocaleString()} stale · ${spotQuotes.unverified.toLocaleString()} unverified of ${spotQuotes.total.toLocaleString()}${spotQuotes.oldestAgeMs != null ? ` · oldest ${Math.floor(spotQuotes.oldestAgeMs / 1000)}s` : ""}` : "Quote timestamp freshness unavailable"}</small>
        <small>Session metadata: {providers?.bitget.sessionMetadata ?? "unavailable"} · issuer metadata: {providers?.bitget.assetMetadata ?? "unavailable"}</small>
      </article>
      <article>
        <span className={`system-state ${stockPerpetuals?.state ?? "pending"}`}><i/>{label(stockPerpetuals?.state ?? "unavailable")}</span>
        <b>Bitget stock perpetuals</b>
        <small>{stockPerpetuals?.expected ? `${stockPerpetuals.available.toLocaleString()} of ${stockPerpetuals.expected.toLocaleString()} supported markets listed` : "Market listing coverage unavailable"}</small>
        <small>{stockPerpetuals?.ageMs != null ? `Snapshot age ${Math.floor(stockPerpetuals.ageMs / 1000)}s · stale after ${Math.floor(stockPerpetuals.staleAfterMs / 1000)}s` : "No current futures snapshot"}</small>
        <small>{stockPerpetuals?.quoteFreshness ? `Quotes: ${stockPerpetuals.quoteFreshness.fresh.toLocaleString()} fresh · ${stockPerpetuals.quoteFreshness.stale.toLocaleString()} stale · ${stockPerpetuals.quoteFreshness.unverified.toLocaleString()} unverified${stockPerpetuals.quoteFreshness.oldestAgeMs != null ? ` · oldest ${Math.floor(stockPerpetuals.quoteFreshness.oldestAgeMs / 1000)}s` : ""}` : "Quote timestamp freshness unavailable"}</small>
      </article>
      <article><span className={`system-state ${providers?.qwen.state ?? "pending"}`}><i/>{label(providers?.qwen.state ?? "unavailable")}</span><b>Qwen research synthesis</b><small>Upstream availability is checked during research.</small></article>
      <article><span className={`system-state ${providers?.supabase.state ?? "pending"}`}><i/>{label(providers?.supabase.state ?? "unavailable")}</span><b>Supabase identity & storage</b><small>Private workflows verify signed-in access.</small></article>
      <article><span className={`system-state ${providers?.nightwatchScheduler.state ?? "pending"}`}><i/>{label(providers?.nightwatchScheduler.state ?? "unavailable")}</span><b>Nightwatch scheduled runner</b><small>Configuration does not confirm a completed run.</small></article>
    </div>
    <div className="system-health-foot"><span>Deploy {health?.deployment ?? "pending"} · request {health?.requestMs ?? "—"} ms · request ID <code>{health?.runId ?? "pending"}</code></span><span>Checked {health?.checkedAt ? new Date(health.checkedAt).toLocaleTimeString() : "waiting"} · refreshes every 30 seconds</span></div>
    </> : !error ? <p role="status">Checking services…</p> : null}
  </section>;
}
