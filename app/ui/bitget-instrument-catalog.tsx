"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguage } from "./language-provider";
import type { BitgetInstrumentCatalog } from "@/lib/bitget-instrument-catalog";
import { bitgetFundFocus } from "@/lib/bitget-fund-focus";
import { searchBitgetCatalog } from "@/lib/bitget-catalog-search";
import "./bitget-instrument-catalog.css";

type Surface = "market-map" | "strategy-lab" | "stocks-perpetual-desk";

const labels: Record<string, string> = {
  reality_token: "Reality spot token",
  stock_token: "Other stock token",
  us_stock_perpetual: "US stock perpetual",
  us_etf_perpetual: "US ETF perpetual",
};

const labelsZh: Record<string, string> = {
  reality_token: "Reality 现货代币",
  stock_token: "其他股票代币",
  us_stock_perpetual: "美股永续合约",
  us_etf_perpetual: "美国 ETF 永续合约",
};

function shortType(type: string, zh: boolean) {
  if (zh) return labelsZh[type] ?? "未分类的 Bitget 产品";
  return labels[type] ?? "Unclassified Bitget instrument";
}

function focusConflict(conflict: "index" | "issuer" | "symbolType", zh: boolean) {
  switch (conflict) {
    case "index": return zh ? "上线公告为标普 1500，ISIN 对应的基金跟踪标普 500。" : "The launch notice says S&P 1500. The fund identified by the ISIN tracks the S&P 500.";
    case "issuer": return zh ? "上线公告所列发行人为道富，ISIN 对应的发行人为景顺。" : "The launch notice names State Street. The ISIN identifies an Invesco fund.";
    case "symbolType": return zh ? "Bitget 的产品类型为 ETF，但代码类型为加密货币。" : "Bitget reports an ETF but marks the symbol type as “crypto”.";
  }
}

function observedTime(iso: string | null, zh: boolean) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return zh ? "暂无" : "Unavailable";
  const label = new Intl.DateTimeFormat(zh ? "zh-CN" : "en-GB", {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
  }).format(new Date(iso));
  return <time dateTime={iso} title={iso}>{label} UTC</time>;
}

function count(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function riskText(item: BitgetInstrumentCatalog["instruments"][number], zh: boolean) {
  const { instrument, sourceRecord } = item;
  const risks: string[] = [];
  if (zh && instrument.contract?.maxLeverage) risks.push(`Bitget 合约最高杠杆 · ${instrument.contract.maxLeverage}×`);
  else if (instrument.contract?.maxLeverage) risks.push(`Bitget contract max leverage · ${instrument.contract.maxLeverage}×`);
  else if (instrument.riskFlags.includes("leveraged")) risks.push(zh ? "杠杆产品" : "Leveraged product");
  if (zh && sourceRecord.underlyingExposure) risks.push(`标的 ETF 每日目标 · ${sourceRecord.underlyingExposure.dailyTarget} ${sourceRecord.underlyingExposure.direction === "long" ? "做多" : "反向"}`);
  else if (sourceRecord.underlyingExposure) risks.push(`Underlying ETF daily exposure · ${sourceRecord.underlyingExposure.dailyTarget} ${sourceRecord.underlyingExposure.direction}`);
  if (instrument.riskFlags.includes("inverse") && !sourceRecord.underlyingExposure) risks.push(zh ? "反向敞口" : "Inverse exposure");
  if (instrument.riskFlags.includes("tokenized")) risks.push(zh ? "代币化敞口" : "Tokenized exposure");
  if (instrument.riskFlags.includes("underlying_unverified")) risks.push(zh ? "标的尚未验证" : "Underlying unverified");
  if (instrument.contract?.isInverse === null && instrument.contract) risks.push(zh ? "永续合约未提供反向字段" : "Perp inverse field not reported");
  return risks;
}

function statusLabel(status: BitgetInstrumentCatalog["status"], zh: boolean) {
  switch (status) {
    case "available": return zh ? "当前快照" : "Current provider snapshot";
    case "partial": return zh ? "部分快照" : "Partial provider snapshot";
    case "stale": return zh ? "数据已过期，显示先前快照" : "Stale snapshot · prior observation retained";
    case "empty": return zh ? "Bitget 返回空目录" : "Bitget returned an empty catalog";
    default: return zh ? "目录暂不可用" : "Catalog unavailable";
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
  const [fundId, setFundId] = useState("");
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

  const { candidates, funds } = useMemo(() => {
    const catalog = payload?.instruments ?? [];
    const candidates = desk ? catalog.filter(row => includesSurface(row.instrument.instrumentType, surface)) : catalog;
    const funds = candidates.flatMap(row => {
      const focus = bitgetFundFocus(row);
      return focus ? [{ id: row.instrument.id, focus }] : [];
    });
    return { candidates, funds };
  }, [desk, payload, surface]);

  const rows = useMemo(() => {
    const selectedFund = funds.find(fund => fund.id === fundId);
    const filtered = fundId ? candidates.filter(row => row.instrument.id === selectedFund?.id) : candidates;
    const order = desk && (sort === "ascending" || sort === "descending") ? sort : "best_match";
    return searchBitgetCatalog(filtered, query, order);
  }, [candidates, desk, fundId, funds, query, sort]);

  const catalogError = zh ? "暂时无法获取 Bitget 产品目录。" : error;
  const heading = surface === "market-map" ? (zh ? "Bitget 产品目录" : "Bitget instrument catalog")
    : surface === "strategy-lab" ? (zh ? "研究产品目录" : "Catalog context for research")
      : (zh ? "永续合约目录" : "Perpetual listing context");

  return <section className={`bitget-catalog bitget-catalog-${surface}`} aria-labelledby={`bitget-catalog-title-${surface}`}>
    <header className="bitget-catalog-head">
      <h2 id={`bitget-catalog-title-${surface}`}>{heading}</h2>
      <button type="button" onClick={() => void load()} disabled={busy}>{busy ? (zh ? "更新中…" : "Checking…") : (zh ? "刷新目录" : "Refresh catalog")}</button>
    </header>
    <p className="bitget-catalog-intro">{zh ? "此目录仅供查阅。在 Bitget 上架并不代表可在 Tidelight 交易。" : "Read only. A Bitget listing does not grant trading access in Tidelight."}</p>
    {error && !payload ? <div className="bitget-catalog-message" role="alert">{catalogError} {zh ? "不显示示例或推测的产品。" : "No sample instruments or inferred listings are shown."}</div> : null}
    {!payload && !error ? <div className="bitget-catalog-message" role="status">{zh ? "正在加载 Bitget 产品和 Reality 参考数据…" : "Loading Bitget instrument and Reality reference feeds…"}</div> : null}
    {payload ? <>
      <div className={`bitget-catalog-status ${payload.status}`} role="status">
        <span>{statusLabel(payload.status, zh)}</span>
        <small>{zh ? "记录时间" : "Observed"} {observedTime(payload.observedAt, zh)}<br />{zh ? "来源时间" : "Provider"} {observedTime(payload.providerTimestamp, zh)}</small>
      </div>
      {error ? <p className="bitget-catalog-warning" role="alert">{catalogError}</p> : null}
      <div className="bitget-catalog-counts" aria-label={zh ? "已发现的产品数量" : "Discovered instrument counts"}>
        <div><b>{count(payload.coverage.realityTokens)}</b><span>{zh ? "Reality 现货代币" : "Reality spot tokens"}</span></div>
        <div><b>{count(payload.coverage.stockTokens)}</b><span>{zh ? "其他股票代币" : "Other stock tokens"}</span></div>
        <div><b>{count(payload.coverage.stockPerpetuals)}</b><span>{zh ? "美股永续合约" : "US stock perps"}</span></div>
        <div><b>{count(payload.coverage.etfPerpetuals)}</b><span>{zh ? "美国 ETF 永续合约" : "US ETF perps"}</span></div>
        <div><b>{count(payload.coverage.unclassified)}</b><span>{zh ? "未分类股票或 ETF" : "Unclassified stock / ETF"}</span></div>
      </div>
      {desk && <label className="contract-sort">
        {zh ? "排序方式" : "Sort contracts"}
        <select value={sort} onChange={event => { setSort(event.target.value); setVisibleCount(8); }}>
          <option value="type">{query.trim() ? (zh ? "最相关" : "Best match") : (zh ? "产品类型，然后按代码" : "Product type, then symbol")}</option>
          <option value="ascending">{zh ? "代码 A–Z" : "Symbol A–Z"}</option>
          <option value="descending">{zh ? "代码 Z–A" : "Symbol Z–A"}</option>
        </select>
      </label>}
      <div className="bitget-catalog-filters">
        <label className="bitget-catalog-search">
          <span>{zh ? "搜索" : "Search"}</span>
          <input type="search" value={query} onChange={event => { setQuery(event.target.value); setVisibleCount(8); }}
            placeholder={zh ? "代码、发行人或基金主题" : "Symbol, issuer or theme"} aria-label={zh ? "搜索已发现的 Bitget 产品" : "Search discovered Bitget instruments"} />
        </label>
        {(funds.length > 0 || fundId) && <label className="bitget-fund-filter">
          <span>{zh ? "基金主题" : "Fund focus"}</span>
          <select value={fundId} onChange={event => { setFundId(event.target.value); setVisibleCount(8); }}>
            <option value="">{zh ? "全部产品" : "All instruments"}</option>
            {fundId && !funds.some(fund => fund.id === fundId) && <option disabled value={fundId}>{zh ? "所选基金暂不可用" : "Selected fund unavailable"}</option>}
            {funds.map(({ id, focus }) => <option key={id} value={id}>{zh ? focus.labelZh : focus.label}</option>)}
          </select>
        </label>}
      </div>
      {payload.warnings.length ? <div className="bitget-catalog-warning" role="status">{payload.warnings.join(" ")}</div> : null}
      {!rows.length && desk && !error && payload.status !== "unavailable" && <div className="contract-empty" role="status">
        <EmptyContractGrid />
        <span>{(query.trim() || fundId) && payload.instruments.some(row => includesSurface(row.instrument.instrumentType, surface))
          ? (zh ? "没有符合搜索条件的合约。" : "No contracts match this search.")
          : (zh ? "当前目录中没有永续合约。" : "No perpetual contracts in this snapshot.")}</span>
      </div>}
      {!rows.length && !desk ? <div className="bitget-catalog-message" role="status">{payload.status === "empty"
        ? (zh ? "Bitget 未返回产品。" : "Bitget returned no instruments.")
        : (zh ? "没有符合当前筛选条件的产品。" : "No instruments match these filters.")}</div> : null}
      {rows.length > 0 && <div className="bitget-catalog-list">
        {rows.slice(0, visibleCount).map(row => {
          const { instrument, sourceRecord } = row;
          const fund = bitgetFundFocus(row);
          const risks = riskText(row, zh);
          const status = instrument.venueStatus ?? "not reported";
          const catalogEvidence = instrument.evidence.find(item => item.kind === "catalog");
          return <article className="bitget-catalog-row" key={instrument.id}>
            <div className="bitget-catalog-row-main"><div><b>{sourceRecord.fullName ?? instrument.underlying?.symbol ?? instrument.nativeInstrumentId}</b><small>{instrument.underlying?.symbol ? `${instrument.underlying.symbol} · ` : ""}{instrument.nativeInstrumentId}</small></div><span className="bitget-catalog-type">{shortType(instrument.instrumentType, zh)}</span></div>
            <div className="bitget-catalog-details">
              {fund && <span><small>{zh ? "基金主题" : "Fund focus"}</small><b>{zh ? fund.labelZh : fund.label}</b></span>}
              {(!fund || instrument.sector) && <span><small>{zh ? "行业" : "Sector"}</small><b>{instrument.sector?.name ?? (zh ? "Bitget 未提供" : "Not provided by Bitget")}</b></span>}
              <span><small>{zh ? "交易所状态" : "Venue status"}</small><b>{status}</b></span>
              <span><small>{zh ? "标的识别码" : "Underlying ID"}</small><b>{instrument.underlying?.assetId ?? (zh ? "未核实" : "Unverified")}</b></span>
            </div>
            {fund?.conflict && <p className="bitget-fund-conflict">{focusConflict(fund.conflict, zh)}</p>}
            <div className="bitget-catalog-risks">{risks.map(risk => <span key={risk}>{risk}</span>)}<span>{zh ? "交易资格尚未验证" : "Execution eligibility unverified"}</span></div>
            <footer>
              <span>{instrument.venueProductId} · {instrument.quoteCurrency ?? "quote unknown"}</span>
              {fund && <a href={fund.issuerUrl} target="_blank" rel="noreferrer">{fund.issuer} · {fund.ticker} ↗</a>}
              {catalogEvidence && <a href={catalogEvidence.sourceUrl} target="_blank" rel="noreferrer">{zh ? "Bitget 记录" : "Bitget record"} ↗</a>}
              {fund?.conflict && <a href={fund.listingUrl} target="_blank" rel="noreferrer">{zh ? "上线公告" : "Launch notice"} ↗</a>}
              {sourceRecord.underlyingExposure && <a href={sourceRecord.underlyingExposure.sourceUrl} target="_blank" rel="noreferrer">{zh ? "发行人风险说明" : "Issuer risk source"} ↗</a>}
              {sourceRecord.underlyingExposure && <Link href="/markets/compare/daily-reset" prefetch={false}>{zh ? "了解每日重置" : "How daily ETF resets work"} →</Link>}
            </footer>
          </article>;
        })}
      </div>}
      {rows.length > visibleCount ? <button className="bitget-catalog-more" type="button" onClick={() => setVisibleCount(current => current + 8)}>{zh ? "显示更多" : "Show more"} <span>{visibleCount} / {rows.length}</span></button> : null}
      <p className="bitget-catalog-footnote">{zh ? "基金主题来自发行人，不代表 Bitget 行业分类。合约杠杆与基金的每日目标不同。" : "Fund focus comes from the issuer, not Bitget’s sector data. Contract leverage is separate from an ETF’s daily target."}</p>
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
