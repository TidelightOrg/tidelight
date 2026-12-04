import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("P&L share dialog traps keyboard focus and returns it to its opener", async () => {
  const [card, keyboard] = await Promise.all([
    readFile(new URL("../app/ui/pnl-share-card.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8"),
  ]);

  assert.match(card, /useModalKeyboard\(\{ open, dialogRef, initialFocusRef: closeButtonRef, returnFocusRef: triggerRef, onEscape: \(\) => setOpen\(false\) \}\)/);
  assert.match(card, /<button ref=\{triggerRef\}[^>]*onClick=\{openCard\}/);
  assert.match(card, /<section ref=\{dialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(card, /<button ref=\{closeButtonRef\} type="button" className="pnl-share-close"/);
  assert.ok(card.includes('aria-label="Close share card"'));
  assert.doesNotMatch(card, /addEventListener\("keydown"/);
  assert.match(keyboard, /if \(event\.key !== "Tab"\) return/);
  assert.match(keyboard, /if \(event\.key === "Escape" && closeOnEscapeRef\.current\)/);
  assert.match(keyboard, /document\.body\.style\.overflow = "hidden"/);
});
