import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("futures confirmations contain focus and return it after close", async () => {
  const [keyboard, station, trading] = await Promise.all([
    readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/trading-workspace.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(keyboard, /closeOnEscapeRef\.current/);
  assert.match(keyboard, /initialFocusRef\?\.current/);
  assert.match(keyboard, /previouslyFocused\?\.isConnected\) previouslyFocused\.focus\(\)/);
  assert.match(station, /useModalKeyboard\(\{open:action!==null,dialogRef:liveOrderDialogRef,initialFocusRef:liveOrderCloseRef,onEscape:closeLiveOrder,closeOnEscape:!busy\}\)/);
  assert.match(station, /useModalKeyboard\(\{open:termsOpen,dialogRef:liveTermsDialogRef,initialFocusRef:liveTermsCloseRef,onEscape:/);
  assert.match(station, /useModalKeyboard\(\{open:paperConfirmation!==null,dialogRef:paperConfirmationDialogRef,initialFocusRef:paperConfirmationCloseRef,onEscape:closePaperConfirmation\}\)/);
  assert.match(station, /<section ref=\{liveOrderDialogRef\} tabIndex=\{-1\}[^>]*aria-modal="true"/);
  assert.match(station, /<section ref=\{liveTermsDialogRef\} tabIndex=\{-1\}[^>]*aria-modal="true"/);
  assert.match(station, /<section ref=\{paperConfirmationDialogRef\} tabIndex=\{-1\}[^>]*aria-modal="true"/);
  assert.match(trading, /useModalKeyboard\(\{ open: confirming, dialogRef: confirmDialogRef, initialFocusRef: confirmBackRef, onEscape: closeOrderReview, closeOnEscape: !busy \}\)/);
  assert.match(trading, /<section ref=\{confirmDialogRef\} tabIndex=\{-1\} className="tw-confirm" role="dialog" aria-modal="true"/);
});
