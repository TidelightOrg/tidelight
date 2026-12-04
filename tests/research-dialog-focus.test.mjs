import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("the research dialog keeps keyboard focus inside and returns it to the opener", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");

  assert.match(workspace, /<section ref=\{dialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(workspace, /focusReturnRef\.current = document\.activeElement instanceof HTMLElement/);
  assert.match(workspace, /if \(event\.key === "Escape"\) setBriefQuestion\(""\)/);
  assert.match(workspace, /if \(event\.key !== "Tab"\) return/);
  assert.match(workspace, /activeElement === first[\s\S]*last\.focus\(\)/);
  assert.match(workspace, /activeElement === last[\s\S]*first\.focus\(\)/);
  assert.match(workspace, /focusReturnRef\.current\?\.isConnected\) focusReturnRef\.current\.focus\(\)/);
});
