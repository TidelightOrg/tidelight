import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { isDenseWorkspacePath } from "../lib/dense-workspace-paths.mjs";

test("dense workspace routes include nested market research pages without matching lookalike paths", () => {
  assert.equal(isDenseWorkspacePath("/markets"), true);
  assert.equal(isDenseWorkspacePath("/markets/RSOXLUSDT"), true);
  assert.equal(isDenseWorkspacePath("/markets/RSOXLUSDT/research"), true);
  assert.equal(isDenseWorkspacePath("/marketplace"), false);
  assert.equal(isDenseWorkspacePath("/markets-extra"), false);
  assert.equal(isDenseWorkspacePath("/research"), false);
});

test("both floating product controls use the shared dense route behavior", async () => {
  const [quickActions, tideGuide, quickActionsCss, tideGuideCss] = await Promise.all([
    readFile(new URL("../app/ui/product-quick-actions.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/support-companion.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/product-quick-actions.css", import.meta.url), "utf8"),
    readFile(new URL("../app/support-companion.css", import.meta.url), "utf8"),
  ]);

  assert.match(quickActions, /const denseWorkspace = isDenseWorkspacePath\(pathname\)/);
  assert.match(tideGuide, /const denseWorkspace = isDenseWorkspacePath\(pathname\)/);
  assert.match(quickActionsCss, /@media\(max-width:1319px\)\{\.product-quick-actions\.is-dense-workspace\{display:none\}\}/);
  assert.match(tideGuideCss, /@media\(max-width:1319px\)\{\.tide-guide\.is-dense-workspace\{display:none\}\}/);
});
