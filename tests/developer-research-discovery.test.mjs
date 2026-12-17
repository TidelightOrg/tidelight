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

test("developer landing shows a copy-only question that matches the published request and response paths", async () => {
  const [landing, docs, schema, zh] = await Promise.all([
    "../app/developers/page.tsx", "../app/developers/docs/page.tsx",
    "../docs/tic-openapi.yaml", "../app/i18n/zh-CN.json",
  ].map(path => readFile(new URL(path, import.meta.url), "utf8")));
  assert.match(landing, /process\.env\.TIC_RESEARCH_ANSWERS_ENABLED === "1" \? <ResearchAnswerExample \/> :/);
  assert.match(landing, /POST https:\/\/api\.tidelight\.app\/v1\/research\/jobs/);
  assert.match(landing, /https:\/\/dev\.tidelight\.app\/#research-answers/);
  assert.match(docs, /id="research-answers"/);
  const question = landing.match(/const researchQuestion = \{ ticker: "([^"]+)", question: "([^"]+)" \}/);
  const request = landing.match(/const researchRequest = String\.raw\x60([^\x60]+)\x60/)?.[1];
  assert.ok(question && request);
  const curl = request.replace("${JSON.stringify(researchQuestion)}", JSON.stringify({ ticker: question[1], question: question[2] }));
  assert.ok(docs.includes(curl));
  assert.match(landing, /<CopyCodeButton code=\{researchRequest\} \/>/);
  assert.match(landing, /GET \/v1\/research\/jobs\/\{job_id\}/);
  assert.match(landing, /result\.answer\.sections\[\]\\n  text\\n  sourceUrls/);
  assert.match(schema, /required: \[ticker, text, sourceUrls\]/);
  assert.match(landing, /An answer may be incomplete or unavailable\./);
  const translations = JSON.parse(zh);
  assert.equal(translations["POST /v1/research/answers"], "POST /v1/research/answers");
  for (const key of ["API and MCP examples", "View cURL request", "CHECK THE JOB", "Research answers API ↗"]) {
    assert.ok(translations[key], key);
  }
});
