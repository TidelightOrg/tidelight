import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { decodeVerifiedAuthUser, encodeVerifiedAuthUser } from "../lib/supabase/verified-auth-claims.ts";
import { isAuthVerificationUnavailable } from "../lib/supabase/auth-errors.ts";

const root = new URL("../", import.meta.url);

test("server-render auth uses proxy-verified claims without trusting browser-supplied identity", async () => {
  const [authHelper, layout, sessionRoute, proxy] = await Promise.all([
    readFile(new URL("lib/supabase/auth-user.ts", root), "utf8"),
    readFile(new URL("app/layout.tsx", root), "utf8"),
    readFile(new URL("app/api/auth/session/route.ts", root), "utf8"),
    readFile(new URL("proxy.ts", root), "utf8"),
  ]);

  assert.match(authHelper, /supabase\.auth\.getUser\(\)/);
  assert.match(authHelper, /import \{ cache \} from ["']react["']/);
  assert.doesNotMatch(authHelper, /auth\.getSession\(/);
  assert.match(authHelper, /decodeVerifiedAuthUser/);
  assert.match(proxy, /request\.headers\.delete\("x-tidelight-verified-auth-user"\)/);
  assert.match(proxy, /if \(!error\)[\s\S]*encodeVerifiedAuthUser\(data\?\.claims\)/);
  assert.match(proxy, /refreshedCookieWriters\.forEach\(\(writeCookie\) => writeCookie\(response\)\)/);
  assert.doesNotMatch(layout, /data-tic-auth-|data-tic-proxy-|cookieShape|cookieCount/);
  assert.doesNotMatch(sessionRoute, /probe|diagnostics|cookieShape|cookieCount/);
  assert.match(sessionRoute, /getServerAuthState\(\)/);
  assert.match(sessionRoute, /isAuthVerificationUnavailable\(auth\)/);
  assert.match(sessionRoute, /authenticated: !unavailable && Boolean\(auth\.user\)/);
  assert.match(sessionRoute, /status: unavailable \? 503 : 200/);
  assert.match(sessionRoute, /Cache-Control": "no-store, max-age=0"/);
  assert.match(sessionRoute, /verificationUnavailable: true/);
});

test("the Overview evidence action reuses proxy-verified identity and distinguishes auth-service errors", async () => {
  const actions = await readFile(new URL("app/actions.ts", root), "utf8");
  const evidenceAction = actions.slice(actions.indexOf("export async function createEvidenceBrief"));

  assert.match(evidenceAction, /getServerAuthState\(\)/);
  assert.match(evidenceAction, /if \(isAuthVerificationUnavailable\(auth\)\) return \{ error: "Tidelight could not verify your sign-in just now\./);
  assert.match(evidenceAction, /if \(!user\) return \{ error: "Sign in to create a private evidence brief\." \}/);
  assert.doesNotMatch(evidenceAction, /supabase\.auth\.getUser\(\)/);
});

test("account server actions use the proxy-verified identity helper instead of rechecking the session", async () => {
  const actions = await readFile(new URL("app/actions.ts", root), "utf8");
  assert.doesNotMatch(actions, /supabase\.auth\.getUser\(\)/);

  for (const name of ["saveResearchQuestion", "addWatchlistItem", "removeWatchlistItem", "updateRiskProfile"]) {
    const start = actions.indexOf(`export async function ${name}`);
    const next = actions.indexOf("\nexport async function ", start + 1);
    const body = actions.slice(start, next < 0 ? undefined : next);
    assert.match(body, /getServerAuthState\(\)/, `${name} must reuse proxy-verified auth`);
  }
  assert.match(actions, /if \(isAuthVerificationUnavailable\(auth\)\) redirect\("\/watchlist\?error=auth"\)/);
  assert.match(actions, /delete\(\)\.eq\("id", id\)\.eq\("user_id", user\.id\)/, "removal must stay scoped to the verified account");
});

test("auth classification distinguishes retryable outages from a confirmed missing session", () => {
  assert.equal(isAuthVerificationUnavailable({ errorCode: null, errorName: "AuthRetryableFetchError", errorStatus: null }), true);
  assert.equal(isAuthVerificationUnavailable({ errorCode: null, errorName: "AuthApiError", errorStatus: 429 }), true);
  assert.equal(isAuthVerificationUnavailable({ errorCode: "unexpected_failure", errorName: "AuthApiError", errorStatus: 503 }), true);
  assert.equal(isAuthVerificationUnavailable({ errorCode: null, errorName: "AuthSessionMissingError", errorStatus: null }), false);
  assert.equal(isAuthVerificationUnavailable({ errorCode: "invalid_credentials", errorName: "AuthApiError", errorStatus: 400 }), false);
  assert.equal(isAuthVerificationUnavailable({ errorCode: null, errorName: null, errorStatus: null }), false);
});

test("auth callback uses the verified code-exchange user and preserves temporary outages", async () => {
  const callback = await readFile(new URL("app/auth/callback/route.ts", root), "utf8");
  assert.match(callback, /data: \{ user \}, error \} = await supabase\.auth\.exchangeCodeForSession\(code\)/);
  assert.match(callback, /isAuthVerificationUnavailable\(/);
  assert.match(callback, /error=auth-unavailable/);
  assert.doesNotMatch(callback, /supabase\.auth\.getUser\(\)/);
});

test("strategy persistence and replay access use proxy-verified identity", async () => {
  const [backtest, hypothesis, publish, replay] = await Promise.all([
    readFile(new URL("app/api/strategies/backtest/route.ts", root), "utf8"),
    readFile(new URL("app/api/strategies/hypothesize/route.ts", root), "utf8"),
    readFile(new URL("app/api/strategy-replays/route.ts", root), "utf8"),
    readFile(new URL("app/api/strategy-replays/[token]/route.ts", root), "utf8"),
  ]);

  for (const handler of [backtest, hypothesis, publish, replay.slice(replay.indexOf("export async function DELETE"))]) {
    assert.match(handler, /getServerAuthState\(\)/);
    assert.match(handler, /if \(auth\.errorCode\)/);
    assert.doesNotMatch(handler, /auth\.getUser\(\)/);
  }
  assert.doesNotMatch(replay.slice(0, replay.indexOf("export async function DELETE")), /getServerAuthState\(\)/);
});

test("only a verified JWT subject and required identity metadata cross from Proxy to server renders", () => {
  const encoded = encodeVerifiedAuthUser({
    sub: "user-123",
    email: "user@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    aud: "authenticated",
    app_metadata: { role: "operator", provider: "google", secret: "discard" },
    user_metadata: { full_name: "Tidelight User", avatar_url: "https://example.com/avatar.png", private_note: "discard" },
    session_id: "discard",
  });

  assert.ok(encoded);
  assert.deepEqual(decodeVerifiedAuthUser(encoded), {
    id: "user-123",
    email: "user@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    aud: "authenticated",
    app_metadata: { role: "operator", provider: "google" },
    user_metadata: { full_name: "Tidelight User", avatar_url: "https://example.com/avatar.png" },
  });
  assert.equal(encodeVerifiedAuthUser({ email: "missing-subject@example.com" }), null);
  assert.equal(decodeVerifiedAuthUser("%not-json"), null);
  assert.equal(decodeVerifiedAuthUser("x".repeat(8193)), null);
});
