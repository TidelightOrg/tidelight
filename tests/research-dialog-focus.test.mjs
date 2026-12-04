import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("the research dialog keeps keyboard focus inside and returns it to the opener", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");

  assert.match(workspace, /<section ref=\{dialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(workspace, /focusReturnRef\.current = document\.activeElement instanceof HTMLElement/);
  assert.match(workspace, /if \(event\.key === "Escape"\) setBriefQuestion\(""\)/);
  assert.match(workspace, /if \(event\.key !== "Tab"\) return/);
  assert.match(workspace, /const eventDialog = event\.target instanceof Element[\s\S]*event\.target\.closest\('\[role="dialog"\]\[aria-modal="true"\]'\)[\s\S]*if \(eventDialog && eventDialog !== dialog\) return/);
  assert.ok(workspace.indexOf("if (eventDialog && eventDialog !== dialog) return") < workspace.indexOf('if (event.key === "Escape")'));
  assert.match(workspace, /activeElement === first[\s\S]*last\.focus\(\)/);
  assert.match(workspace, /activeElement === last[\s\S]*first\.focus\(\)/);
  assert.match(workspace, /focusReturnRef\.current\?\.isConnected\) focusReturnRef\.current\.focus\(\)/);
});
