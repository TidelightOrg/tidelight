import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerAuthState } from "@/lib/supabase/auth-user";
import { decisionRecordCompositeCursor } from "@/lib/decision-record";
import { briefPageSize, briefSearchFilter, briefStatusValues, type BriefResults, type BriefSearch } from "@/lib/saved-briefs";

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

export async function loadSavedBriefs(search: BriefSearch, expectedOwnerId?: string): Promise<BriefResults> {
  try {
    const auth = await getServerAuthState();
    if (!auth.user) {
      const failed = auth.errorName && auth.errorName !== "AuthSessionMissingError" &&
        (auth.errorStatus === null || auth.errorStatus === 429 || auth.errorStatus >= 500);
      return { kind: failed ? "error" : "signed-out", search };
    }
    if (expectedOwnerId !== undefined && auth.user.id !== expectedOwnerId) {
      return { kind: "signed-out", search: { term: "", status: "all", before: null } };
    }

    let query = createAdminClient().from("research_runs")
      .select("id, question, status, summary, event_type, created_at").eq("user_id", auth.user.id);
    const statuses = briefStatusValues(search.status);
    if (statuses) query = query.in("status", statuses);
    if (search.term) query = query.or(briefSearchFilter(search.term));
    if (search.before) {
      const [createdAt, id] = search.before.split("~");
      query = query.or(`created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`);
    }
    const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(briefPageSize + 1);
    if (error || !data) return { kind: "error", search };

    const visible = data.slice(0, briefPageSize);
    const last = visible.at(-1);
    return {
      kind: "ready",
      search,
      earlier: data.length > briefPageSize && last ? decisionRecordCompositeCursor(`${last.created_at}~${last.id}`) : null,
      runs: visible.map(run => ({
        id: run.id,
        question: run.question,
        status: run.status,
        preview: previewText(run.summary),
        canRunAgain: run.event_type === "agent_flow",
        createdAt: run.created_at,
      })),
    };
  } catch {
    return { kind: "error", search };
  }
}
