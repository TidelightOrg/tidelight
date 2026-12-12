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
  assert.match(workspace, /function closeBrief\(\) \{\s*request\.current\+\+;\s*setIsAnalyzing\(false\);\s*setBriefQuestion\(""\);/);
  assert.match(workspace, /useModalKeyboard\(\{ open: Boolean\(briefQuestion\), dialogRef, initialFocusRef: closeButtonRef, returnFocusRef: focusReturnRef, onEscape: closeBrief \}\)/);
  assert.match(workspace, /useEffect\(\(\) => \(\) => \{ request\.current\+\+; \}, \[\]\)/);
  assert.match(workspace, /event\.target === event\.currentTarget\) closeBrief\(\)/);
  assert.doesNotMatch(workspace, /addEventListener\("keydown", handleDialogKeys\)/);
  assert.match(keyboard, /if \(eventDialog && eventDialog !== dialog\) return/);
  assert.match(keyboard, /document\.body\.style\.overflow = "hidden"/);
});

test("the Simple selector and request labels remain usable in the redesigned desk", async () => {
  const [workspace, css] = await Promise.all([
    readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/research-desk.css", import.meta.url), "utf8"),
  ]);

  assert.match(css, /\.question-desk \.mini-company-select select\s*\{[^}]*min-height:\s*44px/s);
  assert.match(css, /@media \(max-width: 520px\)[\s\S]*?\.question-desk \.mini-company-select,[\s\S]*?width: 100%/);
  assert.match(workspace, /nextResearchQuestion\(briefQuestion, company, questionMaxLength, mode === "mini", language\)/);
  assert.match(workspace, /What new evidence could change the assessment of/);
  assert.match(workspace, /有哪些新证据可以改变对/);
  assert.doesNotMatch(workspace, /Evidence-based · Qwen synthesis|Reading source…|Checking evidence…/);
});
