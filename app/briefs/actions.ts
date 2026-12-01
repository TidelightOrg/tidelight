"use server";

import { loadSavedBriefs } from "@/lib/saved-briefs-server";
import { readBriefSearch, type BriefResults, type BriefSearch } from "@/lib/saved-briefs";

export async function searchSavedBriefs(_previous: BriefResults, formData: FormData): Promise<BriefResults> {
  return loadSavedBriefs(readBriefSearch(formData.get("term"), formData.get("status"), formData.get("before")));
}

export async function restoreSavedBriefs(ownerId: string, runId: string, previous: BriefSearch): Promise<BriefResults> {
  const search = readBriefSearch(previous?.term, previous?.status, previous?.before);
  if (!ownerId || typeof ownerId !== "string") return { kind: "signed-out", search: readBriefSearch(null, null, null) };
  const result = await loadSavedBriefs(search, ownerId);
  if (result.kind === "ready" && search.before && !result.runs.some(run => run.id === runId)) {
    return loadSavedBriefs({ ...search, before: null }, ownerId);
  }
  return result;
}
