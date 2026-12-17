import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { filing, release } from "../app/replay/nvidia-fy27-q3/sources.ts";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the landing action respects the selected workspace and carries an editable question", async () => {
  const lead = await read("../app/ui/landing-lead.tsx");
  assert.ok(lead.includes('const { mode } = useExperience()'));
  assert.ok(lead.includes('const destination = mode === "pro" ? "/flow" : "/research"'));
  assert.ok(lead.includes('const researchHref = `${destination}?question=${encodeURIComponent(earningsQuestion[language])}`'));
  assert.match(lead, /<Link className=\{styles\.primary\} href=\{researchHref\}>/);
  assert.doesNotMatch(lead, /<Link className=\{styles\.preview\}|setMode\(/);
});

test("the landing example opens the dated NVIDIA report and discloses its exact sources", async () => {
  const [lead, report, locale] = await Promise.all([
    read("../app/ui/landing-lead.tsx"),
    read("../app/replay/nvidia-fy27-q3/page.tsx"),
    read("../app/i18n/zh-CN.json"),
  ]);
  assert.ok(lead.includes('href="/replay/nvidia-fy27-q3">{translate("Read the NVIDIA report")}'));
  assert.ok(report.includes('const title = "NVIDIA Q3 FY2027: what could change the outlook?";'));
  assert.equal(filing, "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm");
  assert.equal(release, "https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-third-quarter-fiscal-2027/");
  for (const source of [lead, report]) {
    assert.ok(source.includes("href={filing}"));
    assert.ok(source.includes("href={release}"));
  }
  assert.match(lead, /<details>\s*<summary>\{translate\("View sources"\)\}<\/summary>/);
  assert.doesNotMatch(report, /supabase|public_research_replays/);
  const translations = JSON.parse(locale);
  assert.equal(translations["Read the NVIDIA report"], "阅读英伟达研究报告");
  for (const [, key] of lead.matchAll(/translate\("([^"]+)"\)/g)) {
    assert.ok(translations[key], `Missing Chinese translation: ${key}`);
  }
  assert.match(lead, /href="\/guide"/);
});
