import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const typescript = require("typescript");
const source = await readFile(new URL("../app/ui/research-source-excerpts.ts", import.meta.url), "utf8");
const compiled = typescript.transpileModule(source, {
  compilerOptions: { module: typescript.ModuleKind.CommonJS, target: typescript.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const renderedModule = { exports: {} };
new Function("module", "exports", compiled)(renderedModule, renderedModule.exports);
const { withEvidenceGraphExcerpts } = renderedModule.exports;

test("source excerpts are joined by evidence-graph identity without replacing existing snippets", () => {
  const sources = [
    { title: "A", url: "https://example.com/", publisher: "Publisher A", publishedAt: null },
    { title: "B", url: "https://example.com/b", publisher: "Publisher B", publishedAt: null, snippet: "Existing source payload." },
    { title: "C", url: "https://example.com/c", publisher: "Publisher C", publishedAt: null },
  ];
  const graph = {
    version: 1,
    asOf: "2026-12-03T00:00:00.000Z",
    edges: [],
    nodes: [
      { id: "source:a", type: "source", url: "https://example.com", title: "A", publisher: "Publisher A", publishedAt: null, capturedAt: "2026-12-03T00:00:00.000Z", temporalStatus: "undated", excerpt: null },
      { id: "source:b", type: "source", url: "https://example.com/b", title: "B", publisher: "Publisher B", publishedAt: null, capturedAt: "2026-12-03T00:00:00.000Z", temporalStatus: "undated", excerpt: null },
      { id: "passage:b", type: "passage", sourceId: "source:b", text: "Captured B excerpt.", capturedAt: "2026-12-03T00:00:00.000Z", excerptKind: "retrieved_excerpt", exactQuoteVerified: false },
      { id: "passage:a", type: "passage", sourceId: "source:a", text: "Captured A excerpt.", capturedAt: "2026-12-03T00:00:00.000Z", excerptKind: "retrieved_excerpt", exactQuoteVerified: false },
    ],
  };

  const enriched = withEvidenceGraphExcerpts(sources, graph);
  assert.equal(enriched[0].snippet, "Captured A excerpt.");
  assert.equal(enriched[1].snippet, "Existing source payload.");
  assert.equal(enriched[2].snippet, undefined);
  assert.equal(sources[0].snippet, undefined);
});
