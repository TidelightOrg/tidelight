"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/app/ui/language-provider";

export type SavedBrief = { id: string; question: string; status: string; preview: string; canRunAgain: boolean; createdAt: string };

const filters = [["all", "All"], ["complete", "Complete"], ["progress", "In progress"], ["failed", "Needs review"]] as const;
const pageSize = 6;

function briefStatus(status: string) {
  if (status === "complete") return { filter: "complete", label: "Complete" };
  if (status === "failed") return { filter: "failed", label: "Needs review" };
  if (["queued", "collecting", "analyzing"].includes(status)) return { filter: "progress", label: "In progress" };
  return { filter: "all", label: "Status unavailable" };
}

export default function BriefLibrary({ runs, paged }: { runs: SavedBrief[]; paged: boolean }) {
  const { language, translate } = useLanguage();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<typeof filters[number][0]>("all");
  const [visible, setVisible] = useState(pageSize);
  const term = query.trim().toLowerCase();
  const filtered = runs.filter(run =>
    (status === "all" || briefStatus(run.status).filter === status) &&
    `${run.question} ${run.preview}`.toLowerCase().includes(term),
  );
  const date = new Intl.DateTimeFormat(language === "zh-CN" ? "zh-CN" : "en-US", { dateStyle: "medium", timeZone: "UTC" });

  if (!runs.length) return <section className="briefs-state">
    <h2>{translate("No saved briefs yet.")}</h2>
    <Link href="/research">{translate("Go to research desk")} <span aria-hidden="true">↗</span></Link>
  </section>;

  return <section className="briefs-library" aria-label={translate("Saved briefs")}>
    <div className="briefs-toolbar">
      <input type="search" value={query} onChange={event => { setQuery(event.target.value); setVisible(pageSize); }}
        placeholder={translate(paged ? "Search this page" : "Search saved briefs")} aria-label={translate("Search saved briefs")}
        aria-describedby={paged ? "briefs-page-filter-scope" : undefined} />
      <div className="briefs-filters" role="group" aria-label={translate("Filter briefs")}>
        {filters.map(([key, label]) => <button type="button" key={key} aria-pressed={status === key}
          onClick={() => { setStatus(key); setVisible(pageSize); }}>{translate(label)}</button>)}
      </div>
      <span role="status" className="briefs-count">{translate(paged ? `${filtered.length} of ${runs.length} briefs on this page` : `${filtered.length} of ${runs.length} saved briefs`)}</span>
      {paged ? <span id="briefs-page-filter-scope" className="sr-only">{translate("Search and filters apply to this page.")}</span> : null}
    </div>
    <div className="briefs-grid" id="saved-brief-history">
      {filtered.slice(0, visible).map(run => <article className="briefs-card" key={run.id}>
        <div className="briefs-meta">
          <span>{translate(briefStatus(run.status).label)}</span>
          <time dateTime={run.createdAt}>{date.format(new Date(run.createdAt))}</time>
        </div>
        <h2>{run.question}</h2>
        {run.preview ? <p>{run.preview}</p> : null}
        <div className="briefs-actions">
          <Link prefetch={false} href={`/decisions/${encodeURIComponent(run.id)}`}>{translate("Open decision record")} <span aria-hidden="true">↗</span></Link>
          {run.canRunAgain ? <Link prefetch={false} href={`/flow?question=${encodeURIComponent(run.question)}`}>{translate("Run again")}</Link> : null}
        </div>
      </article>)}
    </div>
    {!filtered.length ? <div className="briefs-state">
      <h2>{translate("No matching briefs.")}</h2>
      <button type="button" onClick={() => { setQuery(""); setStatus("all"); setVisible(pageSize); }}>{translate("Clear filters")}</button>
    </div> : null}
    {filtered.length > pageSize ? <button type="button" className="briefs-more" aria-controls="saved-brief-history"
      onClick={() => setVisible(count => count >= filtered.length ? pageSize : count + pageSize)}>
      {translate(visible >= filtered.length ? "Show fewer briefs" : "Show more briefs")}
    </button> : null}
  </section>;
}
