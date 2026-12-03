export type ServerSessionState = "authenticated" | "signed-out" | "unavailable";

export function classifyServerSessionState(status: number, payload: unknown): ServerSessionState {
  const body = payload && typeof payload === "object" && !Array.isArray(payload)
    ? payload as Record<string, unknown>
    : {};
  if (body.verificationUnavailable === true || status === 429 || status >= 500) return "unavailable";
  if (body.authenticated !== true && body.authenticated !== false) return "unavailable";
  if (status < 200 || status >= 300) return "unavailable";
  return body.authenticated ? "authenticated" : "signed-out";
}
