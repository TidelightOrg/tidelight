import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("the landing page's primary action opens Simple research with the question ready", async () => {
  const source = await readFile(new URL("../app/ui/landing-lead.tsx", import.meta.url), "utf8");

  assert.match(source, /const researchHref = `\/research\?question=\$\{encodeURIComponent\(earningsQuestion\[language\]\)\}`;/);
  assert.match(source, /<Link className=\{styles\.primary\} href=\{researchHref\}>/);
  assert.doesNotMatch(source, /<Link className=\{styles\.preview\}/);
  assert.doesNotMatch(source, /href=\{`\/flow\?question=\$\{encodeURIComponent\(earningsQuestion\[language\]\)\}`\}/);
});

test("the landing example opens the dated NVIDIA report rather than a private share", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const [lead, report, locale] = await Promise.all([read("../app/ui/landing-lead.tsx"), read("../app/replay/nvidia-fy27-q3/page.tsx"), read("../app/i18n/zh-CN.json")]);
  assert.ok(lead.includes('href="/replay/nvidia-fy27-q3">{translate("Read the NVIDIA report")}'));
  assert.ok(report.includes('const title = "NVIDIA Q3 FY2027: what could change the outlook?";'));
  assert.match(report, /sec\.gov\/Archives\/edgar\/data\/1045810\/000104581026000101/);
  assert.match(report, /nvidianews\.nvidia\.com\/news\//);
  assert.doesNotMatch(report, /supabase|public_research_replays/);
  assert.equal(JSON.parse(locale)["Read the NVIDIA report"], "阅读英伟达研究报告");
  assert.match(lead, /href="\/guide"/);
});
