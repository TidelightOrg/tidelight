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
  assert.match(workspace, /<textarea id="research-question"/);
  assert.doesNotMatch(workspace, /<input id="research-question"/);
  assert.match(css, /\.desk-composer > textarea\s*\{[^}]*field-sizing:\s*content[^}]*padding-inline-end:\s*56px/s);
  assert.match(css, /\.desk-composer > textarea::placeholder\s*\{[^}]*font-size:\s*14px/s);
  assert.match(css, /\.desk-composer > textarea\s*\{[^}]*max-height:\s*40dvh/s);
  assert.match(css, /\.desk-composer \.research-clear\s*\{[^}]*width:\s*40px[^}]*height:\s*40px/s);
  assert.match(css, /\.desk-composer #analyze-button\s*\{[^}]*border:\s*0[^}]*appearance:\s*none/s);
  assert.match(css, /\.desk-composer:has\(textarea\) \+ \.full-research-cta\s*\{[^}]*min-height:\s*44px[^}]*font-size:\s*14px/s);
  assert.match(css, /\.question-desk \.prompt-examples button\s*\{[^}]*min-height:\s*40px[^}]*font-size:\s*13px/s);
  assert.match(css, /@media \(max-width: 520px\)[\s\S]*?\.question-desk \.mini-company-select,[\s\S]*?width: 100%/);
  assert.match(workspace, /nextResearchQuestion\(question, company, questionMaxLength, mode === "mini", language\)/);
  assert.match(workspace, /What new evidence could change the answer to:/);
  assert.match(workspace, /哪些新证据可能改变以下问题的答案/);
  assert.match(workspace, /const topic = question\.trim\(\);/);
  assert.match(workspace, /const subject = simple \? chinese \? `\$\{company\}：\$\{topic\}` : `\$\{researchCompanies\[company\]\} \(\$\{company\}\): \$\{topic\}` : topic;/);
  assert.doesNotMatch(workspace, /Evidence-based · Qwen synthesis|Reading source…|Checking evidence…/);
});

test("mobile source choices wrap below the heading and editing restores input focus", async () => {
  const read = path => readFile(new URL(path, import.meta.url), "utf8");
  const [workspace, desk, mobile, globals] = await Promise.all([
    read("../app/ui/research-workspace.tsx"),
    read("../app/ui/research-desk.css"),
    read("../app/mobile-polish.css"),
    read("../app/globals.css"),
  ]);

  assert.match(workspace, /className="source-starters"><h3>/);
  assert.match(desk, /\.source-starters > h3\s*\{[^}]*flex-basis:\s*100%/);
  assert.match(globals, /\.source-starters\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.doesNotMatch(mobile, /\.source-starters[^{}]*\{[^}]*flex-wrap:\s*nowrap/);
  assert.match(workspace, /brief \? editSources\(\) : void analyzeSource\(\)/);
  assert.match(workspace, /ref=\{focusSourceEditor\} id="research-source-fields"/);
  assert.match(workspace, /fields\.querySelector\("input"\)\?\.focus\(\)/);
});
