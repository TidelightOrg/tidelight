import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("Nightwatch replay confirmation traps focus, restores its opener, and stays open during publish", async () => {
  const [desk, keyboard] = await Promise.all([
    readFile(new URL("../app/ui/nightwatch-desk.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8"),
  ]);

  assert.match(desk, /useModalKeyboard\(\{ open: Boolean\(replayOrder\), dialogRef: replayDialogRef, initialFocusRef: replayCloseRef, returnFocusRef: replayReturnFocusRef, onEscape: \(\) => setReplayOrder\(null\), closeOnEscape: !replayBusy \}\)/);
  assert.match(desk, /replayReturnFocusRef\.current = event\.currentTarget; setReplayOrder\(order\)/);
  assert.match(desk, /<section ref=\{replayDialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(desk, /<button ref=\{replayCloseRef\} type="button"/);
  assert.match(desk, /publishedReplayOrderRef\.current = order\.id/);
  assert.match(desk, /replayLinkRefs\.current\.get\(orderId\)\?\.focus\(\)/);
  assert.doesNotMatch(desk, /addEventListener\("keydown"/);
  assert.match(keyboard, /if \(event\.key === "Escape" && closeOnEscapeRef\.current\)/);
  assert.match(keyboard, /event\.preventDefault\(\);/);
  assert.match(keyboard, /document\.body\.style\.overflow = "hidden"/);
});
