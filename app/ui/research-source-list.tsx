"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/app/ui/language-provider";
import styles from "./research-source-list.module.css";

export type ResearchReference = {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string | null;
  snippet?: string;
  via?: "Public feeds" | "AgentKey" | "Issuer primary source" | "Official source" | "Independent reporting";
  review?: {
    snapshotAt: string;
    temporalStatus: "dated_by_snapshot" | "date_only_before_snapshot" | "undated";
    scope: string[];
    publisherPage: "issuer_excerpt_received" | "not_checked";
  };
};

export default function ResearchSourceList({ sources, macro = false }: { sources: ResearchReference[]; macro?: boolean }) {
  const { language, translate } = useLanguage();
  const chinese = language === "zh-CN";
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState("all");
  const search = useRef<HTMLInputElement>(null);
  const channels = Array.from(new Set(sources.map(source => source.via ?? "unrecorded")));
  const term = query.trim().toLocaleLowerCase(language);
  const filtered = sources.filter(source => {
    if (channel !== "all" && (source.via ?? "unrecorded") !== channel) return false;
    return [source.title, source.publisher].some(field => field?.toLocaleLowerCase(language).includes(term));
  });
  const filterActive = Boolean(query) || channel !== "all";
  const summary = chinese ? `查看 ${sources.length} 个来源` : `Inspect ${sources.length} ${sources.length === 1 ? "source" : "sources"}`;
  const count = chinese ? `显示 ${filtered.length} / ${sources.length} 个来源` : `Showing ${filtered.length} of ${sources.length} sources`;
  const dates = new Intl.DateTimeFormat(language, { dateStyle: "medium" });
  const dateTimes = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

  function clearFilters() {
    setQuery("");
    setChannel("all");
    search.current?.focus();
  }

  return (
    <details className={`flow-sources ${styles.panel}`}>
      <summary>{summary}</summary>
      {sources.length > 1 && (
        <>
          <div className={styles.filters}>
            <label>
              {chinese ? "搜索标题或发布者" : "Search title or publisher"}
              <input ref={search} type="search" value={query} onChange={event => setQuery(event.target.value)} />
            </label>
            {channels.length > 1 && (
              <label>
                {chinese ? "发现途径" : "Found via"}
                <select value={channel} onChange={event => setChannel(event.target.value)}>
                  <option value="all">{chinese ? "全部途径" : "All channels"}</option>
                  {channels.map(via => <option key={via} value={via}>{via === "unrecorded" ? (chinese ? "未记录" : "Unrecorded") : translate(via)}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className={styles.status}>
            <span role="status">{count}</span>
            {filterActive && <button type="button" onClick={clearFilters}>{chinese ? "重置筛选" : "Reset filters"}</button>}
          </div>
        </>
      )}
      {filtered.length ? (
        <ul className={styles.references} aria-label={chinese ? "研究来源" : "Research sources"}>
          {filtered.map((source, index) => {
            const timestamp = source.publishedAt ? Date.parse(source.publishedAt) : NaN;
            const excerpt = source.snippet?.trim() ?? "";
            const excerptCharacters = Array.from(excerpt);
            const excerptPreview = excerptCharacters.slice(0, 600).join("");
            return (
              <li key={`${source.url}-${index}`}>
                <div className={styles.byline}>
                  <strong>{source.publisher}</strong>
                  {source.publishedAt && Number.isFinite(timestamp) && <time dateTime={source.publishedAt}>{dates.format(timestamp)}</time>}
                  {source.via && <em className={styles.channel}>{translate(source.via)}</em>}
                </div>
                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title} <span aria-hidden="true">↗</span></a>
                {source.review ? <dl className={styles.review}>
                  <div><dt>{translate("Research snapshot")}</dt><dd><time dateTime={source.review.snapshotAt}>{dateTimes.format(Date.parse(source.review.snapshotAt))}</time></dd></div>
                  <div><dt>{translate("Publication timing")}</dt><dd>{translate(({ dated_by_snapshot: "Dated before snapshot", date_only_before_snapshot: "Date only before snapshot", undated: "Publication date unavailable" })[source.review.temporalStatus])}</dd></div>
                  <div><dt>{translate("Research scope")}</dt><dd>{source.review.scope.join(", ")} · {translate("query scope; relevance not independently reviewed")}</dd></div>
                  <div><dt>{translate("Publisher page")}</dt><dd>{translate(source.review.publisherPage === "issuer_excerpt_received" ? "Issuer page excerpt captured" : "Publisher page not checked")}</dd></div>
                  <div><dt>{translate("Period fit")}</dt><dd>{translate("not independently reviewed")}</dd></div>
                  {excerpt ? <div><dt>{translate("Quote match")}</dt><dd>{translate("not verified")}</dd></div> : null}
                </dl> : null}
                {excerpt ? <details className={styles.excerpt}>
                  <summary>{translate("Provider excerpt")}</summary>
                  <p className={styles.excerptText}>{excerptPreview}{excerptCharacters.length > 600 ? "…" : ""}</p>
                  <small className={styles.excerptNote}>{translate("Provider text is not independently checked against the publisher page or quote-matched.")}</small>
                </details> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.empty}>{sources.length
          ? (chinese ? "没有与筛选条件匹配的来源。" : "No sources match these filters.")
          : translate(macro ? "No source links were returned." : "No source links were returned; the trading gate remains closed.")}</p>
      )}
    </details>
  );
}
