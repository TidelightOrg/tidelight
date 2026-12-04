import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("public research replay and status subscription overlays use shared modal keyboard behavior", async () => {
  const [keyboard, replay, status] = await Promise.all([
    readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/research-replay-share.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/status/status-actions.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(replay, /useModalKeyboard\(\{ open, dialogRef, initialFocusRef: closeButtonRef, returnFocusRef, onEscape: \(\) => setOpen\(false\), closeOnEscape: !busy \}\)/);
  assert.match(replay, /<section ref=\{dialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(replay, /ref=\{closeButtonRef\} className="replay-share-close"/);
  assert.match(replay, /returnFocusRef\.current = event\.currentTarget/);
  assert.doesNotMatch(replay, /addEventListener\("keydown"/);

  assert.match(status, /useModalKeyboard\(\{ open, dialogRef, initialFocusRef: closeRef, returnFocusRef: triggerRef, onEscape: \(\) => setOpen\(false\) \}\)/);
  assert.match(status, /<section ref=\{dialogRef\} className="tic-status-modal" role="dialog" aria-modal="true"/);
  assert.doesNotMatch(status, /addEventListener\("keydown"/);

  assert.match(keyboard, /returnFocusRef\?: RefObject<HTMLElement \| null>/);
  assert.match(keyboard, /const previousOverflow = document\.body\.style\.overflow/);
  assert.match(keyboard, /document\.body\.style\.overflow = "hidden"/);
  assert.match(keyboard, /const requestedReturnTarget = returnFocusRef\?\.current \?\? null/);
  assert.match(keyboard, /const returnTarget = requestedReturnTarget\?\.isConnected \? requestedReturnTarget : previouslyFocused/);
  assert.match(status, /className="tic-status-actions" aria-hidden=\{open \|\| undefined\} inert=\{open\}/);
});
