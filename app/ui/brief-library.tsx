"use client";

import { EmptyFolio } from "./research-index";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { restoreSavedBriefs, searchSavedBriefs } from "@/app/briefs/actions";
import { useBriefReturn } from "@/app/ui/brief-return-provider";
import { useLanguage } from "@/app/ui/language-provider";
import { briefFilters, briefLibraryHref, briefSearchLimit, type BriefResults, type BriefSearch, type SavedBrief } from "@/lib/saved-briefs";

const pageSize = 6;

function briefStatusLabel(status: string) {
  if (status === "complete") return "Complete";
  if (status === "failed") return "Needs review";
  if (["queued", "collecting", "analyzing"].includes(status)) return "In progress";
  return "Status unavailable";
}

function BriefCards({ runs, search, target }: { runs: SavedBrief[]; search: BriefSearch; target?: string }) {
  const { language, translate } = useLanguage();
  const navigation = useBriefReturn();
  const [visible, setVisible] = useState(() => Math.max(pageSize, Math.ceil((runs.findIndex(run => run.id === target) + 1) / pageSize) * pageSize));
  const date = new Intl.DateTimeFormat(language === "zh-CN" ? "zh-CN" : "en-US", { dateStyle: "medium", timeZone: "UTC" });
  return <>
    <div className="briefs-grid" id="saved-brief-history">
      {runs.slice(0, visible).map(run => <article className="briefs-card" key={run.id}>
        <div className="briefs-meta">
          <span>{translate(briefStatusLabel(run.status))}</span>
          <time dateTime={run.createdAt}>{date.format(new Date(run.createdAt))}</time>
        </div>
        <h2>{run.question}</h2>
        {run.preview ? <p>{run.preview}</p> : null}
        <div className="briefs-actions">
          <Link prefetch={false} href={`/decisions/${encodeURIComponent(run.id)}`}
            data-brief-record={run.id} onNavigate={() => navigation?.open({ runId: run.id, search, scrollY: window.scrollY })}>
            {translate("Open decision record")} <span aria-hidden="true">↗</span>
          </Link>
          {run.canRunAgain ? <Link prefetch={false} href={`/flow?question=${encodeURIComponent(run.question)}`}>{translate("Run again")}</Link> : null}
        </div>
      </article>)}
    </div>
    {runs.length > pageSize ? <button type="button" className="briefs-more" aria-controls="saved-brief-history"
      onClick={() => setVisible(count => count >= runs.length ? pageSize : count + pageSize)}>
      {translate(visible >= runs.length ? "Show fewer briefs" : "Show more briefs")}
    </button> : null}
  </>;
}

export default function BriefLibrary({ initial }: { initial: BriefResults }) {
  const navigation = useBriefReturn();
  const pathname = usePathname();
  const { translate } = useLanguage();
  const [restoring, setRestoring] = useState(false);
  const [returned, setReturned] = useState<{ results: BriefResults; target: string; scrollY: number; visit: number } | null>(null);

  useEffect(() => {
    if (pathname !== "/briefs" || !navigation?.ownerId) return;
    const ownerId = navigation.ownerId;
    let active = true;
    const timer = window.setTimeout(async () => {
      const previous = navigation.take();
      if (!previous) return;
      setRestoring(true);
      const results = await restoreSavedBriefs(ownerId, previous.runId, previous.search)
        .catch((): BriefResults => ({ kind: "error", search: previous.search }));
      if (active) {
        setReturned(value => ({ results, target: previous.runId, scrollY: previous.scrollY, visit: (value?.visit ?? 0) + 1 }));
        setRestoring(false);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [navigation, pathname]);

  if (restoring) return <p role="status" className="briefs-count">{translate("Searching saved briefs…")}</p>;
  return <BriefLibraryForm key={returned?.visit ?? 0} initial={returned?.results ?? initial} target={returned?.target} scrollY={returned?.scrollY} />;
}

function BriefLibraryForm({ initial, target, scrollY }: { initial: BriefResults; target?: string; scrollY?: number }) {
  const { translate } = useLanguage();
  const [results, submit, pending] = useActionState(searchSavedBriefs, initial, briefLibraryHref(initial.search.before));
  const [term, setTerm] = useState(initial.search.term);
  const [status, setStatus] = useState(initial.search.status);
  const search = results.search;
  const filtered = Boolean(search.term || search.status !== "all");
  const usePageLinks = !target && !filtered && search.before === initial.search.before;
  const ready = results.kind === "ready";
  const earlier = ready ? results.earlier : null;
  const count = ready ? results.runs.length : 0;
  const resultCount = count === 1 ? "1 brief on this page" : `${count} briefs on this page`;
  const library = useRef<HTMLElement>(null);
  const resultsFocus = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      const link = library.current?.querySelector<HTMLAnchorElement>(`[data-brief-record="${CSS.escape(target)}"]`);
      if (link) {
        window.scrollTo({ top: scrollY ?? 0, behavior: "instant" });
        link.focus({ preventScroll: true });
        link.scrollIntoView({ block: "nearest" });
      } else {
        resultsFocus.current?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollY, target]);

  if (results.kind === "signed-out") return <section className="briefs-state">
    <h2>{translate("Sign in to view your saved briefs.")}</h2>
    <Link className="primary-link" href={`/login?next=${encodeURIComponent(briefLibraryHref(initial.search.before))}`}>{translate("Sign in to continue")} <span aria-hidden="true">↗</span></Link>
  </section>;

  if (!target && ready && !results.runs.length && !filtered && !search.before && !initial.search.before) return <section className="briefs-state">
    <EmptyFolio />
    <h2>{translate("No saved briefs yet.")}</h2>
    <Link href="/research">{translate("Go to research desk")} <span aria-hidden="true">↗</span></Link>
  </section>;

  return <section className="briefs-library" aria-label={translate("Saved briefs")} ref={library}>
    <form className="briefs-toolbar" role="search" aria-label={translate("Saved briefs")} action={submit}>
      <input name="term" type="search" value={term} onChange={event => setTerm(event.target.value)} maxLength={briefSearchLimit}
        placeholder={translate("Search saved briefs")} aria-label={translate("Search saved briefs")} />
      <select name="status" value={status} aria-label={translate("Filter briefs")} onChange={event => {
        const next = briefFilters.find(([key]) => key === event.target.value);
        if (next) setStatus(next[0]);
      }}>
        {briefFilters.map(([key, label]) => <option key={key} value={key}>{translate(label)}</option>)}
      </select>
      <button type="submit" disabled={pending}>{translate("Search")}</button>
    </form>
    <div role="status" className="briefs-count" tabIndex={-1} ref={resultsFocus}>
      {pending ? translate("Searching saved briefs…") : count ? translate(resultCount) : target ? translate(ready ? "No matching briefs." : "Saved briefs could not be loaded.") : null}
    </div>
    {ready && results.runs.length
      ? <BriefCards key={JSON.stringify(search)} runs={results.runs} search={search} target={target} />
      : <section className="briefs-state">
          <h2 role={ready ? undefined : "alert"}>{translate(!ready ? "Saved briefs could not be loaded." : search.before ? "No more saved briefs." : "No matching briefs.")}</h2>
          {!ready ? <form action={submit}>
            <input type="hidden" name="term" value={search.term} />
            <input type="hidden" name="status" value={search.status} />
            <button name="before" value={search.before ?? ""} type="submit" disabled={pending}>{translate("Try again")}</button>
          </form> : null}
        </section>}
    {filtered || search.before || earlier ? <nav className="briefs-pagination" aria-label={translate("Saved brief pages")}>
      {filtered ? <form action={submit}>
        <button type="submit" onClick={() => { setTerm(""); setStatus("all"); }} disabled={pending}>{translate("Clear filters")}</button>
      </form> : null}
      {usePageLinks ? <>
        {search.before ? <Link href="/briefs" prefetch={false}>{translate("Latest briefs")}</Link> : null}
        {earlier ? <Link href={briefLibraryHref(earlier)} prefetch={false} rel="next">{translate("Older briefs")} <span aria-hidden="true">→</span></Link> : null}
      </> : search.before || earlier ? <form className="briefs-search-pages" action={submit}>
        <input type="hidden" name="term" value={search.term} />
        <input type="hidden" name="status" value={search.status} />
        {search.before ? <button type="submit" name="before" value="" disabled={pending}>{translate("Latest briefs")}</button> : null}
        {earlier ? <button type="submit" name="before" value={earlier} disabled={pending}>{translate("Older briefs")} <span aria-hidden="true">→</span></button> : null}
      </form> : null}
    </nav> : null}
  </section>;
}
