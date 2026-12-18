import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = readFileSync(new URL("../app/ui/research-workspace.tsx", import.meta.url), "utf8");
const qualityStrip = source.split("\n").find((line) => line.includes('<div className="evidence-quality-strip">'));
assert.ok(qualityStrip, "Research Pro renders an evidence quality strip");
const renderBody = ts.transpileModule(`return <> ${qualityStrip} </>;`, {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ESNext },
}).outputText;
const renderStrip = new Function("React", "brief", "mode", "copy", renderBody);

function renderMetrics(metrics, mode = "pro", chinese = false) {
  const brief = { sources: [{ url: "https://example.invalid" }], ...metrics };
  return renderToStaticMarkup(renderStrip(React, brief, mode, (english, translated) => chinese ? translated : english));
}

test("Research Pro distinguishes missing or invalid evidence metrics from measured zero", () => {
  for (const metrics of [
    {},
    { citation_coverage: null, counterpoint_count: null },
    { citation_coverage: "0", counterpoint_count: -1 },
    { citation_coverage: 101, counterpoint_count: 1.5 },
    { citation_coverage: NaN, counterpoint_count: Infinity },
  ]) {
    const markup = renderMetrics(metrics);
    assert.equal((markup.match(/Not reported/g) ?? []).length, 2);
    assert.doesNotMatch(markup, /<b>0%<\/b>|<b>0<\/b><small>opposing/);
  }
});

test("Research Pro preserves known evidence metrics and localizes their missing state", () => {
  const zero = renderMetrics({ citation_coverage: 0, counterpoint_count: 0 });
  assert.match(zero, /<b>0%<\/b><small>shown claims quote-checked/);
  assert.match(zero, /<b>0<\/b><small>opposing claims in supplied text/);
  const known = renderMetrics({ citation_coverage: 72, counterpoint_count: 1 });
  assert.match(known, /<b>72%<\/b><small>shown claims quote-checked/);
  assert.match(known, /<b>1<\/b><small>opposing claim in supplied text/);
  assert.equal((renderMetrics({}, "pro", true).match(/未报告/g) ?? []).length, 2);
  assert.equal(renderMetrics({}, "mini").trim(), "");
});
