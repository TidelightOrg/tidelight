import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("research help and source errors use the visible Simple and Full labels", async () => {
  const [actions, workspace, flow, demo, translationsText] = await Promise.all([
    readFile(new URL("app/actions.ts", root), "utf8"),
    readFile(new URL("app/ui/research-workspace.tsx", root), "utf8"),
    readFile(new URL("app/ui/agent-flow-desk.tsx", root), "utf8"),
    readFile(new URL("app/demo/page.tsx", root), "utf8"),
    readFile(new URL("app/i18n/zh-CN.json", root), "utf8"),
  ]);
  const translations = JSON.parse(translationsText);
  const messages = [
    "Use one to three HTTPS links from this company, the SEC, or a supported public publisher. To use another source, close this note, switch to Full view, and paste its passage.",
    "We couldn’t read a complete page from that link. Try a public article or an official source. To paste the text instead, close this note, switch to Full view, and add the passage.",
    "Trade reviews open in Full view.",
    "Frame a company or market question. In Simple view, choose a supported public source. In Full view, you can paste a passage. Then compare each claim with the quote shown beneath it.",
  ];

  assert.ok(actions.includes(messages[0]));
  assert.ok(actions.includes(messages[1]));
  assert.match(workspace, /mode === "mini" \? translate\(result\.error\) : result\.error/);
  assert.ok(flow.includes(`translate("${messages[2]}")`));
  assert.ok(demo.includes(messages[3]));
  for (const message of messages) assert.equal(typeof translations[message], "string", `Missing Simplified Chinese translation for ${message}`);
  assert.doesNotMatch(actions, /switch to Pro/);
  assert.doesNotMatch(flow, /Pro workspace controls/);
  assert.doesNotMatch(demo, /paste passages in Pro/);
});
