import { decisionRecordCompositeCursor } from "./decision-record.ts";

export type SavedBrief = { id: string; question: string; status: string; preview: string; canRunAgain: boolean; createdAt: string };
export const briefFilters = [["all", "All statuses"], ["complete", "Complete"], ["progress", "In progress"], ["failed", "Needs review"]] as const;
export type BriefStatusFilter = typeof briefFilters[number][0];
export type BriefSearch = { term: string; status: BriefStatusFilter; before: string | null };
export type BriefResults = { kind: "ready"; search: BriefSearch; runs: SavedBrief[]; earlier: string | null }
  | { kind: "signed-out" | "error"; search: BriefSearch };

export const briefSearchLimit = 64;
export const briefPageSize = 50;

export function readBriefSearch(term: unknown, status: unknown, before: unknown): BriefSearch {
  const normalized = typeof term === "string" ? term.replace(/[\p{Cc}\s]+/gu, " ").trim() : "";
  return {
    term: Array.from(normalized).slice(0, briefSearchLimit).join(""),
    status: briefFilters.find(([key]) => key === status)?.[0] ?? "all",
    before: typeof before === "string" ? decisionRecordCompositeCursor(before) : null,
  };
}

export function briefLibraryHref(before: string | null) {
  return before ? `/briefs?${new URLSearchParams({ before })}` : "/briefs";
}

const searchFields = [
  "question", "summary->>summary",
  "summary->assets->0->>ticker", "summary->assets->0->>summary",
  "summary->assets->1->>ticker", "summary->assets->1->>summary",
  "summary->assets->2->>ticker", "summary->assets->2->>summary",
];

export function briefSearchFilter(term: string) {
  const literalPattern = term.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  const quotedOperand = JSON.stringify(literalPattern);
  return searchFields.map(field => `${field}.imatch.${quotedOperand}`).join(",");
}

export function briefStatusValues(status: BriefStatusFilter): string[] | null {
  if (status === "all") return null;
  return status === "progress" ? ["queued", "collecting", "analyzing"] : [status];
}
