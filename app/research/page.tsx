import { redirect } from "next/navigation";
import ResearchWorkspace from "@/app/ui/research-workspace";
import { resolveResearchEntry } from "@/lib/research-entry";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Company research · Tidelight",
  description: "Ask a question about a company, add a public source, and review what it says.",
};

export default async function ResearchPage({ searchParams }: { searchParams: Promise<{ symbol?: string | string[]; question?: string | string[]; q?: string | string[] }> }) {
  const entry = resolveResearchEntry(await searchParams);
  if (entry.kind === "redirect") redirect(entry.location);

  return <div className="content-wrap dashboard-page">
    <ResearchWorkspace
      qwenAvailable={Boolean(process.env.BITGET_QWEN_API_KEY)}
      initialQuestion={entry.question}
      initialCompany={entry.ticker ?? undefined}
    />
  </div>;
}
