import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("the research dialog keeps keyboard focus inside and returns it to the opener", async () => {
  const [workspace, keyboard] = await Promise.all([
    readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8"),
  ]);

  assert.match(workspace, /<section ref=\{dialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(workspace, /focusReturnRef\.current = document\.activeElement instanceof HTMLElement/);
  assert.match(workspace, /useModalKeyboard\(\{ open: Boolean\(briefQuestion\), dialogRef, initialFocusRef: closeButtonRef, returnFocusRef: focusReturnRef, onEscape: \(\) => setBriefQuestion\(""\) \}\)/);
  assert.doesNotMatch(workspace, /addEventListener\("keydown", handleDialogKeys\)/);
  assert.match(keyboard, /if \(eventDialog && eventDialog !== dialog\) return/);
  assert.match(keyboard, /document\.body\.style\.overflow = "hidden"/);
});
