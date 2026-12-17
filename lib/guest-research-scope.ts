import { createHmac, timingSafeEqual } from "node:crypto";
import { readResearchThreadScope, type ResearchThreadScope } from "./research-market-scope.ts";

const ttlMs = 2 * 60 * 60 * 1_000;
export const GUEST_RESEARCH_SCOPE_PREFIX = "tlr1.";
const tokenPattern = /^tlr1\.([A-Za-z0-9_-]{1,512})\.([A-Za-z0-9_-]{43})$/;

function digest(payload: string, secret: string) {
  return createHmac("sha256", secret).update("tidelight-guest-research-scope-v1:").update(payload).digest();
}

export function sealGuestResearchScope(scope: ResearchThreadScope, secret: string, now: number) {
  const payload = Buffer.from(JSON.stringify({ scope, expires: now + ttlMs }), "utf8").toString("base64url");
  return `${GUEST_RESEARCH_SCOPE_PREFIX}${payload}.${digest(payload, secret).toString("base64url")}`;
}

export function openGuestResearchScope(value: unknown, secret: string, now: number, contracts: readonly string[]) {
  if (typeof value !== "string" || !secret || !Number.isSafeInteger(now)) return null;
  const signed = tokenPattern.exec(value);
  if (!signed) return null;
  const mac = Buffer.from(signed[2], "base64url");
  if (mac.length !== 32 || mac.toString("base64url") !== signed[2] || !timingSafeEqual(mac, digest(signed[1], secret))) return null;
  try {
    const payload = Buffer.from(signed[1], "base64url");
    if (payload.toString("base64url") !== signed[1]) return null;
    const decoded = JSON.parse(payload.toString("utf8")) as { scope?: unknown; expires?: number } | null;
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded) || Object.keys(decoded).length !== 2 ||
        typeof decoded.expires !== "number" || !Number.isSafeInteger(decoded.expires) || decoded.expires <= now || decoded.expires > now + ttlMs) return null;
    return readResearchThreadScope(decoded.scope, contracts);
  } catch { return null; }
}
