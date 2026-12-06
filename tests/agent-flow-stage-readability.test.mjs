import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [css, component] = await Promise.all([
  readFile(new URL("../app/flow/flow.css", import.meta.url), "utf8"),
  readFile(new URL("../app/ui/agent-flow-desk.tsx", import.meta.url), "utf8"),
]);

test("Agent Flow activity details keep readable text at narrow widths", () => {
  assert.match(component, /<p className="flow-stage-detail">\{stage\.detail\}<\/p>/);
  assert.match(css, /\.agent-flow-page \.flow-work-thread \.flow-stage-meta\{[^}]*font:10px\/1\.35 var\(--font\)/);
  assert.match(css, /\.agent-flow-page \.flow-work-thread \.flow-stage-meta time\{[^}]*font:10px\/1\.35 var\(--mono\)/);
  assert.match(css, /\.agent-flow-page \.flow-work-thread \.flow-stage-detail\{[^}]*font:12px\/1\.6 var\(--font\)/);
  const finalMobileOverrides = css.slice(css.lastIndexOf("@media(max-width:700px)"));
  assert.match(finalMobileOverrides, /\.agent-flow-page \.flow-work-thread \.flow-stage-meta\{font-size:9px\}/);
  assert.match(finalMobileOverrides, /\.agent-flow-page \.flow-work-thread \.flow-stage-meta time\{font-size:9px\}/);
});
