import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("temporary auth verification failures do not render the watchlist as signed out", async () => {
  const [layout, page, board, shell, authUser] = await Promise.all([
    readFile(new URL("app/layout.tsx", root), "utf8"),
    readFile(new URL("app/watchlist/page.tsx", root), "utf8"),
    readFile(new URL("app/ui/watchlist-board.tsx", root), "utf8"),
    readFile(new URL("app/ui/workspace-shell.tsx", root), "utf8"),
    readFile(new URL("lib/supabase/auth-user.ts", root), "utf8"),
  ]);

  assert.match(authUser, /getServerAuthState = cache\(async \(\) =>/);
  assert.match(authUser, /getServerUser\(auth\?: Awaited<ReturnType<typeof getServerAuthState>>\)/);
  assert.match(layout, /const auth = isStandalonePublicHost \? null : await getServerAuthState\(\)/);
  assert.match(layout, /authUnavailable=\{authUnavailable\}/);
  assert.match(page, /const authUnavailable = isAuthVerificationUnavailable\(auth\)/);
  assert.match(page, /const watchlist = authUnavailable \? \[\]/, "do not substitute the public guest list for a private list during verification failure");
  assert.match(page, /authUnavailable=\{authUnavailable\}/);
  assert.match(board, /authUnavailable \? <div className="empty-library watchlist-auth-unavailable"/);
  assert.match(board, /Your private radar is temporarily hidden/);
  assert.match(shell, /authUnavailable && <div className=\{styles\.authNotice\} role="status"/);
  assert.match(shell, /Account check unavailable/);
  assert.match(shell, /href=\{authUnavailable \? pathname : email \? "\/account" : "\/login"\}/);
});
