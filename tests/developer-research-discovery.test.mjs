import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GET } from "../app/api/v1/route.ts";

test("API discovery reflects free-form research availability without stale caching", async () => {
  const original = process.env.TIC_RESEARCH_ANSWERS_ENABLED;
  const request = new Request("https://api.tidelight.app/v1");
  try {
    for (const flag of [undefined, "0", "true", "1"]) {
      if (flag === undefined) delete process.env.TIC_RESEARCH_ANSWERS_ENABLED;
      else process.env.TIC_RESEARCH_ANSWERS_ENABLED = flag;
      const response = GET(request);
      const { endpoints } = await response.json();
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.equal(endpoints.research_jobs, "https://api.tidelight.app/v1/research/jobs");
      assert.equal(endpoints.research_answers, flag === "1" ? "https://api.tidelight.app/v1/research/answers" : undefined);
    }
  } finally {
    if (original === undefined) delete process.env.TIC_RESEARCH_ANSWERS_ENABLED;
    else process.env.TIC_RESEARCH_ANSWERS_ENABLED = original;
  }
});

test("public docs explain one issuer, project-scoped context, polling, and scoped MCP discovery", async () => {
  const source = await readFile(new URL("../app/developers/docs/page.tsx", import.meta.url), "utf8");
  assert.match(source, /https:\/\/api\.tidelight\.app\/v1\/research\/answers/);
  assert.match(source, /What changed after earnings\?/);
  assert.match(source, /context_job_id.*completed job for the same company in the same project/);
  assert.match(source, /result\.answer/);
  assert.match(source, /When free-form research is enabled, credentials with.*research:run.*tidelight_submit_research_answer/);
});
