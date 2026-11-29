import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import BriefLibrary, { type SavedBrief } from "@/app/ui/brief-library";
import { decisionRecordCompositeCursor } from "@/lib/decision-record";
import { getServerAuthState } from "@/lib/supabase/auth-user";
import "./briefs.css";

export const dynamic = "force-dynamic";
const libraryPageSize = 50;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function previewText(summary: unknown) {
  const value = asRecord(summary);
  const text = typeof value.summary === "string" ? value.summary : Array.isArray(value.assets)
    ? value.assets.slice(0, 3).map(asset => {
      const { ticker, summary } = asRecord(asset);
      return typeof summary === "string" ? [typeof ticker === "string" ? ticker.slice(0, 16) : "", summary.slice(0, 320)].filter(Boolean).join(" · ") : "";
    }).filter(Boolean).join(" ")
    : "";
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > 320 ? `${Array.from(compact).slice(0, 319).join("").trimEnd()}…` : compact;
}

function libraryHref(cursor: string | null) {
  return cursor ? `/briefs?${new URLSearchParams({ before: cursor })}` : "/briefs";
}

export default async function BriefsPage({ searchParams }: { searchParams: Promise<{ before?: string | string[] }> }) {
  const cursor = decisionRecordCompositeCursor((await searchParams).before);
  let earlier: string | null = null;
  let runs: SavedBrief[] | null = null;
  let failed = false;
  try {
    const auth = await getServerAuthState();
    failed = Boolean(auth.errorName && auth.errorName !== "AuthSessionMissingError" && (auth.errorStatus === null || auth.errorStatus === 429 || auth.errorStatus >= 500));
    if (auth.user) {
      let query = createAdminClient().from("research_runs")
        .select("id, question, status, summary, event_type, created_at").eq("user_id", auth.user.id);
      if (cursor) {
        const [createdAt, id] = cursor.split("~");
        query = query.or(`created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`);
      }
      const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(libraryPageSize + 1);
      if (error || !data) failed = true;
      else {
        const page = data.slice(0, libraryPageSize);
        const last = page.at(-1);
        if (data.length > libraryPageSize && last) earlier = decisionRecordCompositeCursor(`${last.created_at}~${last.id}`);
        runs = page.map(run => ({
          id: run.id,
          question: run.question,
          status: run.status,
          preview: previewText(run.summary),
          canRunAgain: run.event_type === "agent_flow",
          createdAt: run.created_at,
        }));
      }
    }
  } catch {
    failed = true;
  }

  return <div className="content-wrap inner-page briefs-page">
    <header className="page-heading compact-heading">
      <h1>Saved briefs</h1>
      <Link className="primary-link" href="/research">New research note <span aria-hidden="true">↗</span></Link>
    </header>
    {failed ? <section className="briefs-state">
      <h2 role="alert">Saved briefs could not be loaded.</h2>
      <a href={libraryHref(cursor)}>Try again</a>
    </section> : runs ? <>
      {!runs.length && cursor ? <section className="briefs-state"><h2>No more saved briefs.</h2></section>
        : <BriefLibrary key={cursor ?? "latest"} runs={runs} paged={Boolean(cursor || earlier)} />}
      {cursor || earlier ? <nav className="briefs-pagination" aria-label="Saved brief pages">
        {cursor ? <Link href="/briefs" prefetch={false}>Latest briefs</Link> : null}
        {earlier ? <Link href={libraryHref(earlier)} prefetch={false} rel="next">Older briefs <span aria-hidden="true">→</span></Link> : null}
      </nav> : null}
    </> : <section className="briefs-state">
      <h2>Sign in to view your saved briefs.</h2>
      <Link className="primary-link" href="/login?next=%2Fbriefs">Sign in to continue <span aria-hidden="true">↗</span></Link>
    </section>}
  </div>;
}
