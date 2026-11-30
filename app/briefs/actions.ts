"use server";

import { loadSavedBriefs } from "@/lib/saved-briefs-server";
import { readBriefSearch, type BriefResults } from "@/lib/saved-briefs";

export async function searchSavedBriefs(_previous: BriefResults, formData: FormData): Promise<BriefResults> {
  return loadSavedBriefs(readBriefSearch(formData.get("term"), formData.get("status"), formData.get("before")));
}
