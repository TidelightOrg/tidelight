import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Agent Flow progress stays readable and announces the current phase", async () => {
  const [css, component] = await Promise.all([
    readFile(new URL("../app/flow/flow.css", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/agent-flow-desk.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(component, /<ol className="flow-active-phases" aria-label="Research phases">/);
  assert.match(component, /aria-current=\{isCurrent \? "step" : undefined\}/);
  assert.match(component, /\["Scope", "Context", "Evidence", "Decision"\]/);
  assert.match(component, /aria-label="Illustration of evidence signals converging into a research finding"/);
  assert.match(css, /\.agent-flow-page \.flow-active-intro p\{[^}]*font:12px\/1\.5/);
  assert.match(css, /\.agent-flow-page \.flow-active-phases\{grid-column:1\/-1;[^}]*list-style:none/);
  assert.match(css, /\.agent-flow-page \.flow-active-phases li\{[^}]*font:12px\/1\.25/);
  assert.match(css, /@media\(max-width:700px\)[\s\S]*\.agent-flow-page \.flow-active-phases li\{padding:5px 8px;font-size:12px\}/);
  assert.match(css, /@media\(max-width:380px\).*\.agent-flow-page \.flow-active-intro\{grid-template-columns:minmax\(0,1fr\) 88px/);
});
