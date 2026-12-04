import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("futures confirmations contain focus and return it after close", async () => {
  const [keyboard, station, trading, mfa] = await Promise.all([
    readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/futures-trading-station.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/trading-workspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/mfa-challenge.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(keyboard, /closeOnEscapeRef\.current/);
  assert.match(keyboard, /initialFocusRef\?\.current/);
  assert.match(keyboard, /const requestedReturnTarget = returnFocusRef\?\.current \?\? null/);
  assert.match(keyboard, /const returnTarget = requestedReturnTarget\?\.isConnected \? requestedReturnTarget : previouslyFocused/);
  assert.match(keyboard, /returnTarget\?\.isConnected\) returnTarget\.focus\(\)/);
  assert.match(station, /useModalKeyboard\(\{open:action!==null,dialogRef:liveOrderDialogRef,initialFocusRef:liveOrderCloseRef,onEscape:closeLiveOrder,closeOnEscape:!busy\}\)/);
  assert.match(station, /useModalKeyboard\(\{open:termsOpen,dialogRef:liveTermsDialogRef,initialFocusRef:liveTermsCloseRef,onEscape:/);
  assert.match(station, /useModalKeyboard\(\{open:paperConfirmation!==null,dialogRef:paperConfirmationDialogRef,initialFocusRef:paperConfirmationCloseRef,onEscape:closePaperConfirmation\}\)/);
  assert.match(station, /<section ref=\{liveOrderDialogRef\} tabIndex=\{-1\}[^>]*aria-modal="true"/);
  assert.match(station, /<section ref=\{liveTermsDialogRef\} tabIndex=\{-1\}[^>]*aria-modal="true"/);
  assert.match(station, /<section ref=\{paperConfirmationDialogRef\} tabIndex=\{-1\}[^>]*aria-modal="true"/);
  assert.match(trading, /useModalKeyboard\(\{ open: confirming, dialogRef: confirmDialogRef, initialFocusRef: confirmBackRef, onEscape: closeOrderReview, closeOnEscape: !busy \}\)/);
  assert.match(trading, /<section ref=\{confirmDialogRef\} tabIndex=\{-1\} className="tw-confirm" role="dialog" aria-modal="true"/);
  const confirmationStart = trading.indexOf('<section ref={confirmDialogRef}');
  const confirmationEnd = trading.indexOf("</section></div>", confirmationStart);
  const challengePosition = trading.indexOf("{needsMfa ? <MfaChallenge");
  assert.ok(challengePosition > confirmationStart && challengePosition < confirmationEnd);
  assert.match(trading, /disabled=\{busy\|\|needsMfa\}/);
  assert.match(trading, /function closeOrderReview\(\) \{ if \(!busy\) \{ setConfirming\(false\); setNeedsMfa\(false\); \} \}/);
  assert.match(mfa, /role="group" aria-label="Verify authenticator"/);
  assert.match(mfa, /<input autoFocus inputMode="numeric"/);
});
