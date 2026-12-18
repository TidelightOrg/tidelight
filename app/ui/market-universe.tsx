"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { realityTimetable } from "@/lib/bitget-reality-timetable";
import type { MarketAsset } from "@/lib/bitget-market";
import { describeInstrumentFreshness } from "@/lib/instrument-identity";
import { countFreshBitgetRealityQuotes } from "@/lib/bitget-spot-quote-evidence";
import { issuerLogoUrl } from "@/lib/issuer-logo";
import IssuerLogo from "@/app/ui/issuer-logo";
import { searchMarketUniverse, type MarketUniverseFilter } from "@/lib/market-universe-search";

type MarketPayload = {
  provider: string;
  generatedAt: number;
  receivedAt: number;
  timestampTimezone: "UTC";
  assets: MarketAsset[];
  session: MarketAsset["marketSession"];
  coverage: { total: number; rTokens: number; listedRTokens?: number; listedSpotPairs?: number; unavailableRTokens?: number; rwa: number; crypto: number };
  staleAfterMs: number;
  marketSessionStatus?: "available" | "empty" | "unavailable";
};

const filterOptions: { value: MarketUniverseFilter; label: string }[] = [
  { value: "all", label: "All spot assets" }, { value: "rtoken", label: "rTokens" }, { value: "rwa", label: "Other RWA" }, { value: "crypto", label: "Crypto" },
];

function price(value: number | null, maximumDecimals = 6) {
  if (value === null) return "—";
  const digits = Math.max(0, Math.min(20, maximumDecimals));
  const minimumDigits = Math.min(digits, value > 0 && value < 0.01 ? 4 : 2);
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, minimumFractionDigits: minimumDigits }).format(value);
}

function freshness(timestamp: number | null, staleAfterMs: number, now: number) {
  const described = describeInstrumentFreshness({ providerTimestampMs: timestamp, evaluatedAtMs: now, staleAfterMs });
  if (described.status === "unverified") return { label: timestamp === null ? "Timestamp unavailable" : "Timestamp unverified", fresh: false };
  const age = Math.max(0, described.evaluatedAtMs - (described.providerTimestampMs ?? 0));
  if (described.status === "stale") return { label: `Updated ${Math.floor(age / 60_000)}m ago`, fresh: false };
  return { label: age < 10_000 ? "Just updated" : `Updated ${Math.floor(age / 1000)}s ago`, fresh: true };
}

export default function MarketUniverse() {
  const [payload, setPayload] = useState<MarketPayload | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MarketUniverseFilter>("all");
  const [visibleCount, setVisibleCount] = useState(6);
  const focusNewCardAt = useRef<number | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    let latestSettled = 0;
    let nextRequest = 0;
    const settle = (id: number) => {
      if (!active || id < latestSettled) return false;
      latestSettled = id;
      return true;
    };
    const load = async () => {
      const requestId = ++nextRequest;
      try {
        const response = await fetch("/api/market/universe", { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Market data unavailable");
        if (settle(requestId)) { setPayload(body as MarketPayload); setError(""); setNow(Date.now()); }
      } catch (cause) {
        if (settle(requestId)) setError(cause instanceof Error ? cause.message : "Could not load market data");
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    const clockTimer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => { active = false; window.clearInterval(timer); window.clearInterval(clockTimer); };
  }, []);

  const filteredAssets = useMemo(() => searchMarketUniverse(payload?.assets ?? [], query, filter), [payload, query, filter]);

  const freshRealityCount = payload ? countFreshBitgetRealityQuotes(payload.assets, now, payload.staleAfterMs) : null;
  const listedRealityCount = payload ? payload.coverage.listedRTokens ?? payload.coverage.rTokens : null;
  const withoutFreshQuotes = listedRealityCount === null ? 0 : Math.max(0, listedRealityCount - (freshRealityCount ?? 0));
  const sessionLabel = !payload && !error ? "Reading timetable…" : realityTimetable(payload?.session, error ? "unavailable" : payload?.marketSessionStatus).label;

  return <section className="universe-section" aria-labelledby="universe-title">
    <div className="universe-heading">
      <div><h2 id="universe-title">The tradable universe</h2><p>Bitget instruments, current tickers, token classification, and stock reference data.</p></div>
      <div className="universe-source"><span className={error ? "universe-status stale" : "universe-status"}><i /> {error ? "Feed unavailable" : payload ? "Bitget connected" : "Connecting to Bitget"}</span><small>{payload?.receivedAt ? `Received ${new Date(payload.receivedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" })} UTC` : "Connecting to public market data…"}</small></div>
    </div>
    <div className="universe-stats" aria-label="Market coverage">
      <div><span>FRESH REALITY QUOTES</span><b>{freshRealityCount ?? "—"}</b><small>{listedRealityCount !== null ? `${listedRealityCount} in Bitget catalog${withoutFreshQuotes ? ` · ${withoutFreshQuotes} without fresh quotes` : ""}` : "Bitget classified"}</small></div>
      <div><span>USDT SPOT INSTRUMENTS</span><b>{payload?.coverage.listedSpotPairs ?? payload?.coverage.total ?? "—"}</b><small>Full Bitget spot catalog · Reality + crypto</small></div>
      <div><span>CRYPTO SPOT PAIRS</span><b>{payload?.coverage.crypto ?? "—"}</b><small>USDT quoted</small></div>
      <div><span>BITGET TIMETABLE</span><b className="session-value">{sessionLabel}</b><small>Template only · not exchange status</small></div>
    </div>
    <div className="universe-controls">
      <label className="universe-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => { setQuery(event.target.value); setVisibleCount(6); }} placeholder="Search ticker, token, or company" aria-label="Search market assets" /></label>
      <div className="universe-filters" role="group" aria-label="Filter asset class">{filterOptions.map((item) => <button type="button" key={item.value} className={filter === item.value ? "selected" : ""} aria-pressed={filter === item.value} onClick={() => { setFilter(item.value); setVisibleCount(6); }}>{item.label}</button>)}</div>
    </div>
    {error && !payload ? <div className="universe-message" role="alert"><b>Live feed is unavailable right now.</b><span>{error}</span><small>We won’t substitute sample or stale prices.</small></div> : null}
    <p className="sr-only" role="status" aria-atomic="true">{payload && (query.trim() || filter !== "all") ? filteredAssets.length === 0 ? "No matching assets." : `Showing ${Math.min(visibleCount, filteredAssets.length)} of ${filteredAssets.length} matching ${filteredAssets.length === 1 ? "asset" : "assets"}.` : ""}</p>
    {!payload && !error ? <div className="universe-loading" role="status">Connecting to Bitget spot instruments and tickers…</div> : null}
    {payload ? <>
      {error ? <div className="universe-stale" role="status">Showing the last Bitget response with its original timestamps. {error}</div> : null}
      <div className="universe-grid">{filteredAssets.slice(0, visibleCount).map((asset, index) => {
        const age = freshness(asset.providerTimestamp, payload.staleAfterMs, now);
        const instrument = asset.underlyingTicker ? `${asset.underlyingTicker} · ${asset.symbol}` : asset.symbol;
        return <article className="universe-card" key={asset.symbol}>
          <div className="universe-card-head">
            <IssuerLogo className={`universe-logo ${asset.kind}`} ticker={asset.underlyingTicker ?? asset.baseCoin} logoUrl={asset.logoUrl ?? issuerLogoUrl(asset)} />
            <Link ref={node => {
              if (node && focusNewCardAt.current === index) {
                focusNewCardAt.current = null;
                node.focus();
              }
            }} className="universe-card-link universe-identity" href={`/markets/${encodeURIComponent(asset.symbol)}`} aria-label={`${asset.name} ${instrument} market details`}>
              <b>{asset.name}</b>{" "}<span>{instrument}</span>
            </Link>
            <span className={`asset-class ${asset.kind}`}>{asset.kind === "rtoken" ? "rTOKEN" : asset.kind === "rwa" ? "RWA" : "SPOT"}</span>
          </div>
          <div className="universe-price">${price(asset.lastPrice)} <span className={asset.change24h !== null && asset.change24h < 0 ? "negative" : "positive"}>{asset.change24h === null ? "—" : `${asset.change24h >= 0 ? "+" : ""}${(asset.change24h * 100).toFixed(2)}%`}</span></div>
          <div className="universe-range"><span><small>24H LOW</small><b>${price(asset.low24h)}</b></span><span className="range-line"><i style={{ left: `${asset.high24h && asset.low24h && asset.high24h > asset.low24h ? Math.max(0, Math.min(100, ((asset.lastPrice - asset.low24h) / (asset.high24h - asset.low24h)) * 100)) : 50}%` }} /></span><span><small>24H HIGH</small><b>${price(asset.high24h)}</b></span></div>
          <div className="universe-card-foot"><span className={age.fresh ? "quote-fresh" : "quote-stale"}><i /> {age.label}</span><span>VOL ${price(asset.turnover24h, 0)}</span></div>
          {asset.kind === "rtoken" ? <div className="universe-token-details"><span>Weekend flag: {asset.weekendTradable === true ? "Yes" : asset.weekendTradable === false ? "No" : "Unknown"}</span><span>{asset.tradingSessions.length ? asset.tradingSessions.map((value) => value.replaceAll("_", " ")).join(" · ") : "Session details pending"}</span></div> : null}
        </article>;
      })}</div>
      {!filteredAssets.length ? <div className="universe-message">No Bitget spot assets match that search. Try another symbol or asset class.</div> : null}
      {filteredAssets.length > visibleCount ? <button className="universe-more" type="button" onClick={(event) => {
        if (document.activeElement === event.currentTarget) focusNewCardAt.current = visibleCount;
        setVisibleCount((count) => count + 6);
      }}>Show 6 more assets <span>{visibleCount} of {filteredAssets.length}</span></button> : null}
      <p className="universe-disclaimer"><span>i</span> Quotes are public Bitget spot snapshots, refreshed about every 15 seconds. Feed timestamps and asset classification are shown separately; this is not an order book or an instruction to trade.</p>
    </> : null}
  </section>;
}
