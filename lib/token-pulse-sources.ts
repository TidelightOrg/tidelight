import { takeResearchEvidence } from "./research-answer.ts";
import { filterPersistableResearchSources } from "./research-source-limits.js";

export type TokenPulseSourceLink = { url: string };

export function filterPersistableTokenPulseSources<T extends TokenPulseSourceLink>(items: T[]) {
  return filterPersistableResearchSources(items);
}

type DatedDiscoverySource = TokenPulseSourceLink & { title: string; publishedAt: string | null };

export function selectTokenPulseDiscovery<T extends DatedDiscoverySource>(
  gathered: T[], asOf: number, relevant: (item: T) => boolean,
) {
  const { items, omittedOversizedLinks } = filterPersistableTokenPulseSources(gathered);
  if (!Number.isFinite(asOf)) return { items: [], omittedOversizedLinks };
  const accepted = items.flatMap(item => {
    const published = item.publishedAt === null ? null : Date.parse(item.publishedAt);
    if (typeof item.title !== "string" || !item.title.trim() || (published !== null && (!Number.isFinite(published) || published > asOf || asOf - published >= 14 * 86_400_000))
      || !relevant(item)) return [];
    return [{ item, published }];
  });
  accepted.sort((left, right) => (right.published ?? 0) - (left.published ?? 0));
  return { items: takeResearchEvidence(accepted.map(row => row.item), new Set(), 24), omittedOversizedLinks };
}

function tokenPulseRecord(input: unknown): Record<string, unknown> | null {
  return input !== null && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : null;
}

export function parseTokenPulseCommunity(payload: unknown) {
  const children = tokenPulseRecord(tokenPulseRecord(payload)?.data)?.children;
  if (!Array.isArray(children)) return [];
  return children.flatMap(child => {
    const item = tokenPulseRecord(tokenPulseRecord(child)?.data);
    if (!item || typeof item.title !== "string" || !item.title.trim() ||
      typeof item.permalink !== "string" || !item.permalink.startsWith("/") || item.permalink.startsWith("//")) return [];
    const created = item.created_utc;
    if (created != null && (typeof created !== "number" || !Number.isFinite(created) ||
      !Number.isFinite(new Date(created * 1000).getTime()))) return [];
    return [{
      title: item.title, url: "https://www.reddit.com" + item.permalink,
      publisher: typeof item.subreddit_name_prefixed === "string" && item.subreddit_name_prefixed.trim() ? item.subreddit_name_prefixed : "Reddit",
      publishedAt: typeof created === "number" && created !== 0 ? new Date(created * 1000).toISOString() : null,
      snippet: typeof item.selftext === "string" ? item.selftext.slice(0, 800) : "", channel: "Community" as const,
    }];
  });
}
