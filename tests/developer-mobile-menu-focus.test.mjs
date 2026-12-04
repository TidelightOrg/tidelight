import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("developer mobile navigation uses the shared modal keyboard behavior", async () => {
  const [navigation, keyboard] = await Promise.all([
    readFile(new URL("../app/developers/platform-nav.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/ui/use-modal-keyboard.ts", import.meta.url), "utf8"),
  ]);

  assert.match(navigation, /import \{ useModalKeyboard \} from "@\/app\/ui\/use-modal-keyboard"/);
  assert.match(navigation, /useModalKeyboard\(\{ open: menuOpen, dialogRef: menuRef, initialFocusRef: closeRef, returnFocusRef: toggleRef, onEscape: \(\) => setMenuOpen\(false\) \}\)/);
  assert.match(navigation, /<div[\s\S]*?ref=\{menuRef\}[\s\S]*?role="dialog"[\s\S]*?aria-modal="true"/);
  assert.match(navigation, /<button ref=\{closeRef\} className="tic-mobile-menu-close"/);
  assert.match(navigation, /aria-expanded=\{menuOpen\}/);
  assert.doesNotMatch(navigation, /addEventListener\("keydown"/);
  assert.doesNotMatch(navigation, /requestAnimationFrame\(/);
  assert.match(keyboard, /if \(event\.key === "Escape" && closeOnEscapeRef\.current\)/);
  assert.match(keyboard, /document\.body\.style\.overflow = "hidden"/);
});
