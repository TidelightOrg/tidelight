import type { FlowSource } from "./agent-flow-policy.ts";

type PulseReplaySource = Omit<FlowSource, "via"> & { channel: "Official" | "News" | "Community" };

export function tokenPulseReplayProvenance(
  token: string, items: readonly PulseReplaySource[], verifiedPrimary?: { issuer: string },
): { issuer: string; sources: FlowSource[] } {
  const issuer = verifiedPrimary?.issuer.trim() || token;
  const sources = items.map((item): FlowSource => ({
    title: item.title, url: item.url, publisher: item.publisher, publishedAt: item.publishedAt,
    via: item.channel === "Official" && verifiedPrimary ? "Official source" : "Public feeds",
  }));
  return { issuer, sources };
}
