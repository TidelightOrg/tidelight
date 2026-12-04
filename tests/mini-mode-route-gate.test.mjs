import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("Mini mode keeps a Pro destination in context and offers a translated switch", async () => {
  const [shell, translations] = await Promise.all([
    readFile(new URL("app/ui/workspace-shell.tsx", root), "utf8"),
    readFile(new URL("app/i18n/zh-CN.json", root), "utf8").then(JSON.parse),
  ]);

  assert.ok(shell.includes('const proOnlyDestination = useMemo(() => mode === "mini"'));
  assert.ok(shell.includes("item.technical && (!item.operatorOnly || isOperator)"));
  assert.ok(shell.includes('<section className={styles.modeGate} aria-labelledby="mode-gate-title">'));
  assert.ok(shell.includes('onClick={() => setExperienceMode("pro")}'));
  assert.ok(shell.includes('href="/overview">{translate("Back to overview")}</Link>'));
  assert.ok(!shell.includes('router.replace("/")'), "A Mini-mode route must not silently discard the requested destination");
  assert.equal(translations["This workspace is available in Pro mode."], "此工作区可在 Pro 模式中使用。");
  assert.equal(translations["Switch to Pro and continue"], "切换到 Pro 并继续");
});
