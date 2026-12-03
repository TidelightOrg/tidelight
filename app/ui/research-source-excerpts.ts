import type { EvidenceGraph } from "@/lib/evidence-graph";
import type { ResearchReference } from "@/app/ui/research-source-list";

function canonicalUrl(value: string) {
  try { return new URL(value).toString(); }
  catch { return value; }
}

export function withEvidenceGraphExcerpts(sources: ResearchReference[], graph?: EvidenceGraph): ResearchReference[] {
  if (!graph) return sources;

  const sourceUrls = new Map<string, string>();
  const sourcesByUrl = new Map<string, Extract<EvidenceGraph["nodes"][number], { type: "source" }>>();
  for (const node of graph.nodes) {
    if (node.type === "source") {
      const url = canonicalUrl(node.url);
      sourceUrls.set(node.id, url);
      sourcesByUrl.set(url, node);
    }
  }

  const subjectsById = new Map(graph.nodes.filter((node): node is Extract<EvidenceGraph["nodes"][number], { type: "subject" }> => node.type === "subject").map(node => [node.id, node]));
  const scopesBySourceId = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    if (edge.relation !== "about") continue;
    const subject = subjectsById.get(edge.from);
    if (!subject || !sourcesByUrl.has(sourceUrls.get(edge.to) ?? "")) continue;
    const scope = subject.subjectType === "issuer" ? `${subject.ticker} · ${subject.name}` : subject.name;
    const scopes = scopesBySourceId.get(edge.to) ?? new Set<string>();
    scopes.add(scope);
    scopesBySourceId.set(edge.to, scopes);
  }

  const excerptsByUrl = new Map<string, string>();
  for (const node of graph.nodes) {
    if (node.type !== "passage" || !node.text.trim()) continue;
    const url = sourceUrls.get(node.sourceId);
    if (url && !excerptsByUrl.has(url)) excerptsByUrl.set(url, node.text);
  }

  return sources.map(source => {
    const url = canonicalUrl(source.url);
    const graphSource = sourcesByUrl.get(url);
    const snippet = source.snippet?.trim() ? source.snippet : excerptsByUrl.get(url);
    const scope = graphSource ? scopesBySourceId.get(graphSource.id) : undefined;
    return {
      ...source,
      ...(snippet ? { snippet } : {}),
      ...(graphSource && scope?.size ? { review: {
        snapshotAt: graphSource.capturedAt,
        temporalStatus: graphSource.temporalStatus,
        scope: [...scope],
        publisherPage: source.via === "Issuer primary source" ? "issuer_excerpt_received" as const : "not_checked" as const,
      } } : {}),
    };
  });
}
