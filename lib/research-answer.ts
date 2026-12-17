import { isPersistableResearchSourceUrl } from "./research-source-limits.js";

export type ResearchAnswerSection = { ticker: string; text: string; sourceUrls: string[] };
export type ResearchAnswer = {
  status: "answered" | "partial" | "unavailable";
  sections: ResearchAnswerSection[];
  limitation?: string;
};

type AnswerRow = { ticker: string; text: string; sourceUrls: readonly string[]; status: "answered" | "partial" };
type Source = { url: string; title: string; snippet: string; publisher: string; publishedAt: string | null; via?: string };

export const NO_RESEARCH_ANSWER = "I couldn’t verify enough to answer your question. You can see what I found or try again.";
const PARTIAL_ANSWER = "I could verify part of your question, but not all of it.";
const sourceCap = 10;

export function parseResearchEvidenceUrl(value: unknown): URL | null {
  if (typeof value !== "string" || !/^https:\/\/[^/?#]/i.test(value) || /[\x00-\x20\x7f\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function researchEvidenceUrlKey(value: unknown): string | null {
  if (typeof value !== "string" || !isPersistableResearchSourceUrl(value)) return null;
  return parseResearchEvidenceUrl(value)?.href ?? null;
}

export function takeResearchEvidence<T extends { url: string }>(
  sources: readonly T[],
  seen = new Set<string>(),
  limit = Number.POSITIVE_INFINITY,
): T[] {
  const selected: T[] = [];
  for (const source of sources) {
    if (selected.length >= limit) break;
    const key = researchEvidenceUrlKey(source?.url);
    if (key === null || seen.has(key)) continue;
    selected.push(source);
    seen.add(key);
  }
  return selected;
}

export function makeResearchAnswer(rows: readonly AnswerRow[], expected: number, unavailableLimitation = NO_RESEARCH_ANSWER): ResearchAnswer {
  const verified = rows.filter(row => row.text.trim() && row.sourceUrls.some(url => researchEvidenceUrlKey(url) !== null));
  if (!verified.length) return { status: "unavailable", sections: [], limitation: unavailableLimitation };
  const partial = verified.length < expected || verified.some(row => row.status === "partial");
  return {
    status: partial ? "partial" : "answered",
    sections: verified.map(({ ticker, text, sourceUrls }) => ({ ticker, text, sourceUrls: takeResearchEvidence(sourceUrls.map(url => ({ url }))).map(source => source.url) })),
    ...(partial ? { limitation: PARTIAL_ANSWER } : {}),
  };
}

const stopWords = new Set(["also", "after", "amid", "could", "does", "from", "have", "latest", "that", "them", "then", "they", "this", "what", "when", "where", "which", "with", "would"]);
const primary = (source: Source) => source.via === "Issuer primary source" || source.via === "Official source";

// Publishing preserves AgentKey provenance. Synthesis can use the independently
// retrieved public excerpt without changing the citation URL the user sees.
export function restorePublicSynthesisEvidence<T extends Source>(published: readonly T[], discovery: readonly T[]): T[] {
  const publicByUrl = new Map(takeResearchEvidence(discovery.filter(source => source?.via !== "AgentKey"))
    .map(source => [researchEvidenceUrlKey(source.url), source]));
  return published.map(source => {
    if (source.via !== "AgentKey") return source;
    const match = publicByUrl.get(researchEvidenceUrlKey(source.url));
    return match ? { ...match, url: source.url } : source;
  });
}

export function packResearchSources<T extends Source>(sources: readonly T[], question: string) {
  const words = [...new Set(question.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? [])].filter(word => !stopWords.has(word));
  const distinct = takeResearchEvidence([...sources.filter(source => source.via === "Official source"),
    ...sources.filter(source => source.via === "Issuer primary source"),
    ...sources.filter(source => source.via !== "AgentKey"), ...sources]);
  const ranked = distinct.map((source, index) => {
    const combined = (source.title + " " + source.snippet.slice(0, 500)).toLowerCase();
    const score = words.reduce((n, word) => n + Number(combined.includes(word)), 0);
    return { source, index, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const official = ranked.filter(({ source }) => primary(source)).slice(0, 4);
  const agent = ranked.filter(({ source }) => source.via === "AgentKey").slice(0, 2);
  const discovery = ranked.filter(({ source }) => !primary(source) && source.via !== "AgentKey").slice(0, sourceCap - official.length - agent.length);
  return [...official, ...discovery, ...agent].map(({ source }, index) => ({
    id: `S${index + 1}`,
    source,
    context: {
      id: `S${index + 1}`, title: source.title.slice(0, 220), publisher: source.publisher.slice(0, 100),
      publishedAt: source.publishedAt, kind: source.via ?? "Discovery reference",
      excerpt: source.snippet.slice(0, primary(source) ? 2_300 : 520),
    },
  }));
}

type PackedSources = ReadonlyArray<{ id: string; source: Pick<Source, "url"> }>;

function asObject(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function expandResearchCitations(value: Record<string, unknown>, evidenceByTicker: Record<string, PackedSources>) {
  if (!Array.isArray(value.assets)) return value;
  return {
    ...value,
    assets: value.assets.map((item: unknown) => {
      const row = asObject(item);
      const ticker = typeof row?.ticker === "string" ? row.ticker.trim().toUpperCase() : "";
      if (!row || !Object.hasOwn(evidenceByTicker, ticker)) return item;
      const byId = new Map(evidenceByTicker[ticker].map(({ id, source }) => [id, source.url]));
      const resolve = (ids: unknown) => Array.isArray(ids)
        ? [...new Set(ids.flatMap(id => (typeof id === "string" && byId.has(id)) ? [byId.get(id)!] : []))]
        : [];
      const points = (raw: unknown) => Array.isArray(raw) ? raw.map(point => {
        const entry = asObject(point);
        return entry ? { ...entry, citedUrls: resolve(entry.sourceIds) } : point;
      }) : [];
      return { ...row, ticker, citedUrls: resolve(row.sourceIds), supportingEvidence: points(row.supportingEvidence), counterEvidence: points(row.counterEvidence) };
    }),
  };
}

export function readModelAnswerStatus(value: Record<string, unknown>, ticker: string) {
  const row = Array.isArray(value.assets) ? value.assets.map(asObject).find(item => typeof item?.ticker === "string" && item.ticker.trim().toUpperCase() === ticker) : undefined;
  return row?.answerStatus === "answered" ? "answered" : row?.answerStatus === "unavailable" ? "unavailable" : "partial";
}

export function explicitTradeResearch(question: string) {
  return /\b(?:should (?:i|we) (?:buy|sell|trade|short|go long)|trade setup|trading opportunity|paper trad(?:e|ing)|(?:entry|exit) (?:price|signal|point)|(?:review|evaluate) (?:a |the )?(?:long|short|trade|trade idea|trade setup|position))\b/i.test(question);
}
