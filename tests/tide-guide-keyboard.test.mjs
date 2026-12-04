import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("the modeless Tide guide closes with Escape and restores its opening focus", async () => {
  const [source, actions] = await Promise.all([
    readFile(new URL("../app/ui/support-companion.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/product-quick-actions.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(source, /import \{[^}]*useId[^}]*\} from "react"/);
  assert.match(source, /const returnFocusRef = useRef<HTMLElement \| null>\(null\)/);
  assert.match(source, /aria-modal="false" aria-label="Tide, Tidelight product guide"/);
  assert.match(source, /id=\{panelId\} className="tide-guide-panel"/);
  assert.match(source, /aria-controls=\{open \? panelId : undefined\}/);
  assert.match(source, /if \(event\.key !== "Escape" \|\| event\.defaultPrevented\) return/);
  assert.match(source, /\[role="dialog"\]\[aria-modal="true"\]/);
  assert.match(source, /const target = returnFocusRef\.current;[\s\S]*?if \(target\?\.isConnected\) target\.focus\(\)/);
  assert.match(source, /returnFocusRef\.current = trigger instanceof HTMLElement && trigger\.isConnected/);
  assert.match(source, /active instanceof HTMLElement && active !== document\.body \? active : launcherRef\.current/);
  assert.match(actions, /trigger: event\.currentTarget/);
  assert.doesNotMatch(source, /event\.key !== "Tab"/);
  assert.doesNotMatch(source, /document\.body\.style\.overflow = "hidden"/);
});
