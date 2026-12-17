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

test("mobile support tools follow the content while the open guide stays within the viewport", async () => {
  const css = await readFile(new URL("../app/product-quick-actions.css", import.meta.url), "utf8");
  const mobile = css.slice(css.indexOf(".support-tools { display: contents; }"));
  assert.match(mobile, /@media \(max-width: 780px\)/);
  assert.match(mobile, /:is\(\.tide-guide, \.product-quick-actions\)\s*\{\s*position: static/);
  assert.match(mobile, /\.is-footer-visible:not\(\.is-dense-workspace\) \{ display: flex/);
  assert.match(mobile, /\.tide-guide\.is-open \.tide-guide-panel\s*\{\s*position: fixed/);
  assert.match(mobile, /100dvh .*safe-area-inset-bottom.*safe-area-inset-top/);
});

test("quick actions keep pointer capture on the pressed button so normal clicks still reach it", async () => {
  const source = await readFile(new URL("../app/ui/product-quick-actions.tsx", import.meta.url), "utf8");
  const start = source.slice(source.indexOf("function startDrag("), source.indexOf("function moveDrag("));
  assert.match(start, /const button = .*\.closest\("button"\)/);
  assert.match(start, /button\.setPointerCapture\(event\.pointerId\)/);
  assert.doesNotMatch(start, /event\.currentTarget\.setPointerCapture/);
  assert.match(source, /onClickCapture=.*suppressClick\.current/);
});
