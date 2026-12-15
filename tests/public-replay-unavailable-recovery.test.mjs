import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const read = (name) => readFile(new URL(name, import.meta.url), "utf8");

test("unavailable replay recovery leads to public evidence without requiring an account", async () => {
  const [fallback, evidence, reportPage] = await Promise.all([
    read("../app/replay/[token]/not-found.tsx"),
    read("../app/evidence/page.tsx"),
    read("../app/replay/[token]/page.tsx"),
  ]);
  assert.ok(fallback.includes("<h1>This research replay is unavailable.</h1>"));
  assert.ok(fallback.includes('href="/evidence">See public evidence'));
  assert.ok(fallback.includes('href="/">Back to Tidelight'));
  assert.ok(evidence.includes("<h1>Public evidence and verification paths.</h1>"));
  assert.ok(reportPage.includes('if (error || !data) notFound()'));
});
