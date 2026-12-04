import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("feedback dialog uses shared focus, Escape, return-focus, and scroll-lock handling", async () => {
  const [actions, keyboard, css] = await Promise.all([
    readFile(new URL("../app/ui/product-quick-actions.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/product-quick-actions.css", import.meta.url), "utf8"),
  ]);

  assert.match(actions, /useModalKeyboard\(\{ open, dialogRef, initialFocusRef: messageRef, returnFocusRef: triggerRef, onEscape: \(\) => setOpen\(false\), closeOnEscape: !busy \}\)/);
  assert.match(actions, /<button ref=\{triggerRef\} type="button" onClick=\{\(\) => \{ setOpen\(true\)/);
  assert.match(actions, /<section ref=\{dialogRef\} tabIndex=\{-1\} className="feedback-dialog" role="dialog" aria-modal="true"/);
  assert.doesNotMatch(actions, /addEventListener\("keydown"/);
  assert.doesNotMatch(actions, /keepFocusInside/);
  assert.match(keyboard, /if \(event\.key === "Escape" && closeOnEscapeRef\.current\)/);
  assert.match(keyboard, /document\.body\.style\.overflow = "hidden"/);
  assert.match(css, /\.feedback-honeypot\{position:absolute!important;left:-10000px!important/);
});
