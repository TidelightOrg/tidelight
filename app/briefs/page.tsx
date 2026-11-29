import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import BriefLibrary, { type SavedBrief } from "@/app/ui/brief-library";
import { getServerAuthState } from "@/lib/supabase/auth-user";
import "./briefs.css";

export const dynamic = "force-dynamic";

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

export default async function BriefsPage() {
  let runs: SavedBrief[] | null = null;
  let failed = false;
  try {
    const auth = await getServerAuthState();
    failed = Boolean(auth.errorName && auth.errorName !== "AuthSessionMissingError" && (auth.errorStatus === null || auth.errorStatus === 429 || auth.errorStatus >= 500));
    if (auth.user) {
      const { data, error } = await createAdminClient().from("research_runs")
        .select("id, question, status, summary, event_type, created_at")
        .eq("user_id", auth.user.id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(50);
      if (error || !data) failed = true;
      else runs = data.map(run => ({
        id: run.id,
        question: run.question,
        status: run.status,
        preview: previewText(run.summary),
        canRunAgain: run.event_type === "agent_flow",
        createdAt: run.created_at,
      }));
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
      <a href="/briefs">Try again</a>
    </section> : runs ? <BriefLibrary runs={runs} /> : <section className="briefs-state">
      <h2>Sign in to view your saved briefs.</h2>
      <Link className="primary-link" href="/login?next=%2Fbriefs">Sign in to continue <span aria-hidden="true">↗</span></Link>
    </section>}
  </div>;
}
