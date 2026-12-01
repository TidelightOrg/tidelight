export type AgentKeyAccountStatus = {
  credits: "available" | "exhausted" | "unknown";
  googleNews: AgentKeyProviderStatus;
  yahooFinance: AgentKeyProviderStatus;
};

type AgentKeyProviderStatus = {
  state: "healthy" | "unhealthy" | "disabled" | "unknown";
  checkedAt: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function accountRecord(value: unknown) {
  const envelope = asRecord(value);
  const candidates = [envelope?.structuredContent, value];
  if (Array.isArray(envelope?.content)) {
    for (const entry of envelope.content) {
      const block = asRecord(entry);
      if (block?.type !== "text" || typeof block.text !== "string") continue;
      try { candidates.push(JSON.parse(block.text)); } catch { continue; }
    }
  }
  for (const candidate of candidates) {
    const account = asRecord(candidate);
    if (account && (asRecord(account.credits) || Array.isArray(account.services) || Array.isArray(account.disabled_categories))) return account;
  }
  return null;
}

export function readAgentKeyAccountStatus(value: unknown): AgentKeyAccountStatus | null {
  const account = accountRecord(value);
  if (!account) return null;
  const remaining = asRecord(account.credits)?.remaining;
  const services = Array.isArray(account.services) ? account.services : [];
  const disabled = Array.isArray(account.disabled_categories) ? account.disabled_categories : [];

  function provider(category: string, names: string[]): AgentKeyProviderStatus {
    if (disabled.includes(category)) return { state: "disabled", checkedAt: null };
    for (const entry of services) {
      const service = asRecord(entry);
      if (service?.skill !== category || !Array.isArray(service.statuses)) continue;
      for (const item of service.statuses) {
        const status = asRecord(item);
        if (typeof status?.provider !== "string" || !names.includes(status.provider.toLowerCase()) || typeof status.healthy !== "boolean") continue;
        const timestamp = typeof status.checked_at === "string" ? Date.parse(status.checked_at) : NaN;
        return { state: status.healthy ? "healthy" : "unhealthy", checkedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null };
      }
    }
    return { state: "unknown", checkedAt: null };
  }

  return {
    credits: typeof remaining === "number" && Number.isFinite(remaining) && remaining >= 0 ? remaining === 0 ? "exhausted" : "available" : "unknown",
    googleNews: provider("search", ["serper"]),
    yahooFinance: provider("finance", ["yfinance", "yahoofinance"]),
  };
}
