"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguage } from "./language-provider";
import type { BitgetInstrumentCatalog } from "@/lib/bitget-instrument-catalog";
import "./bitget-instrument-catalog.css";

type Surface = "market-map" | "strategy-lab" | "stocks-perpetual-desk";

const labels: Record<string, string> = {
  reality_token: "Reality spot token",
  stock_token: "Other stock token",
  us_stock_perpetual: "US stock perpetual",
  us_etf_perpetual: "US ETF perpetual",
};

function shortType(type: string) {
  return labels[type] ?? "Unclassified Bitget instrument";
}

function count(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function riskText(item: BitgetInstrumentCatalog["instruments"][number]) {
  const { instrument, sourceRecord } = item;
  const risks: string[] = [];
  if (instrument.contract?.maxLeverage) risks.push(`Bitget contract max leverage · ${instrument.contract.maxLeverage}×`);
  else if (instrument.riskFlags.includes("leveraged")) risks.push("Leveraged product");
  if (sourceRecord.underlyingExposure) risks.push(`Underlying ETF daily exposure · ${sourceRecord.underlyingExposure.dailyTarget} ${sourceRecord.underlyingExposure.direction}`);
  if (instrument.riskFlags.includes("inverse") && !sourceRecord.underlyingExposure) risks.push("Inverse exposure");
  if (instrument.riskFlags.includes("tokenized")) risks.push("Tokenized exposure");
  if (instrument.riskFlags.includes("underlying_unverified")) risks.push("Underlying unverified");
  if (instrument.contract?.isInverse === null && instrument.contract) risks.push("Perp inverse field not reported");
  return risks;
}

function statusLabel(status: BitgetInstrumentCatalog["status"]) {
  switch (status) {
    case "available": return "Current provider snapshot";
    case "partial": return "Partial provider snapshot";
    case "stale": return "Stale snapshot · prior observation retained";
    case "empty": return "Bitget returned an empty catalog";
    default: return "Catalog unavailable";
  }
}

function includesSurface(type: string, surface: Surface) {
  if (surface !== "stocks-perpetual-desk") return true;
  return type === "us_stock_perpetual" || type === "us_etf_perpetual";
}

export default function BitgetInstrumentCatalog({ surface }: { surface: Surface }) {
  const desk = surface === "stocks-perpetual-desk";
  const zh = useLanguage().language === "zh-CN";
  const [sort, setSort] = useState("type");
  const [payload, setPayload] = useState<BitgetInstrumentCatalog | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(8);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/market/instrument-catalog", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok && body?.status !== "unavailable") throw new Error("Bitget instrument discovery is temporarily unavailable.");
      if (body && typeof body === "object") setPayload(body as BitgetInstrumentCatalog);
      setError(body?.status === "unavailable" ? "Bitget did not return a usable instrument catalog." : "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Bitget instrument discovery is temporarily unavailable.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = (payload?.instruments ?? []).filter(({ instrument, sourceRecord }) => {
      if (!includesSurface(instrument.instrumentType, surface)) return false;
      return !needle || [instrument.nativeInstrumentId, instrument.underlying?.symbol, sourceRecord.fullName, sourceRecord.baseCoin]
        .filter(Boolean).join(" ").toLowerCase().includes(needle);
    });
    if (!desk || sort === "type") return matches;
    const direction = sort === "ascending" ? 1 : -1;
    return matches.sort((a, b) => direction * a.instrument.nativeInstrumentId.localeCompare(b.instrument.nativeInstrumentId, "en"));
  }, [desk, payload, query, sort, surface]);

  const heading = surface === "market-map" ? "Discovered Bitget instruments" : surface === "strategy-lab" ? "Catalog context for research" : "Perpetual listing context";

  return <section className={`bitget-catalog bitget-catalog-${surface}`} aria-labelledby={`bitget-catalog-title-${surface}`}>
    <header className="bitget-catalog-head">
      <div><span className="eyebrow small-eyebrow">BITGET PUBLIC INSTRUMENTS · READ ONLY</span><h2 id={`bitget-catalog-title-${surface}`}>{heading}</h2></div>
      <button type="button" onClick={() => void load()} disabled={busy}>{busy ? "Checking…" : "Refresh catalog"}</button>
    </header>
    <p className="bitget-catalog-intro">The instrument list is discovered from Bitget’s public catalog. A venue listing does not grant Tidelight execution eligibility. Only classifications and risk details with provider or issuer evidence are shown.</p>
    {error && !payload ? <div className="bitget-catalog-message" role="alert">{error} No sample instruments or inferred listings are shown.</div> : null}
    {!payload && !error ? <div className="bitget-catalog-message" role="status">Loading Bitget instrument and Reality reference feeds…</div> : null}
    {payload ? <>
      <div className={`bitget-catalog-status ${payload.status}`} role="status"><span>{statusLabel(payload.status)}</span><small>Observed {payload.observedAt} · provider time {payload.providerTimestamp ?? "unavailable"}</small></div>
      {error ? <p className="bitget-catalog-warning" role="alert">{error}</p> : null}
      <div className="bitget-catalog-counts" aria-label="Discovered instrument counts">
        <div><b>{count(payload.coverage.realityTokens)}</b><span>Reality spot tokens</span></div>
        <div><b>{count(payload.coverage.stockTokens)}</b><span>Other stock tokens</span></div>
        <div><b>{count(payload.coverage.stockPerpetuals)}</b><span>US stock perps</span></div>
        <div><b>{count(payload.coverage.etfPerpetuals)}</b><span>US ETF perps</span></div>
        <div><b>{count(payload.coverage.unclassified)}</b><span>Unclassified stock / ETF</span></div>
      </div>
      {desk && <label className="contract-sort">
        {zh ? "排序方式" : "Sort contracts"}
        <select value={sort} onChange={event => { setSort(event.target.value); setVisibleCount(8); }}>
          <option value="type">{zh ? "产品类型，然后按代码" : "Product type, then symbol"}</option>
          <option value="ascending">{zh ? "代码 A–Z" : "Symbol A–Z"}</option>
          <option value="descending">{zh ? "代码 Z–A" : "Symbol Z–A"}</option>
        </select>
      </label>}
      <label className="bitget-catalog-search"><span>SEARCH THE DISCOVERED CATALOG</span><input value={query} onChange={event => { setQuery(event.target.value); setVisibleCount(8); }} placeholder="Symbol, underlying, or issuer" aria-label="Search discovered Bitget instruments" /></label>
      {payload.warnings.length ? <div className="bitget-catalog-warning" role="status">{payload.warnings.join(" ")}</div> : null}
      {!rows.length && desk && !error && payload.status !== "unavailable" && <div className="contract-empty" role="status">
        <EmptyContractGrid />
        <span>{query.trim() && payload.instruments.some(row => includesSurface(row.instrument.instrumentType, surface))
          ? (zh ? "没有符合搜索条件的合约。" : "No contracts match this search.")
          : (zh ? "当前目录中没有永续合约。" : "No perpetual contracts in this snapshot.")}</span>
      </div>}
      {!rows.length && !desk ? <div className="bitget-catalog-message">{payload.status === "empty" ? "Bitget returned no instrument rows. The catalog remains read only until a non-empty feed is available." : "No discovered Bitget instruments match this search."}</div> : null}
      {rows.length > 0 && <div className="bitget-catalog-list">
        {rows.slice(0, visibleCount).map(({ instrument, sourceRecord }) => {
          const risks = riskText({ instrument, sourceRecord });
          const status = instrument.venueStatus ?? "not reported";
          const catalogEvidence = instrument.evidence.find(item => item.kind === "catalog");
          return <article className="bitget-catalog-row" key={instrument.id}>
            <div className="bitget-catalog-row-main"><div><b>{sourceRecord.fullName ?? instrument.underlying?.symbol ?? instrument.nativeInstrumentId}</b><small>{instrument.underlying?.symbol ? `${instrument.underlying.symbol} · ` : ""}{instrument.nativeInstrumentId}</small></div><span className="bitget-catalog-type">{shortType(instrument.instrumentType)}</span></div>
            <div className="bitget-catalog-details"><span><small>SECTOR</small><b>{instrument.sector?.name ?? "Not provided by Bitget"}</b></span><span><small>VENUE STATUS</small><b>{status}</b></span><span><small>UNDERLYING ID</small><b>{instrument.underlying?.assetId ?? "Unverified"}</b></span></div>
            <div className="bitget-catalog-risks">{risks.map(risk => <span key={risk}>{risk}</span>)}<span>Execution eligibility unverified</span></div>
            <footer><span>{instrument.venueProductId} · {instrument.quoteCurrency ?? "quote unknown"}</span>{catalogEvidence ? <a href={catalogEvidence.sourceUrl} target="_blank" rel="noreferrer">Bitget record ↗</a> : null}{sourceRecord.underlyingExposure ? <a href={sourceRecord.underlyingExposure.sourceUrl} target="_blank" rel="noreferrer">Issuer risk source ↗</a> : null}</footer>
          </article>;
        })}
      </div>}
      {rows.length > visibleCount ? <button className="bitget-catalog-more" type="button" onClick={() => setVisibleCount(current => current + 8)}>Show 8 more <span>{visibleCount} of {rows.length}</span></button> : null}
      <p className="bitget-catalog-footnote">Sectors are blank when Bitget provides no classification. Perpetual max leverage is venue reported; inverse tags refer only to verified underlying ETF exposure. This catalog does not change Strategy Lab or desk eligibility.</p>
    </> : null}
  </section>;
}

function EmptyContractGrid() {
  return <svg aria-hidden="true" viewBox="0 0 112 64" width="112" height="64" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path opacity=".4" d="M5 10h67v41H5zM5 24h67M5 37h67M23 10v41M44 10v41" />
      <path d="M10 17h8m10 0h11m-29 14h8m10 0h8m-26 13h8m10 0h11M49 17h12M49 31h8M49 44h11" />
      <circle cx="80" cy="32" r="17" fill="var(--terminal-surface)" />
      <path strokeWidth="3" d="m92 44 13 13M73 32h14" />
    </svg>;
}
