import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { classifyServerSessionState } from "../lib/auth/session-check.ts";

test("server session checks distinguish signed-out from temporarily unavailable", () => {
  assert.equal(classifyServerSessionState(200, { authenticated: true }), "authenticated");
  assert.equal(classifyServerSessionState(200, { authenticated: false }), "signed-out");
  assert.equal(classifyServerSessionState(200, { authenticated: "false" }), "unavailable");
  assert.equal(classifyServerSessionState(503, { authenticated: false, verificationUnavailable: true }), "unavailable");
  assert.equal(classifyServerSessionState(429, { authenticated: false }), "unavailable");
  assert.equal(classifyServerSessionState(200, { authenticated: false, verificationUnavailable: true }), "unavailable");
  assert.equal(classifyServerSessionState(401, { authenticated: false }), "unavailable");
  assert.equal(classifyServerSessionState(200, null), "unavailable");
  assert.equal(classifyServerSessionState(200, {}), "unavailable");
  assert.equal(classifyServerSessionState(302, { authenticated: false }), "unavailable");
  assert.equal(classifyServerSessionState(503, null), "unavailable");
});

test("login confirmation preserves transient server-verification failures", async () => {
  const login = await readFile(new URL("../app/login/page.tsx", import.meta.url), "utf8");
  assert.match(login, /confirmServerSession\(\): Promise<ServerSessionState>/);
  assert.match(login, /classifyServerSessionState\(response\.status, payload\)/);
  assert.match(login, /state = "unavailable"/);
  assert.match(login, /Tidelight could not verify the server session while its authentication service is unavailable/);
  assert.match(login, /Tidelight could not verify this sign-in because its authentication service is temporarily unavailable/);
  assert.match(login, /const serverSession = await confirmServerSession\(\)/);
  assert.doesNotMatch(login, /user \? await confirmServerSession/);
  assert.doesNotMatch(login, /if \(!\(await confirmServerSession\(\)\)\)/);
});

test("account creation is directly available and selects password without requesting authentication", async () => {
  const login = await readFile(new URL("../app/login/page.tsx", import.meta.url), "utf8");
  const toggle = login.match(/onClick=\{\(\) => \{([^{}]+)\}\}>\{isSignUp \? "Sign in" : "Create an account"\}/)?.[1];
  assert.ok(toggle);
  assert.match(toggle, /setMethod\("password"\)/);
  assert.match(toggle, /setIsSignUp\(!isSignUp\)/);
  assert.doesNotMatch(toggle, /createClient|fetch|submit/);
  assert.doesNotMatch(login, /auth-provider-note|auth-passkey-note/);
  assert.match(login, /autoComplete=\{isSignUp \? "new-password" : "current-password"\}/);
});
