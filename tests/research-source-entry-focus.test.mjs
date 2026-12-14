import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { focusResearchSourceField, getResearchSourceFocusIndexAfterRemoval } from "../lib/research-source-focus.ts";

test("source selection remains focusable after it changes to Added", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /aria-disabled=\{alreadyAdded \|\| !hasRoom\}/);
  assert.match(workspace, /disabled=\{!hasRoom && !alreadyAdded\}/);
  assert.doesNotMatch(workspace, /\sdisabled=\{alreadyAdded \|\| !hasRoom\}/);
  assert.match(workspace, /if \(!alreadyAdded\) handleSourceStarter\(starter\)/);
});

test("adding a source focuses its new field in Simple and Full modes", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
  let focusedIndex = -1;
  const fields = [null, { focus: () => { focusedIndex = 1; } }];
  focusResearchSourceField(fields, 1);

  assert.equal(focusedIndex, 1);
  assert.match(workspace, /function addSourceSlot\(maxSources: number\)/);
  assert.match(workspace, /onClick=\{\(\) => addSourceSlot\(3\)\}/);
  assert.match(workspace, /onClick=\{\(\) => addSourceSlot\(5\)\}/);
  assert.match(workspace, /focusResearchSourceField\(sourceInputRefs\.current, index\)/);
  assert.match(workspace, /ref=\{\(element\) => \{ sourceInputRefs\.current\[index\] = element; \}\}/);
});

test("removing a source uses a unique accessible name and focuses the nearest remaining field", async () => {
  const workspace = await readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
  const nextIndex = getResearchSourceFocusIndexAfterRemoval(1, 3);
  let focusedIndex = -1;
  const fields = [null, { focus: () => { focusedIndex = 1; } }];

  assert.equal(nextIndex, 1);
  focusResearchSourceField(fields, nextIndex);
  assert.equal(focusedIndex, 1);
  assert.equal(getResearchSourceFocusIndexAfterRemoval(2, 3), 1);
  assert.equal(getResearchSourceFocusIndexAfterRemoval(0, 1), null);
  assert.match(workspace, /aria-label=\{mode === "mini" \? copy\(`Remove public source \$\{index \+ 1\}`/);
  assert.match(workspace, /onClick=\{\(\) => removeSource\(index\)\}/);
});

test("Simple source selection keeps its three-source cap and existing starter behavior", async () => {
  const [workspace, starterTests, focusTests] = await Promise.all([
    readFile(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("./source-starters.test.mjs", import.meta.url), "utf8"),
    readFile(new URL("./research-dialog-focus.test.mjs", import.meta.url), "utf8"),
  ]);

  assert.match(workspace, /addResearchSourceStarter\(sources, starter, 3\)/);
  assert.match(workspace, /disabled=\{sources\.length >= 3\}>＋ Add public source <span>\{sources\.length\} \/ 3<\/span>/);
  assert.match(workspace, /setSources\(draft\.sources\)/);
  assert.match(workspace, /value=\{source\.url\}/);
  assert.match(starterTests, /does not add duplicates or exceed the source limit/);
  assert.match(focusTests, /mobile source choices wrap below the heading and editing restores input focus/);
});
