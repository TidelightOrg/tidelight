import type { EvidenceGraph } from "@/lib/evidence-graph";
import type { ResearchReference } from "@/app/ui/research-source-list";

function canonicalUrl(value: string) {
  try { return new URL(value).toString(); }
  catch { return value; }
}

export function withEvidenceGraphExcerpts(sources: ResearchReference[], graph?: EvidenceGraph): ResearchReference[] {
  if (!graph) return sources;

  const sourceUrls = new Map<string, string>();
  for (const node of graph.nodes) {
    if (node.type === "source") sourceUrls.set(node.id, canonicalUrl(node.url));
  }

  const excerptsByUrl = new Map<string, string>();
  for (const node of graph.nodes) {
    if (node.type !== "passage" || !node.text.trim()) continue;
    const url = sourceUrls.get(node.sourceId);
    if (url && !excerptsByUrl.has(url)) excerptsByUrl.set(url, node.text);
  }

  return sources.map(source => {
    if (source.snippet?.trim()) return source;
    const snippet = excerptsByUrl.get(canonicalUrl(source.url));
    return snippet ? { ...source, snippet } : source;
  });
}
