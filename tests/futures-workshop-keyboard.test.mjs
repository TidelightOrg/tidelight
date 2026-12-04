import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("shared Futures sheets manage focus and yield to a nested modal", async () => {
  const panels = await readFile(new URL("../app/ui/futures-workshop-panels.tsx", import.meta.url), "utf8");
  const sheet = panels.slice(panels.indexOf("function Sheet("), panels.indexOf("export function OrderTypeControl"));

  assert.match(sheet, /<section ref=\{dialogRef\} tabIndex=\{-1\}[^>]*role="dialog" aria-modal="true"/);
  assert.match(sheet, /closeButtonRef\.current\?\.focus\(\)/);
  assert.match(sheet, /if \(eventDialog && eventDialog !== dialog\) return/);
  assert.ok(sheet.indexOf("if (eventDialog && eventDialog !== dialog) return") < sheet.indexOf('if (event.key === "Escape")'));
  assert.match(sheet, /if \(event\.key === "Escape"\) \{ event\.preventDefault\(\); closeRef\.current\(\); return; \}/);
  assert.match(sheet, /if \(event\.key !== "Tab"\) return/);
  assert.match(sheet, /last\.focus\(\)[\s\S]*first\.focus\(\)/);
  assert.match(sheet, /previouslyFocused\?\.isConnected\) previouslyFocused\.focus\(\)/);
  assert.match(sheet, /document\.body\.style\.overflow = previousOverflow/);
});
