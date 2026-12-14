import { ResearchIndex } from "@/app/ui/research-index";
import Link from "next/link";
import BriefLibrary from "@/app/ui/brief-library";
import { loadSavedBriefs } from "@/lib/saved-briefs-server";
import { readBriefSearch } from "@/lib/saved-briefs";
import "./briefs.css";

export const dynamic = "force-dynamic";

export default async function BriefsPage({ searchParams }: { searchParams: Promise<{ before?: string | string[] }> }) {
  const search = readBriefSearch(null, null, (await searchParams).before);
  const initial = await loadSavedBriefs(search);

  return <div className="content-wrap inner-page briefs-page">
    <ResearchIndex current="/briefs" />
    <header className="page-heading compact-heading">
      <h1>Saved briefs</h1>
      <Link className="primary-link" href="/research">New research note <span aria-hidden="true">↗</span></Link>
    </header>
    <BriefLibrary key={search.before ?? "latest"} initial={initial} />
  </div>;
}
