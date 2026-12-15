"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "./language-provider";
import { useExperience } from "./theme-provider";
import styles from "./watchlist-board.module.css";

export function WatchFolder() {
  return <svg className={styles.folder} viewBox="0 0 204 140" fill="none" aria-hidden="true">
    <path d="M15 123h174" stroke="currentColor" opacity=".35"/>
    <path d="M30 114 19 36h54l12 11h81l12 67Z" fill="#286b62" stroke="#70c7ae"/>
    <g transform="rotate(-11 91 67)">
      <rect x="53" y="17" width="86" height="94" rx="5" fill="#a2deca" stroke="#0d514b"/>
      <path d="M64 30h60M64 39h42" stroke="#317b71" strokeWidth="3"/>
    </g>
    <g transform="rotate(8 112 74)">
      <rect x="73" y="23" width="86" height="88" rx="5" fill="#fffae9" stroke="#0d514b"/>
      <path d="M84 40h34M84 49h42M84 58h24" stroke="#45857a" strokeWidth="3"/>
      <path d="M133 23v34l8-8 8 8V23Z" fill="#ed9a43"/>
    </g>
    <path d="M30 114 43 66h67l11 10h65l-13 38Z" fill="#64c8ad" stroke="#124f46" strokeLinejoin="round"/>
    <path d="M52 82h31M50 89h16" stroke="#124f46" strokeWidth="3"/>
  </svg>;
}

type Example = { symbol: string; company_name: string; field?: string };

export default function WatchlistPreview({ items }: { items: Example[] }) {
  const mini = useExperience().mode === "mini";
  const zh = useLanguage().language === "zh-CN";
  const [symbol, setSymbol] = useState("");
  const selected = items.find(item => item.symbol === symbol) ?? items[0];
  return <section className={styles.preview}>
    {selected && <fieldset className={styles.examples}>
      <legend>{zh ? "选择公司示例" : "Choose a sample company"}</legend>
      {items.map(item => <label key={item.symbol}>
        <input type="radio" name="watch-example" value={item.symbol} checked={selected === item} onChange={() => setSymbol(item.symbol)} />
        <strong>{item.symbol}</strong>
        {!mini && <span>{item.company_name}</span>}
      </label>)}
    </fieldset>}
    <div className={styles.file}>
      <WatchFolder />
      <div>
        <p>{zh ? "访客预览 · 未保存" : "Guest preview · Nothing saved"}</p>
        <div role="status" aria-atomic="true">
          <h2>{selected?.company_name ?? (zh ? "暂无示例" : "No examples available")}</h2>
          {selected && <span>{selected.symbol} · {selected.field}</span>}
        </div>
        {selected && <Link href={`/research?symbol=${encodeURIComponent(selected.symbol)}`}>
          {zh ? "研究" : "Research"} {selected.symbol} <span aria-hidden="true">→</span>
        </Link>}
      </div>
    </div>
    <div className={styles.guide}>
      <h2>{zh ? "如何关注公司" : "How to follow a company"}</h2>
      <p>{zh ? "在市场地图中搜索公司代码，确认发行人。登录后，在关注列表中输入完整的 Bitget 现货交易对并选择添加。" : "Search Market Map for the ticker and confirm the issuer. After signing in, enter the full Bitget spot pair in Watchlist and choose Add."}</p>
      <Link href="/markets#universe-title">{zh ? "查找现货交易对" : "Find a spot pair"}</Link>
      <Link href="/login?next=%2Fwatchlist">{zh ? "登录以保存" : "Sign in to save"}</Link>
    </div>
  </section>;
}
