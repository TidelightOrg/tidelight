import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("shared Futures sheets use the common modal keyboard controller", async () => {
  const panels = await readFile(new URL("../app/ui/futures-workshop-panels.tsx", import.meta.url), "utf8");
  const keyboard = await readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8");
  const sheet = panels.slice(panels.indexOf("function Sheet("), panels.indexOf("export function OrderTypeControl"));

  assert.match(sheet, /<section ref=\{dialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(sheet, /useModalKeyboard\(\{ open: true, dialogRef, initialFocusRef: closeButtonRef, onEscape: onClose \}\)/);
  assert.match(keyboard, /if \(eventDialog && eventDialog !== dialog\) return/);
  assert.ok(keyboard.indexOf("if (eventDialog && eventDialog !== dialog) return") < keyboard.indexOf('event.key === "Escape"'));
  assert.match(keyboard, /if \(event\.key !== "Tab"\) return/);
  assert.match(keyboard, /last\.focus\(\)[\s\S]*first\.focus\(\)/);
  assert.match(keyboard, /const requestedReturnTarget = returnFocusRef\?\.current \?\? null/);
  assert.match(keyboard, /const returnTarget = requestedReturnTarget\?\.isConnected \? requestedReturnTarget : previouslyFocused/);
  assert.match(keyboard, /returnTarget\?\.isConnected\) returnTarget\.focus\(\)/);
  assert.match(keyboard, /document\.body\.style\.overflow = previousOverflow/);
});
