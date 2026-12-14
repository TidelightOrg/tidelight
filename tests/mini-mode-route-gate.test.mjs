import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("Simple view keeps an advanced destination in context and offers a translated switch", async () => {
  const [shell, switcher, research, translations] = await Promise.all([
    readFile(new URL("app/ui/workspace-shell.tsx", root), "utf8"),
    readFile(new URL("app/ui/theme-provider.tsx", root), "utf8"),
    readFile(new URL("app/ui/research-workspace.tsx", root), "utf8"),
    readFile(new URL("app/i18n/zh-CN.json", root), "utf8").then(JSON.parse),
  ]);

  assert.ok(shell.includes('const proOnlyDestination = useMemo(() => mode === "mini"'));
  assert.ok(shell.includes("item.technical && (!item.operatorOnly || isOperator)"));
  assert.ok(shell.includes('<section className={styles.modeGate} aria-labelledby="mode-gate-title">'));
  assert.ok(shell.includes('onClick={() => setExperienceMode("pro")}'));
  assert.ok(shell.includes('href="/overview">{translate("Back to overview")}</Link>'));
  assert.ok(!shell.includes('router.replace("/")'), "A Mini-mode route must not silently discard the requested destination");
  assert.ok(switcher.includes('aria-label={translate("Simple workspace view")}'));
  assert.ok(switcher.includes('aria-label={translate("Full workspace view")}'));
  assert.ok(switcher.includes('resolveExperienceMode(window.localStorage.getItem("tidelight-experience"))'), "Saved experience values must remain compatible");
  assert.match(research, /mode === "mini" \? <>\s*<div className="desk-mark">.*<small>SIMPLE<\/small>[\s\S]*?<\/> : <header className="pro-mast">/);
  assert.ok(research.includes('copy("Pro / Research desk", "专业版 / 研究工作台")'));
  assert.ok(shell.includes('{ href: "/flow", label: "Market research", icon: "flow", technical: true }'));
  assert.ok(shell.includes('mode === "mini" && item.href === "/flow" ? { ...item, href: "/research", label: "Ask a question", technical: false }'));
  assert.ok(shell.includes('mode === "mini" && item.href === "/flow" ? "/research" : item.href'));
  assert.equal(translations["This workspace needs the full view."], "此工作区需要完整视图。");
  assert.equal(translations["Switch to full view and continue"], "切换到完整视图并继续");
  assert.equal(translations.Simple, "简单");
  assert.equal(translations.Full, "完整");
});
