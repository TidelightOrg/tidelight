"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CandleInterval, MarketAsset, MarketCandle } from "@/lib/bitget-market";
import type { CompanyResearch } from "@/lib/sec-fundamentals";
import MarketSessionIndicator from "@/app/ui/market-session-indicator";
import ChartShareButton from "@/app/ui/chart-share-button";

type Interval = CandleInterval;
type Payload = { asset: MarketAsset };
type CandlePayload = { candles: MarketCandle[]; error?: string };
type ResearchPayload = { status: "available" | "unsupported" | "unavailable"; research?: CompanyResearch; freshness?: "current" | "cached" | "stale"; warning?: string; reason?: string };
type ViewTab = "chart" | "company" | "financials";

const intervals: { value: Interval; label: string }[] = [{ value: "1H", label: "1H" }, { value: "4H", label: "4H" }, { value: "1D", label: "1D" }];
const dialogFocusableSelector = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
const numberFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
function money(value: number | null, maxDecimals = 4) {
  if (value === null) return "—";
  const digits = Math.max(0, Math.min(12, maxDecimals));
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, minimumFractionDigits: value > 0 && value < 0.01 ? 6 : Math.min(2, digits) }).format(value);
}
function formatDollars(value: number | null) { return value === null ? "—" : `$${numberFmt.format(value)}`; }
function date(value: string | number | null) { return value ? new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"; }

function MarketChart({ candles }: { candles: MarketCandle[] }) {
  const frame = useMemo(() => {
    const drawable = candles.slice(-140);
    const low = Math.min(...drawable.map((candle) => candle.low));
    const high = Math.max(...drawable.map((candle) => candle.high));
    const spread = high - low || Math.max(high * 0.02, 1);
    const ceiling = high + spread * 0.08, floor = low - spread * 0.08;
    const volumeMax = Math.max(1, ...drawable.map((candle) => candle.volume ?? 0));
    return { drawable, ceiling, floor, volumeMax, x: (index: number) => 18 + (index / Math.max(1, drawable.length - 1)) * 864, y: (value: number) => 24 + ((ceiling - value) / (ceiling - floor)) * 198 };
  }, [candles]);
  if (!frame.drawable.length) return <div className="asset-chart-empty">No Bitget candles are available for this interval yet.</div>;
  const barWidth = Math.max(2, Math.min(9, 720 / frame.drawable.length));
  const averages = [
    { period: 7, color: "#d5ae4d" },
    { period: 14, color: "#628fba" },
    { period: 28, color: "#bb6aa9" },
  ].map(({ period, color }) => {
    const points = frame.drawable.flatMap((candle, index) => index + 1 < period ? [] : [{ x: frame.x(index), y: frame.y(frame.drawable.slice(index + 1 - period, index + 1).reduce((sum, item) => sum + item.close, 0) / period) }]);
    return { period, color, points, latest: points.length ? frame.drawable.slice(-period).reduce((sum, item) => sum + item.close, 0) / Math.min(period, frame.drawable.length) : null };
  });
  return <div className="asset-chart-wrap"><svg className="asset-chart" viewBox="0 0 900 300" role="img" aria-label={`${frame.drawable.length} Bitget market candles`}>
    {[0, 1, 2, 3].map((line) => { const y = 24 + line * 66, value = frame.ceiling - (line / 3) * (frame.ceiling - frame.floor); return <g key={line}><line x1="12" x2="888" y1={y} y2={y} className="chart-gridline"/><text x="12" y={y - 5} className="chart-axis-label">{money(value, 2)}</text></g>; })}
    <text x="450" y="158" textAnchor="middle" className="chart-brand-watermark">TIDELIGHT — BITGET</text>
    {frame.drawable.map((candle, index) => { const x = frame.x(index), openY = frame.y(candle.open), closeY = frame.y(candle.close), up = candle.close >= candle.open, volumeHeight = 36 * ((candle.volume ?? 0) / frame.volumeMax); return <g key={candle.timestamp} className={up ? "candle-up" : "candle-down"}><title>{`${new Date(candle.timestamp).toLocaleString()} · O ${money(candle.open)} H ${money(candle.high)} L ${money(candle.low)} C ${money(candle.close)}`}</title><line x1={x} x2={x} y1={frame.y(candle.high)} y2={frame.y(candle.low)} className="chart-wick"/><rect x={x - barWidth / 2} y={Math.min(openY, closeY)} width={barWidth} height={Math.max(2, Math.abs(closeY - openY))} rx="1" className="chart-body"/><rect x={x - barWidth / 2} y={268 - volumeHeight} width={barWidth} height={volumeHeight} className="chart-volume"/></g>; })}
    {averages.map((average) => average.points.length > 1 ? <polyline key={average.period} points={average.points.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke={average.color} strokeWidth="1.7" vectorEffect="non-scaling-stroke" opacity=".9"><title>{`${average.period}-candle moving average: $${money(average.latest)}`}</title></polyline> : null)}
    <text x="16" y="294" className="chart-axis-label">{date(frame.drawable[0].timestamp)}</text><text x="884" y="294" textAnchor="end" className="chart-axis-label">{date(frame.drawable.at(-1)?.timestamp ?? null)}</text><text x="18" y="248" className="chart-volume-label">VOLUME</text>
  </svg><div className="stock-indicator-legend">{averages.map((average) => <span key={average.period} style={{ color: average.color }}><i style={{ background: average.color }}/>MA{average.period}: {average.latest === null ? "—" : money(average.latest, 2)}</span>)}</div></div>;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) { return <div className="stock-stat"><span>{label}</span><b className={tone ?? ""}>{value}</b></div>; }

function FinancialRows({ research, annual }: { research: CompanyResearch; annual: boolean }) {
  const rows = annual ? research.financials.annual : research.financials.quarterly;
  const fields: [string, keyof (typeof rows)[number]][] = [["Revenue", "revenue"], ["Net income", "netIncome"], ["Total assets", "totalAssets"], ["Total liabilities", "totalLiabilities"], ["Operating cash flow", "operatingCashFlow"], ["Capital expenditure", "capitalExpenditure"]];
  const sections = [
    { title: "Income statement", fields: fields.slice(0, 2), color: "teal" },
    { title: "Balance sheet", fields: fields.slice(2, 4), color: "blue" },
    { title: "Cash flow statement", fields: fields.slice(4), color: "violet" },
  ];
  if (!rows.length) return <div className="research-empty"><b>Filing data not found yet</b><span>SEC EDGAR did not return compatible reported periods for this issuer.</span></div>;
  return <div className="financial-sections">{sections.map((section) => <section className={`financial-card ${section.color}`} key={section.title}><div className="financial-card-head"><div><span className="eyebrow small-eyebrow">SEC REPORTED · USD</span><h3>{section.title}</h3></div><span className="financial-units">{annual ? "Annual" : "Quarterly"}</span></div><div className="financial-chart" role="img" aria-label={`${section.title} reported values across ${rows.length} periods`}>{section.fields.map(([label, field]) => {
    const values = rows.map((row) => row[field] as number | null), max = Math.max(1, ...values.map((value) => value === null ? 0 : Math.abs(value)));
    return <div className="financial-series" key={label}><div className="financial-series-label"><i/> {label}</div><div className="financial-bars">{rows.slice(0, 8).reverse().map((row) => { const value = row[field] as number | null; return <div className="financial-bar-wrap" key={`${label}-${row.periodEnd}`}><span title={`${row.period}: ${formatDollars(value)}`} className="financial-bar" style={{ height: `${Math.max(value === null ? 3 : 8, 100 * Math.abs(value ?? 0) / max)}%` }}/><small>{row.period.replace(" ", "\n")}</small></div>; })}</div></div>;
  })}</div><div className="financial-table" role="table" aria-label={`${section.title} values`}>{section.fields.map(([label, field]) => <div className="financial-row" role="row" key={label}><b>{label}</b>{rows.slice(0, 5).map((row) => <span role="cell" key={`${label}-${row.periodEnd}`} title={`${row.form} filed ${row.filed || "date unavailable"}`}>{formatDollars(row[field] as number | null)}</span>)}</div>)}<div className="financial-row period-row"><b>Period</b>{rows.slice(0, 5).map((row) => <span key={row.periodEnd}>{row.period}</span>)}</div></div><p className="filing-foot">Reported periods · Latest filing {date(rows[0]?.filed)} · SEC EDGAR</p></section>)}</div>;
}

function AnalystTargetsCard({ targets }: { targets?: CompanyResearch["analystTargets"] }) {
  if (!targets || targets.status === "not_configured") return <div className="analyst-card"><div><span className="eyebrow small-eyebrow">SELL-SIDE RESEARCH</span><h3>Analyst price targets</h3><p>Consensus targets are shown only when a licensed data source returns them.</p></div><div className="analyst-unavailable"><span>SETUP NEEDED</span><b>Connect a sell-side data source</b><small>Set server-only <code>FINNHUB_API_KEY</code> to show provider-supplied consensus. Individual firm ratings need a provider that licenses those details.</small></div></div>;
  if (targets.status === "unavailable") return <div className="analyst-card"><div><span className="eyebrow small-eyebrow">SELL-SIDE RESEARCH</span><h3>Analyst price targets</h3><p>Coverage can differ by issuer and provider.</p></div><div className="analyst-unavailable"><span>NO CURRENT DATA</span><b>Consensus unavailable</b><small>The data source did not return verified price-target values for this issuer. No estimates are substituted.</small></div></div>;
  return <div className="analyst-card analyst-targets-card"><div><span className="eyebrow small-eyebrow">FINNHUB · SELL-SIDE CONSENSUS</span><h3>Analyst price targets</h3><p>Aggregate targets reported by the connected market-data provider.</p><small>Updated {date(targets.updatedAt)}</small></div><div className="analyst-target-values">{targets.low !== null ? <span><small>LOW</small><b>${money(targets.low, 2)}</b></span> : null}{targets.mean !== null ? <span><small>MEAN</small><b>${money(targets.mean, 2)}</b></span> : null}{targets.median !== null ? <span><small>MEDIAN</small><b>${money(targets.median, 2)}</b></span> : null}{targets.high !== null ? <span><small>HIGH</small><b>${money(targets.high, 2)}</b></span> : null}</div></div>;
}

export default function AssetDetail({ symbol }: { symbol: string }) {
  const [asset, setAsset] = useState<MarketAsset | null>(null), [candles, setCandles] = useState<MarketCandle[]>([]);
  const [interval, setInterval] = useState<Interval>("1D"), [loading, setLoading] = useState(true), [loadedChartKey, setLoadedChartKey] = useState("");
  const [error, setError] = useState(""), [chartError, setChartError] = useState(""), [logoFailed, setLogoFailed] = useState(false);
  const [tab, setTab] = useState<ViewTab>("chart"), [research, setResearch] = useState<ResearchPayload | null>(null), [annual, setAnnual] = useState(false), [sessionOpen, setSessionOpen] = useState(false);
  const sessionDialogRef = useRef<HTMLElement>(null), sessionCloseRef = useRef<HTMLButtonElement>(null), sessionReturnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => { let active = true; void fetch(`/api/market/assets/${encodeURIComponent(symbol)}`).then(async (response) => { const body = await response.json() as Payload & { error?: string }; if (!response.ok) throw new Error(body.error ?? "Market details unavailable"); if (active) { setAsset(body.asset); setError(""); } }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Market details unavailable"); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [symbol]);
  useEffect(() => { let active = true; void fetch(`/api/market/assets/${encodeURIComponent(symbol)}/candles?interval=${interval}`).then(async (response) => { const body = await response.json() as CandlePayload; if (!response.ok) throw new Error(body.error ?? "Bitget candle history unavailable"); if (active) { setCandles(body.candles); setChartError(""); } }).catch((cause: unknown) => { if (active) { setCandles([]); setChartError(cause instanceof Error ? cause.message : "Bitget candle history unavailable"); } }).finally(() => { if (active) setLoadedChartKey(`${symbol}:${interval}`); }); return () => { active = false; }; }, [symbol, interval]);
  useEffect(() => { if (!asset || asset.kind !== "rtoken" || tab === "chart" || research) return; let active = true; void fetch(`/api/market/assets/${encodeURIComponent(symbol)}/fundamentals`).then(async (response) => { const body = await response.json() as ResearchPayload; if (active) setResearch(body); }).catch(() => { if (active) setResearch({ status: "unavailable" }); }); return () => { active = false; }; }, [asset, symbol, tab, research]);
  useEffect(() => {
    if (!sessionOpen) {
      if (sessionReturnFocusRef.current?.isConnected) sessionReturnFocusRef.current.focus();
      sessionReturnFocusRef.current = null;
      return;
    }
    if (!sessionDialogRef.current) return;
    sessionCloseRef.current?.focus();
    function handleSessionDialogKeys(event: KeyboardEvent) {
      const dialog = sessionDialogRef.current;
      if (!dialog) return;
      const eventDialog = event.target instanceof Element
        ? event.target.closest('[role="dialog"][aria-modal="true"]')
        : null;
      if (eventDialog && eventDialog !== dialog) return;
      if (event.key === "Escape") { setSessionOpen(false); return; }
      if (event.key !== "Tab") return;

      const focusable = [...dialog.querySelectorAll<HTMLElement>(dialogFocusableSelector)]
        .filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      const isOutsideDialog = !dialog.contains(activeElement);
      if (event.shiftKey && (activeElement === first || activeElement === dialog || isOutsideDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeElement === last || activeElement === dialog || isOutsideDialog)) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", handleSessionDialogKeys);
    return () => window.removeEventListener("keydown", handleSessionDialogKeys);
  }, [sessionOpen]);
  function openSessionDetails() {
    sessionReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSessionOpen(true);
  }

  const change = asset?.change24h ?? null, lastCandle = candles.at(-1), firstCandle = candles[0], chartLoading = loadedChartKey !== `${symbol}:${interval}`;
  const changeClass = change !== null && change < 0 ? "negative" : "positive";
  if (loading && !asset) return <div className="content-wrap inner-page asset-page"><div className="asset-loading">Loading verified Bitget market details…</div></div>;
  if (error && !asset) return <div className="content-wrap inner-page asset-page"><Link className="asset-back" href="/markets">← Market map</Link><div className="universe-message"><b>Market details unavailable</b><span>{error}</span></div></div>;
  if (!asset) return null;
  const stock = asset.kind === "rtoken";
  const tabItems: { id: ViewTab; label: string }[] = [{ id: "chart", label: "Chart" }, ...(stock ? [{ id: "company" as const, label: "Company" }, { id: "financials" as const, label: "Financials" }] : [])];

  return <div className="content-wrap inner-page asset-page stock-workspace">
    <nav className="asset-breadcrumb" aria-label="Breadcrumb"><Link href="/markets">Market map</Link><span>/</span><span>{asset.symbol}</span></nav>
    <header className="asset-profile stock-hero">
      <div className={`asset-profile-logo ${asset.kind}`}>{asset.logoUrl && !logoFailed ? <img src={asset.logoUrl} alt="" onError={() => setLogoFailed(true)} /> : <b>{(asset.underlyingTicker ?? asset.baseCoin).slice(0, 1)}</b>}</div>
      <div className="asset-profile-heading"><div className="eyebrow"><span className="eyebrow-line"/> TIDELIGHT · {asset.kind === "rtoken" ? "REALITY STOCK" : asset.kind === "rwa" ? "RWA MARKET" : "SPOT MARKET"}</div><h1>{asset.name}</h1><p>{asset.underlyingTicker ? `${asset.underlyingTicker} · ${asset.symbol}` : asset.symbol}<span>·</span>{asset.quoteCoin} spot pair</p></div>
      <div className="asset-profile-price"><b>${money(asset.lastPrice)}</b><span className={changeClass}>{change === null ? "Change unavailable" : `${change >= 0 ? "+" : ""}${(change * 100).toFixed(2)}% · 24h`}</span><small>BITGET · {asset.providerTimestamp ? new Date(asset.providerTimestamp).toLocaleString() : "TIMESTAMP UNAVAILABLE"}</small></div>
    </header>
    <nav className="stock-tabs" aria-label="Instrument views" role="tablist">{tabItems.map((item) => <button key={item.id} id={`tab-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} aria-controls={`panel-${item.id}`} onClick={() => setTab(item.id)}>{item.label}</button>)}<span className="stock-tab-spacer"/>{stock && <span className="stock-issuer-chip">{asset.underlyingTicker} · US EQUITY</span>}</nav>

    {tab === "chart" && <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" className="stock-tab-panel">
      <section className="stock-market-state"><MarketSessionIndicator session={asset.marketSession} status={asset.marketSessionStatus}/><button type="button" onClick={openSessionDetails}>Trading hours <span>↗</span></button></section>
      <div className="stock-stats-grid"><Stat label="24h change" value={change === null ? "—" : `${change >= 0 ? "+" : ""}${(change * 100).toFixed(2)}%`} tone={changeClass}/><Stat label="24h open" value={asset.open24h === null ? "—" : `$${money(asset.open24h)}`}/><Stat label="24h high" value={`$${money(asset.high24h)}`}/><Stat label="24h low" value={`$${money(asset.low24h)}`}/><Stat label="24h volume" value={asset.volume24h === null ? "—" : `${numberFmt.format(asset.volume24h)} ${asset.baseCoin}`}/><Stat label="Turnover · 24h" value={formatDollars(asset.turnover24h)}/><Stat label="Underlying" value={asset.underlyingTicker ?? "—"}/><Stat label="Weekend trading" value={asset.weekendTradable === null ? "Not provided" : asset.weekendTradable ? "Supported" : "Not supported"}/></div>
      <section className="asset-panel asset-chart-panel stock-chart-panel"><div className="asset-panel-head"><div><div className="eyebrow small-eyebrow">BITGET SPOT · OHLCV</div><h2 id="price-chart-title">Price history</h2></div><div className="asset-chart-actions"><div className="asset-intervals" role="group" aria-label="Chart interval">{intervals.map((item) => <button key={item.value} type="button" aria-pressed={interval === item.value} className={interval === item.value ? "selected" : ""} onClick={() => setInterval(item.value)}>{item.label}</button>)}</div>{asset ? <ChartShareButton symbol={asset.symbol} interval={interval} candles={candles} market="BITGET REALITY SPOT"/> : null}</div></div>{chartLoading ? <div className="asset-chart-empty" role="status">Loading Bitget candles…</div> : chartError ? <div className="asset-chart-empty" role="status">{chartError}</div> : <MarketChart candles={candles}/>}<div className="asset-chart-foot"><span>{candles.length ? `${candles.length} candles · ${interval}` : "Bitget public candle feed"}</span><span>{lastCandle ? `Last close $${money(lastCandle.close)}` : "No last close"}</span></div></section>
      <div className="asset-detail-grid stock-detail-grid"><section className="asset-panel"><div className="eyebrow small-eyebrow">INSTRUMENT REFERENCE</div><h2>Market specifications</h2><dl className="asset-facts"><div><dt>Asset class</dt><dd>{stock ? "Reality · tokenized US equity" : asset.kind === "rwa" ? "Bitget flagged RWA" : "Digital asset"}</dd></div><div><dt>Underlying ticker</dt><dd>{asset.underlyingTicker ?? "Not applicable"}</dd></div><div><dt>Tradable sessions</dt><dd>{asset.tradingSessions.length ? asset.tradingSessions.map((value) => value.replaceAll("_", " ")).join(" · ") : "Not provided"}</dd></div><div><dt>Observed candles</dt><dd>{firstCandle && lastCandle ? `${date(firstCandle.timestamp)} — ${date(lastCandle.timestamp)}` : "Awaiting candles"}</dd></div></dl></section><aside className="asset-panel stock-context-card"><div className="eyebrow small-eyebrow">CLEAR EYES, BETTER CONTEXT</div><h2>One instrument. Two markets.</h2><p>Tidelight tracks the Bitget tokenized market alongside public issuer filings. The underlying US equity market and this token market have separate hours, liquidity and pricing.</p><button type="button" onClick={openSessionDetails}>Explore session details <span>↗</span></button></aside></div>
    </div>}

    {tab === "company" && <div id="panel-company" role="tabpanel" aria-labelledby="tab-company" className="stock-tab-panel"><div className="research-toolbar"><div><span className="eyebrow small-eyebrow">ISSUER PROFILE · PRIMARY SOURCE</span><h2>Company overview</h2></div><div className="research-provenance"><b>SEC EDGAR</b><span>{research?.research?.retrievedAt ? `Updated ${new Date(research.research.retrievedAt).toLocaleString()}` : "Public company filings"}</span></div></div>{!research && <div className="research-empty" role="status">Loading issuer profile and reported history…</div>}{research?.status === "available" && research.research ? <>
      {research.warning && <div className="research-stale" role="status">Showing the last cached SEC filing data. {research.warning}</div>}
      <section className="company-overview-card"><div className="company-overview-copy"><span className="company-monogram">{asset.underlyingTicker?.slice(0, 1)}</span><div><h3>{research.research.companyName}</h3><p>{research.research.ticker} <span>·</span> {research.research.exchange ?? "Exchange not listed"}</p></div></div><p className="company-description">This issuer profile is assembled from SEC registrant metadata and reported filing facts. SEC source fields below remain distinct from Bitget’s token-market metadata.</p><div className="company-facts-grid"><div><span>Industry</span><b>{research.research.industry ?? "Not disclosed in source"}</b></div><div><span>Primary exchange</span><b>{research.research.exchange ?? "Not disclosed in source"}</b></div><div><span>Headquarters</span><b>{research.research.headquarters ?? "Not disclosed in source"}</b></div><div><span>Employees</span><b>{research.research.employeeCount?.toLocaleString() ?? "Not disclosed in source"}</b></div><div><span>SEC CIK</span><b>{research.research.cik}</b></div><div><span>Official website</span><b>{research.research.website ? <a href={research.research.website} target="_blank" rel="noreferrer">{research.research.website.replace(/^https:\/\//, "")} ↗</a> : "Not verified"}</b></div></div><a className="sec-source-link" href={research.research.sourceUrl} target="_blank" rel="noreferrer">Open SEC issuer record <span>↗</span></a></section>
      <section className="dividend-panel"><div className="research-toolbar compact"><div><span className="eyebrow small-eyebrow">AS REPORTED IN SEC FILINGS</span><h2>Dividend history</h2></div><span className="unit-note">Per-share amounts · USD</span></div>{research.research.dividends.length ? <div className="dividend-list">{research.research.dividends.map((item) => <div className="dividend-row" key={`${item.periodEnd}-${item.filed}-${item.amountPerShare}`}><div><b>${money(item.amountPerShare, 6)} per share</b><span>Period ending {date(item.periodEnd)}</span></div><div><small>Reported {date(item.filed)}</small><span>{item.unit}</span></div></div>)}</div> : <div className="research-empty short"><b>No per-share cash dividend facts found</b><span>The SEC XBRL submissions returned no compatible reported dividend-per-share facts for this issuer.</span></div>}<p className="filing-foot">Reported per-share amounts do not identify record, ex-dividend or payment dates.</p></section>
    </> : research ? <div className="research-empty"><b>{research.status === "unsupported" ? "SEC profile not available for this market" : "Issuer profile temporarily unavailable"}</b><span>{research?.reason ?? "Tidelight could not retrieve compatible SEC EDGAR issuer data. No unsupported company facts are substituted."}</span></div> : null}</div>}

    {tab === "financials" && <div id="panel-financials" role="tabpanel" aria-labelledby="tab-financials" className="stock-tab-panel"><div className="research-toolbar"><div><span className="eyebrow small-eyebrow">SEC XBRL · REPORTED VALUES</span><h2>Financial statements</h2><p className="research-subtitle">Filed company facts, linked to their reporting periods and SEC source.</p></div><div className="financial-period-toggle" role="group" aria-label="Reporting period"><button type="button" aria-pressed={!annual} className={!annual ? "selected" : ""} onClick={() => setAnnual(false)}>Quarterly</button><button type="button" aria-pressed={annual} className={annual ? "selected" : ""} onClick={() => setAnnual(true)}>Annual</button></div></div>{!research && <div className="research-empty" role="status">Loading SEC filing data…</div>}{research?.status === "available" && research.research ? <><FinancialRows research={research.research} annual={annual}/>{research.research.limitations?.length ? <p className="sec-filing-cutoff" role="note">{research.research.limitations.join(" ")}</p> : null}<AnalystTargetsCard targets={research.research.analystTargets}/><p className="sec-financial-source">Primary source: <a href={research.research.sourceUrl} target="_blank" rel="noreferrer">SEC EDGAR · CIK {research.research.cik} ↗</a><span>Updated {new Date(research.research.retrievedAt).toLocaleString()}</span></p></> : research ? <div className="research-empty"><b>{research.status === "unsupported" ? "SEC statements are not supported for this market" : "SEC filing data temporarily unavailable"}</b><span>{research.reason ?? "The public SEC XBRL feed did not return a compatible filing for this issuer."}</span></div> : null}</div>}

    <section className="asset-next-step stock-next-step"><div><div className="eyebrow small-eyebrow">THE TIDELIGHT RESEARCH DESK</div><h2>Put the move in context.</h2><p>Build an evidence-backed brief, or add this underlying company to your private radar.</p></div><div className="asset-next-actions"><Link href={`/research?symbol=${encodeURIComponent(asset.symbol)}`}>Research this market <span>↗</span></Link><Link href={`/watchlist?symbol=${encodeURIComponent(asset.underlyingTicker ?? asset.baseCoin)}`}>Open company radar <span>↗</span></Link></div></section>

    {sessionOpen && <div className="session-backdrop" role="presentation" onClick={() => setSessionOpen(false)}><section ref={sessionDialogRef} tabIndex={-1} className="session-sheet" role="dialog" aria-modal="true" aria-labelledby="session-title" onClick={(event) => event.stopPropagation()}><div className="session-sheet-grab"/><div className="session-sheet-head"><div><span className="eyebrow small-eyebrow">BITGET REALITY REFERENCE</span><h2 id="session-title">Trading session details</h2></div><button ref={sessionCloseRef} type="button" aria-label="Close session details" onClick={() => setSessionOpen(false)}>×</button></div><p>Underlying US equity hours and token-market availability are separate. Tidelight displays the schedule Bitget publishes for Reality markets; it does not imply underlying shares trade continuously.</p>{asset.marketSession ? <><div className="session-reference-meta"><span>Market</span><b>{asset.marketSession.market} · {asset.marketSession.daylightType ?? "provider timezone"}</b></div><div className="session-schedule">{asset.marketSession.schedule.map((item, index) => <div className="session-schedule-row" key={`${item.state}-${item.startTime}-${index}`}><i className={`session-swatch session-${item.state.toLowerCase().replaceAll("_", "-")}`}/><div><b>{item.state.replaceAll("_", " ")}</b><small>{item.timeZone}</small></div><strong>{item.startTime} <span>—</span> {item.endTime}</strong></div>)}</div></> : <div className="research-empty short"><b>{asset.marketSessionStatus === "unavailable" ? "Session schedule could not be refreshed" : "Session schedule not published"}</b><span>{asset.tradingSessions.length ? `Bitget still reports: ${asset.tradingSessions.join(" · ")}.` : "No session timetable is currently available from the market provider."}</span></div>}<div className="session-limits"><b>Market data note</b><span>Schedules and session labels are provider metadata. Token liquidity, pricing and execution may differ from the underlying exchange.</span></div></section></div>}
  </div>;
}
