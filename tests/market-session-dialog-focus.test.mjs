import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("market-session dialog contains keyboard focus and restores it to the opener", async () => {
  const assetDetail = await readFile(new URL("../app/ui/asset-detail.tsx", import.meta.url), "utf8");

  assert.match(assetDetail, /function openSessionDetails\(\) \{\s*sessionReturnFocusRef\.current = document\.activeElement instanceof HTMLElement[\s\S]*setSessionOpen\(true\)/);
  assert.equal((assetDetail.match(/onClick=\{openSessionDetails\}/g) ?? []).length, 2);
  assert.equal((assetDetail.match(/setSessionOpen\(true\)/g) ?? []).length, 1);
  assert.match(assetDetail, /<section ref=\{sessionDialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(assetDetail, /useModalKeyboard\(\{ open: sessionOpen, dialogRef: sessionDialogRef, initialFocusRef: sessionCloseRef, returnFocusRef: sessionReturnFocusRef, onEscape: \(\) => setSessionOpen\(false\) \}\)/);
  assert.doesNotMatch(assetDetail, /addEventListener\("keydown", handleSessionDialogKeys\)/);
});
